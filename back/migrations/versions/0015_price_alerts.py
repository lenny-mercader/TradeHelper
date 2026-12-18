"""price alerts (pro mode)

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "price_alerts",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), nullable=False, index=True),
        sa.Column(
            "symbol",
            sa.String(32),
            sa.ForeignKey("instruments.symbol", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("direction", sa.String(5), nullable=False),
        sa.Column("price", sa.Numeric(18, 6), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_on", sa.Date(), nullable=False),
        sa.Column("triggered_on", sa.Date(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("price_alerts")
