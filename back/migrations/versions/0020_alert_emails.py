"""E-mail for triggered price alerts: the account's address (opt-in) and when each alert was sent

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("portfolios", sa.Column("alert_email", sa.String(320), nullable=True))
    op.add_column("price_alerts", sa.Column("notified_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("price_alerts", "notified_at")
    op.drop_column("portfolios", "alert_email")
