"""Amazon: Bestellung als „anders bezahlt“ kennzeichnen.

Eine Bestellung, die über ein Konto außerhalb der App (oder mit Gutschein)
bezahlt wurde, bekommt nie eine Abbuchung und stünde sonst für immer unter
„wartet auf Abbuchung“.

Revision ID: k9e14c5d6e79
Revises: j8d03b4c5d68
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa

revision = "k9e14c5d6e79"
down_revision = "j8d03b4c5d68"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("amazon_bestellung") as batch:
        batch.add_column(sa.Column("anders_bezahlt", sa.Boolean, nullable=False,
                                   server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("amazon_bestellung") as batch:
        batch.drop_column("anders_bezahlt")
