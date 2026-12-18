"""portfolios: pro mode unlocked by the awareness quiz

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "portfolios",
        sa.Column("pro_unlocked", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("portfolios", "pro_unlocked")
