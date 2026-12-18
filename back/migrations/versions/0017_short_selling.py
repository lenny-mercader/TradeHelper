"""orders: short and cover sides (pro mode's short selling)

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("orders", "side", type_=sa.String(5), existing_type=sa.String(4))
    op.drop_constraint("ck_orders_side", "orders", type_="check")
    op.create_check_constraint("ck_orders_side", "orders", "side IN ('buy', 'sell', 'short', 'cover')")


def downgrade() -> None:
    op.execute("DELETE FROM orders WHERE side IN ('short', 'cover')")
    op.drop_constraint("ck_orders_side", "orders", type_="check")
    op.create_check_constraint("ck_orders_side", "orders", "side IN ('buy', 'sell')")
    op.alter_column("orders", "side", type_=sa.String(4), existing_type=sa.String(5))
