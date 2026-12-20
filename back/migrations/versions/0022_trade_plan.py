"""Trade plan on a real buy: stop-loss and target (the reason goes in the note)

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("real_trades", sa.Column("stop", sa.Numeric(18, 6), nullable=True))
    op.add_column("real_trades", sa.Column("target", sa.Numeric(18, 6), nullable=True))


def downgrade() -> None:
    op.drop_column("real_trades", "target")
    op.drop_column("real_trades", "stop")
