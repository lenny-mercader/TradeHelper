"""ETFs of the European and US exchanges: the etf snapshot

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

PRICE = sa.Numeric(18, 6)


def upgrade() -> None:
    op.create_table(
        "etf_snapshot",
        sa.Column(
            "symbol",
            sa.String(32),
            sa.ForeignKey("instruments.symbol", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("exchange", sa.String(8), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("close", PRICE, nullable=False),
        sa.Column("prev_close", PRICE),
        sa.Column("turnover_eur", sa.Float()),
        sa.Column("expense_ratio", sa.Float()),
        sa.Column("dividend_yield", sa.Float()),
        sa.Column("change_1y", sa.Float()),
        sa.Column("leveraged", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index("ix_etf_snapshot_exchange", "etf_snapshot", ["exchange"])


def downgrade() -> None:
    op.drop_table("etf_snapshot")
