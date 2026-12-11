"""Offene Haushaltsbuch-Einträge mit eindeutiger Bank-Buchung abgleichen.

Reine Datenreparatur, keine Schemaänderung. Ein offener Eintrag hängt an
seiner Platzhalter-Buchung (quelle 'haushaltsbuch'), die im Saldo zählt. Wurde
der Kontoauszug mit demselben Einkauf importiert, ohne dass jemand die beiden
abgeglichen hat, zählt der Einkauf doppelt – in Saldo und Statistik. Die
Bereinigung c15e6f7a8b91 hat das nicht erfasst: sie kümmerte sich nur um
gekoppelte oder fälschlich als verknüpft markierte Einträge.

Abgeglichen wird wie in `services/hhb_deckung.ersetze_platzhalter`: der Eintrag
wandert auf die Bank-Buchung (Status 'verknuepft'), der Platzhalter wird
gelöscht. Positionen und Fotos hängen am Eintrag und bleiben.

Nur eindeutige Paare: gleiches Konto, gleiches Datum, gleicher Betrag, die
Bank-Buchung ist gebucht, nicht selbst ein Platzhalter und deckt noch keinen
Eintrag – und weder der Platzhalter noch die Bank-Buchung hat einen zweiten
Kandidaten. Alles andere bleibt offen für die Abgleich-Ansicht.

Rückwärts nichts: die alten Zustände waren fehlerhaft.

Revision ID: g5ad0e1f2a35
Revises: f48b9c0d1e24
Create Date: 2026-12-11
"""

from collections import Counter

from alembic import op
import sqlalchemy as sa

revision = "g5ad0e1f2a35"
down_revision = "f48b9c0d1e24"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    kandidaten = conn.execute(sa.text("""
        SELECT e.id AS eintrag, p.id AS platzhalter, b.id AS bank
        FROM haushaltsbuch_eintrag e
        JOIN buchungen p ON p.id = e.buchung_id
        JOIN buchungen b ON b.konto_id = p.konto_id
                        AND b.datum = p.datum
                        AND b.betrag = p.betrag
                        AND b.id != p.id
        WHERE e.abgleich_status = 'offen'
          AND p.quelle = 'haushaltsbuch'
          AND b.quelle != 'haushaltsbuch'
          AND b.status = 'gebucht'
          AND NOT EXISTS (SELECT 1 FROM haushaltsbuch_eintrag x WHERE x.buchung_id = b.id)
    """)).mappings().all()

    je_platzhalter = Counter(k["platzhalter"] for k in kandidaten)
    je_bank = Counter(k["bank"] for k in kandidaten)
    for k in kandidaten:
        if je_platzhalter[k["platzhalter"]] != 1 or je_bank[k["bank"]] != 1:
            continue
        conn.execute(sa.text(
            "UPDATE haushaltsbuch_eintrag SET buchung_id = :bank, abgleich_status = 'verknuepft' WHERE id = :e"
        ), {"bank": k["bank"], "e": k["eintrag"]})
        for sql in (
            "DELETE FROM buchung_positionen WHERE buchung_id = :id",
            "DELETE FROM belege WHERE buchung_id = :id",
            "UPDATE buchungen SET verknuepft_mit_id = NULL WHERE verknuepft_mit_id = :id",
            "UPDATE buchungen SET gegenbuchung_id = NULL, ist_transfer = 0 WHERE gegenbuchung_id = :id",
            "DELETE FROM buchungen WHERE id = :id",
        ):
            conn.execute(sa.text(sql), {"id": k["platzhalter"]})


def downgrade() -> None:
    pass
