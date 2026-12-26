"""Market snapshots: the last finished session, kept while the next one trades

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None

TABLES = ("us_snapshot", "world_snapshot")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("settled_date", sa.Date(), nullable=True))
        op.add_column(table, sa.Column("settled_close", sa.Numeric(24, 12), nullable=True))
        op.add_column(table, sa.Column("settled_prev_close", sa.Numeric(24, 12), nullable=True))
        op.add_column(table, sa.Column("settled_volume", sa.BigInteger(), nullable=True))
        # Starts from the stored session, a finished one outside trading hours; the next runs of
        # the jobs put any other right.
        op.execute(
            f"UPDATE {table} SET settled_date = date, settled_close = close, "
            "settled_prev_close = prev_close, settled_volume = volume"
        )


def downgrade() -> None:
    for table in TABLES:
        for column in ("settled_volume", "settled_prev_close", "settled_close", "settled_date"):
            op.drop_column(table, column)
