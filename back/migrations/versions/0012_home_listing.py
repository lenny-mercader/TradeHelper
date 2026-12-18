"""instruments.home_symbol: a US depositary receipt's listing on its company's home exchange

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("instruments", sa.Column("home_symbol", sa.String(32), nullable=True))
    op.create_index("ix_instruments_home_symbol", "instruments", ["home_symbol"])


def downgrade() -> None:
    op.drop_index("ix_instruments_home_symbol", "instruments")
    op.drop_column("instruments", "home_symbol")
