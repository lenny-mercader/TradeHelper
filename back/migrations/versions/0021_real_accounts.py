"""Real accounts (PEA, CTO, crypto) and their trades, typed in or imported

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "accounts",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(64), nullable=False, index=True),
        sa.Column("kind", sa.String(6), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('pea', 'cto', 'crypto')", name="ck_accounts_kind"),
    )
    op.create_table(
        "real_trades",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("account_id", sa.BigInteger(), sa.ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", sa.String(64), nullable=False, index=True),
        sa.Column("symbol", sa.String(32), sa.ForeignKey("instruments.symbol"), nullable=False),
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("traded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("quantity", sa.Numeric(24, 10), nullable=False),
        sa.Column("price", sa.Numeric(18, 6), nullable=True),
        sa.Column("price_currency", sa.String(3), nullable=True),
        sa.Column("amount", sa.Numeric(18, 2), nullable=False),
        sa.Column("fee", sa.Numeric(18, 2), nullable=False, server_default="0"),
        sa.Column("tax", sa.Numeric(18, 2), nullable=False, server_default="0"),
        sa.Column("note", sa.String(280), nullable=True),
        sa.Column("source", sa.String(16), nullable=False, server_default="manual"),
        sa.Column("external_id", sa.String(64), nullable=True),
        sa.UniqueConstraint("account_id", "external_id", name="uq_real_trades_external"),
        sa.CheckConstraint("kind IN ('buy', 'sell', 'dividend', 'bonus')", name="ck_real_trades_kind"),
    )


def downgrade() -> None:
    op.drop_table("real_trades")
    op.drop_table("accounts")
