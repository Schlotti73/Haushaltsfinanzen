"""Haushaltsbuch: Herkunft des Eintrags, abgelehnte Empfänger-Vorschläge.

- `haushaltsbuch_eintrag.herkunft`: 'erfasst' (bisher alle) oder 'buchung'
  für Einträge, die nachträglich aus einer Bank-Buchung angelegt werden.
- `geschaeft_empfaenger_abgelehnt`: merkt sich, welchen Namensvorschlag
  Geschäft ↔ Empfänger der Nutzer verworfen hat.

Revision ID: d26f7a8b9c02
Revises: c15e6f7a8b91
Create Date: 2026-12-11
"""

from alembic import op
import sqlalchemy as sa

revision = "d26f7a8b9c02"
down_revision = "c15e6f7a8b91"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Direktes ADD COLUMN statt batch: batch baut die Tabelle neu, und mit
    # foreign_keys=ON risse das DROP der alten Tabelle Positionen und Belege mit.
    op.add_column("haushaltsbuch_eintrag", sa.Column("herkunft", sa.String(), nullable=False, server_default="erfasst"))
    op.create_table(
        "geschaeft_empfaenger_abgelehnt",
        sa.Column("geschaeft_id", sa.Integer(), sa.ForeignKey("geschaeft.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("empfaenger_id", sa.Integer(), sa.ForeignKey("empfaenger.id", ondelete="CASCADE"), primary_key=True),
    )


def downgrade() -> None:
    op.drop_table("geschaeft_empfaenger_abgelehnt")
    op.drop_column("haushaltsbuch_eintrag", "herkunft")
