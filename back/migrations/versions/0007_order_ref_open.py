"""orders.ref_close -> ref_open: split detection compares the fill day's open

The close of a stored bar can be provisional (Yahoo's daily history includes the session in
progress); the open is final once the session has started. Rows filled before this keep their
close as the reference, which the 20 % split threshold tolerates.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-01
"""
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("orders", "ref_close", new_column_name="ref_open")


def downgrade() -> None:
    op.alter_column("orders", "ref_open", new_column_name="ref_close")
