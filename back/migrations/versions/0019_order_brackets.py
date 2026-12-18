"""orders: stop-loss and take-profit attached to a buy, and the sells they become

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("stop_loss", sa.Numeric(18, 6), nullable=True))
    op.add_column("orders", sa.Column("take_profit", sa.Numeric(18, 6), nullable=True))
    op.add_column(
        "orders",
        sa.Column("parent_id", sa.BigInteger(), sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("orders", "parent_id")
    op.drop_column("orders", "take_profit")
    op.drop_column("orders", "stop_loss")
