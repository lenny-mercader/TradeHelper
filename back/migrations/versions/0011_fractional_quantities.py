"""orders: fractional quantities (cryptocurrencies, up to 8 decimals)

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "orders", "quantity", type_=sa.Numeric(24, 8), existing_type=sa.BigInteger(), postgresql_using="quantity::numeric"
    )


def downgrade() -> None:
    op.alter_column(
        "orders", "quantity", type_=sa.BigInteger(), existing_type=sa.Numeric(24, 8), postgresql_using="round(quantity)::bigint"
    )
