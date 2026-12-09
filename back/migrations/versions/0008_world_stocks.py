"""stocks outside the US: instruments.country and the world snapshot

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-09
"""
from alembic import op
import sqlalchemy as sa

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

PRICE = sa.Numeric(18, 6)


def upgrade() -> None:
    # Country of the listing (English, as Yahoo names countries), set by the world job.
    op.add_column("instruments", sa.Column("country", sa.String(64)))
    op.create_table(
        "world_snapshot",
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
    )


def downgrade() -> None:
    op.drop_table("world_snapshot")
    op.drop_column("instruments", "country")
