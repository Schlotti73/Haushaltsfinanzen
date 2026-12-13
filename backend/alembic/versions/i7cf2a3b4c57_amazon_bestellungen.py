"""Amazon-Bestellungen: Bestellnummer an der Buchung, Bestellungen mit Artikeln.

Neu: `buchungen.bestellnummer` sowie die Tabellen `amazon_bestellung` und
`amazon_artikel`. Die Bestellnummer wird für den Bestand aus dem Bankrohtext
nachgetragen (Empfänger, Verwendungszweck) - genau so, wie der Import sie ab
jetzt für neue Buchungen setzt (`services/amazon.setze_bestellnummer`).

Nicht zu verwechseln mit dem früheren, per m3b4c5d6e7f8 entfernten
CSV-Abgleich: der hängte eine Bestellung an genau eine Buchung, was bei
Teillieferungen nicht aufging.

Revision ID: i7cf2a3b4c57
Revises: h6be1f2a3b46
Create Date: 2026-12-13
"""

import re

from alembic import op
import sqlalchemy as sa

revision = "i7cf2a3b4c57"
down_revision = "h6be1f2a3b46"
branch_labels = None
depends_on = None

# Wie services/amazon.BESTELLNR_RE - hier kopiert, damit die Migration nicht
# vom späteren Stand des App-Codes abhängt.
_NR = re.compile(r"(?<![\dA-Za-z])(\d{3}|D01)-(\d{7})-(\d{7})(?!\d)")


def upgrade() -> None:
    op.create_table(
        "amazon_bestellung",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("nr", sa.String, nullable=False, unique=True),
        sa.Column("datum", sa.String),
        sa.Column("summe", sa.Float),
        sa.Column("summe_text", sa.String),
        sa.Column("status", sa.String),
        sa.Column("quelle", sa.String, nullable=False, server_default="lesezeichen"),
        sa.Column("eingelesen_am", sa.DateTime, nullable=False),
        sa.Column("aktualisiert_am", sa.DateTime, nullable=False),
    )
    op.create_table(
        "amazon_artikel",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("bestellung_id", sa.Integer,
                  sa.ForeignKey("amazon_bestellung.id", ondelete="CASCADE"), nullable=False),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("titel", sa.Text, nullable=False),
        sa.Column("kurzname", sa.String),
    )
    op.create_index("ix_amazon_artikel_bestellung_id", "amazon_artikel", ["bestellung_id"])

    op.add_column("buchungen", sa.Column("bestellnummer", sa.String))
    op.create_index("ix_buchungen_bestellnummer", "buchungen", ["bestellnummer"])

    conn = op.get_bind()
    zeilen = conn.execute(sa.text(
        "SELECT id, import_empfaenger, import_verwendungszweck, verwendungszweck FROM buchungen"
        # Nur Girokonten, wie services/amazon.KONTO_TYPEN
        " WHERE konto_id IN (SELECT id FROM konten WHERE typ = 'giro')"
    )).fetchall()
    for bid, *texte in zeilen:
        for text in texte:
            m = _NR.search(text or "")
            if m:
                conn.execute(
                    sa.text("UPDATE buchungen SET bestellnummer = :nr WHERE id = :id"),
                    {"nr": f"{m.group(1)}-{m.group(2)}-{m.group(3)}", "id": bid},
                )
                break


def downgrade() -> None:
    op.drop_index("ix_buchungen_bestellnummer", table_name="buchungen")
    with op.batch_alter_table("buchungen") as batch:
        batch.drop_column("bestellnummer")
    op.drop_index("ix_amazon_artikel_bestellung_id", table_name="amazon_artikel")
    op.drop_table("amazon_artikel")
    op.drop_table("amazon_bestellung")
