"""cryptocurrencies: the crypto snapshot, and prices with 12 decimals

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

OLD_PRICE = sa.Numeric(18, 6)
PRICE = sa.Numeric(24, 12)

# Every price column: some cryptocurrencies trade around 0.00001 USD.
PRICE_COLUMNS = {
    "daily_prices": ("open", "high", "low", "close"),
    "us_snapshot": ("open", "high", "low", "close", "prev_close"),
    "world_snapshot": ("close", "prev_close"),
    "orders": ("price", "fill_price", "ref_open"),
}


def upgrade() -> None:
    for table, columns in PRICE_COLUMNS.items():
        for column in columns:
            op.alter_column(table, column, type_=PRICE, existing_type=OLD_PRICE)
    op.create_table(
        "crypto_snapshot",
        sa.Column(
            "symbol",
            sa.String(32),
            sa.ForeignKey("instruments.symbol", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("close", PRICE, nullable=False),
        sa.Column("prev_close", PRICE),
        sa.Column("volume", sa.BigInteger()),
        sa.Column("market_cap", sa.Numeric(24, 2)),
        sa.Column("rank", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("crypto_snapshot")
    for table, columns in PRICE_COLUMNS.items():
        for column in columns:
            op.alter_column(table, column, type_=OLD_PRICE, existing_type=PRICE)
