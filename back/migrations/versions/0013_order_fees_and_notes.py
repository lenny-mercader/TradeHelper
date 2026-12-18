"""orders: simulated brokerage fee, and the trader's note (journal)

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("fee", sa.Numeric(18, 2), nullable=True))
    op.add_column("orders", sa.Column("note", sa.String(280), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "note")
    op.drop_column("orders", "fee")
