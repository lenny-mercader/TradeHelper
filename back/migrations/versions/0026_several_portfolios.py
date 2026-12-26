"""several paper portfolios per user, each with its own starting cash

`portfolios` held one row per user, with their settings (pro mode, alert e-mail). Those stay in
`user_settings`; the money moves to a new `portfolios`, one row per portfolio, that orders point to.

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None

MONEY = sa.Numeric(18, 2)


def upgrade() -> None:
    op.rename_table("portfolios", "user_settings")
    op.execute("ALTER INDEX portfolios_pkey RENAME TO user_settings_pkey")
    op.create_table(
        "portfolios",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.String(64),
            sa.ForeignKey("user_settings.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(60)),
        sa.Column("initial_cash", MONEY, nullable=False),
        sa.Column("cash", MONEY, nullable=False),
        sa.Column("started_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_portfolios_user_id", "portfolios", ["user_id"])
    op.execute(
        "INSERT INTO portfolios (user_id, initial_cash, cash, started_on, created_at) "
        "SELECT user_id, initial_cash, cash, started_on, created_at FROM user_settings ORDER BY created_at"
    )
    op.add_column("orders", sa.Column("portfolio_id", sa.BigInteger()))
    op.execute("UPDATE orders SET portfolio_id = p.id FROM portfolios p WHERE p.user_id = orders.user_id")
    op.alter_column("orders", "portfolio_id", nullable=False)
    op.create_foreign_key(
        "orders_portfolio_id_fkey", "orders", "portfolios", ["portfolio_id"], ["id"], ondelete="CASCADE"
    )
    op.create_index("ix_orders_portfolio_id", "orders", ["portfolio_id"])
    op.drop_column("orders", "user_id")  # with its index and foreign key
    for column in ("initial_cash", "cash", "started_on"):
        op.drop_column("user_settings", column)


def downgrade() -> None:
    """Back to one portfolio per user: the oldest is kept, the others are lost."""
    op.execute(
        "DELETE FROM portfolios p USING portfolios older WHERE older.user_id = p.user_id AND older.id < p.id"
    )
    op.add_column("orders", sa.Column("user_id", sa.String(64)))
    op.execute("UPDATE orders SET user_id = p.user_id FROM portfolios p WHERE p.id = orders.portfolio_id")
    op.alter_column("orders", "user_id", nullable=False)
    op.drop_column("orders", "portfolio_id")
    op.add_column("user_settings", sa.Column("initial_cash", MONEY))
    op.add_column("user_settings", sa.Column("cash", MONEY))
    op.add_column("user_settings", sa.Column("started_on", sa.Date()))
    op.execute(
        "UPDATE user_settings s SET initial_cash = p.initial_cash, cash = p.cash, started_on = p.started_on "
        "FROM portfolios p WHERE p.user_id = s.user_id"
    )
    # Settings saved without ever opening the simulator.
    op.execute(
        "UPDATE user_settings SET initial_cash = 10000, cash = 10000, started_on = CURRENT_DATE "
        "WHERE initial_cash IS NULL"
    )
    for column in ("initial_cash", "cash", "started_on"):
        op.alter_column("user_settings", column, nullable=False)
    op.drop_table("portfolios")
    op.rename_table("user_settings", "portfolios")
    op.execute("ALTER INDEX user_settings_pkey RENAME TO portfolios_pkey")
    op.create_foreign_key("orders_user_id_fkey", "orders", "portfolios", ["user_id"], ["user_id"], ondelete="CASCADE")
    op.create_index("ix_orders_user_id", "orders", ["user_id"])
