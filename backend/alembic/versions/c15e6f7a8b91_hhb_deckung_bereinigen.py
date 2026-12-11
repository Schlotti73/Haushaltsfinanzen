"""Haushaltsbuch-Deckung und Transfer-Waisen bereinigen.

Reine Datenreparatur, keine Schemaänderung. Drei Altlasten:

1. Alte HHB-Verknüpfung (Phase 7.1): Platzhalter und Bank-Buchung waren über
   `verknuepft_mit_id` gekoppelt und standen beide im Saldo. Der Eintrag wird
   auf die Bank-Buchung umgehängt, der Platzhalter gelöscht – so, wie es der
   Abgleich aus Phase 8.5 von Anfang an tut. Danach wird `verknuepft_mit_id`
   für das Haushaltsbuch nirgends mehr gesetzt.
2. "Selbst bestätigt": Einträge auf `verknuepft`, deren Buchung noch der
   Platzhalter ist. Der Status log, der Einkauf zählte doppelt. Sie gehen
   zurück auf `offen` und erscheinen in der Abgleich-Ansicht.
3. Transfers, deren Gegenbuchung gelöscht wurde, tragen noch `ist_transfer`.

Rückwärts nichts: gelöschte Platzhalter lassen sich nicht sinnvoll
wiederherstellen, und die alten Zustände waren fehlerhaft.

Revision ID: c15e6f7a8b91
Revises: b04c5d6e7f80
Create Date: 2026-12-11
"""

from alembic import op
import sqlalchemy as sa

revision = "c15e6f7a8b91"
down_revision = "b04c5d6e7f80"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Alte Paare: Platzhalter (quelle haushaltsbuch) -> Bank-Buchung.
    paare = conn.execute(sa.text("""
        SELECT p.id AS platzhalter, p.verknuepft_mit_id AS bank, e.id AS eintrag
        FROM buchungen p
        JOIN buchungen b ON b.id = p.verknuepft_mit_id
        JOIN haushaltsbuch_eintrag e ON e.buchung_id = p.id
        WHERE p.quelle = 'haushaltsbuch'
          AND b.quelle != 'haushaltsbuch'
          AND NOT EXISTS (SELECT 1 FROM haushaltsbuch_eintrag x WHERE x.buchung_id = b.id)
    """)).mappings().all()
    for p in paare:
        conn.execute(sa.text(
            "UPDATE haushaltsbuch_eintrag SET buchung_id = :bank, abgleich_status = 'verknuepft' WHERE id = :e"
        ), {"bank": p["bank"], "e": p["eintrag"]})
        for sql in (
            "DELETE FROM buchung_positionen WHERE buchung_id = :id",
            "DELETE FROM belege WHERE buchung_id = :id",
            "UPDATE buchungen SET verknuepft_mit_id = NULL WHERE verknuepft_mit_id = :id",
            "UPDATE buchungen SET gegenbuchung_id = NULL, ist_transfer = 0 WHERE gegenbuchung_id = :id",
            "DELETE FROM buchungen WHERE id = :id",
        ):
            conn.execute(sa.text(sql), {"id": p["platzhalter"]})

    conn.execute(sa.text("""
        UPDATE buchungen SET verknuepft_mit_id = NULL, verknuepfung_typ = NULL
        WHERE verknuepfung_typ IN ('haushaltsbuch', 'kontoauszug')
    """))

    # 2. Als verknüpft markiert, aber noch auf dem Platzhalter.
    conn.execute(sa.text("""
        UPDATE haushaltsbuch_eintrag
        SET abgleich_status = CASE WHEN bezahlart = 'bar' THEN 'bar_ohne_konto' ELSE 'offen' END
        WHERE abgleich_status = 'verknuepft'
          AND buchung_id IN (SELECT id FROM buchungen WHERE quelle = 'haushaltsbuch')
    """))

    # 3. Transfer ohne Gegenbuchung.
    conn.execute(sa.text("""
        UPDATE buchungen SET ist_transfer = 0, gegenbuchung_id = NULL
        WHERE ist_transfer = 1
          AND (gegenbuchung_id IS NULL OR gegenbuchung_id NOT IN (SELECT id FROM buchungen))
    """))


def downgrade() -> None:
    pass
