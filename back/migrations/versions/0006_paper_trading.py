"""paper trading: one portfolio per user and its orders

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-01
"""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

PRICE = sa.Numeric(18, 6)
MONEY = sa.Numeric(18, 2)


def upgrade() -> None:
    op.create_table(
        "portfolios",
        sa.Column("user_id", sa.String(64), primary_key=True),
        sa.Column("initial_cash", MONEY, nullable=False),
        sa.Column("cash", MONEY, nullable=False),
        sa.Column("started_on", sa.Date(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "orders",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.String(64),
            sa.ForeignKey("portfolios.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("symbol", sa.String(32), sa.ForeignKey("instruments.symbol"), nullable=False),
        sa.Column("side", sa.String(4), nullable=False),
        sa.Column("type", sa.String(8), nullable=False),
        sa.Column("quantity", sa.BigInteger(), nullable=False),
        sa.Column("price", PRICE),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column(
            "placed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("placed_on", sa.Date(), nullable=False),
        sa.Column("reserved", MONEY),
        sa.Column("filled_on", sa.Date()),
        sa.Column("fill_price", PRICE),
        sa.Column("fill_amount", MONEY),
        sa.Column("ref_close", PRICE),
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        sa.Column("reason", sa.String(160)),
        sa.CheckConstraint("side IN ('buy', 'sell')", name="ck_orders_side"),
        sa.CheckConstraint("type IN ('market', 'limit', 'stop')", name="ck_orders_type"),
        sa.CheckConstraint(
            "status IN ('pending', 'filled', 'cancelled', 'rejected')", name="ck_orders_status"
        ),
        sa.CheckConstraint("quantity > 0", name="ck_orders_quantity"),
    )
    op.create_index("ix_orders_user_id", "orders", ["user_id"])
    op.create_index("ix_orders_status", "orders", ["status"])


def downgrade() -> None:
    op.drop_index("ix_orders_status", "orders")
    op.drop_index("ix_orders_user_id", "orders")
    op.drop_table("orders")
    op.drop_table("portfolios")
