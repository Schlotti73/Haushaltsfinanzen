"""Amazon: Artikel einer Teillieferung ihrer Abbuchung zuweisen.

Eine Bestellung mit mehreren Abbuchungen zeigt ohne Zuweisung an jeder
Abbuchung alle Artikel. Welcher Artikel in welcher Abbuchung steckt, verrät die
Bestellübersicht nicht (keine Einzelpreise) - das legt man von Hand fest.
n:m, weil derselbe Artikel in zwei Sendungen kommen kann (zwei Stück).

Revision ID: j8d03b4c5d68
Revises: i7cf2a3b4c57
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa

revision = "j8d03b4c5d68"
down_revision = "i7cf2a3b4c57"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "amazon_artikel_buchung",
        sa.Column("artikel_id", sa.Integer,
                  sa.ForeignKey("amazon_artikel.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("buchung_id", sa.Integer,
                  sa.ForeignKey("buchungen.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_amazon_artikel_buchung_buchung_id", "amazon_artikel_buchung", ["buchung_id"])


def downgrade() -> None:
    op.drop_index("ix_amazon_artikel_buchung_buchung_id", table_name="amazon_artikel_buchung")
    op.drop_table("amazon_artikel_buchung")
