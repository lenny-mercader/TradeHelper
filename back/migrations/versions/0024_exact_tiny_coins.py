"""Coins worth less than 0.0001: load their history again, its prices were rounded to 6 decimals

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-26
"""
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The stored bars stay until the next opening of the coin (or the daily job) replaces them.
    op.execute(
        "UPDATE instruments i SET history_loaded_at = NULL, history_checked_on = NULL "
        "WHERE i.type = 'CRYPTOCURRENCY' AND (SELECT d.close FROM daily_prices d "
        "WHERE d.symbol = i.symbol ORDER BY d.date DESC LIMIT 1) < 0.0001"
    )


def downgrade() -> None:
    pass
