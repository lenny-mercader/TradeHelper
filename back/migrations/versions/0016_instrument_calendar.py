"""instruments: next earnings and dividend dates (pro mode's calendar)

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-18
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("instruments", sa.Column("calendar", postgresql.JSONB(), nullable=True))
    op.add_column("instruments", sa.Column("calendar_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("instruments", "calendar_at")
    op.drop_column("instruments", "calendar")
