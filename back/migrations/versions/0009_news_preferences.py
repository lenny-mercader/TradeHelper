"""news_preferences: themes, newspapers, stocks and added feeds each user reads

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "news_preferences",
        sa.Column("user_id", sa.String(64), primary_key=True),
        sa.Column("themes", JSONB(), nullable=False, server_default="[]"),
        sa.Column("sources", JSONB(), nullable=False, server_default="[]"),
        sa.Column("symbols", JSONB(), nullable=False, server_default="[]"),
        sa.Column("feeds", JSONB(), nullable=False, server_default="[]"),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )


def downgrade() -> None:
    op.drop_table("news_preferences")
