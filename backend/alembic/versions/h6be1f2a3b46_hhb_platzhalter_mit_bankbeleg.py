"""Haushaltsbuch-Platzhalter, die ein Kontoauszug belegt, zu Bank-Buchungen machen.

Reine Datenreparatur, keine Schemaänderung. Der Import konnte eine
Kontoauszug-Zeile einem Platzhalter (quelle 'haushaltsbuch') als vorhandene
Buchung zuordnen. Dann bekam der Platzhalter Hash, Bankfelder und Auszug, blieb
aber Platzhalter, und sein Eintrag stand weiter auf 'offen'. Abgleichen ließ er
sich nicht mehr: dazu braucht es eine zweite Bank-Buchung, und die gab es nie.

Hier geschieht, was der Import jetzt selbst macht
(`services/hhb_deckung.platzhalter_wird_bank`): die Buchung wird quelle
'import', der Eintrag 'verknuepft'. Leere Empfänger-Id und Kategorie kommen
aus dem Geschäft, ein leerer Verwendungszweck aus dem Bankrohtext. Das Datum
bleibt: welches Bankdatum der Auszug hatte, steht nirgends mehr.

Erfasst nur Platzhalter, die ein Auszug nachweislich belegt (Hash oder
Kontoauszug gesetzt). Rückwärts nichts: der alte Zustand war fehlerhaft.

Revision ID: h6be1f2a3b46
Revises: g5ad0e1f2a35
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa

revision = "h6be1f2a3b46"
down_revision = "g5ad0e1f2a35"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    betroffene = conn.execute(sa.text("""
        SELECT b.id AS buchung, e.id AS eintrag, g.empfaenger_id, g.standard_kategorie_id
        FROM buchungen b
        JOIN haushaltsbuch_eintrag e ON e.buchung_id = b.id
        LEFT JOIN geschaeft g ON g.id = e.geschaeft_id
        WHERE b.quelle = 'haushaltsbuch'
          AND (b.import_hash IS NOT NULL OR b.kontoauszug_id IS NOT NULL)
    """)).mappings().all()

    for r in betroffene:
        conn.execute(sa.text("""
            UPDATE buchungen
               SET quelle = 'import',
                   empfaenger_id = COALESCE(empfaenger_id, :emp),
                   kategorie_id = COALESCE(kategorie_id, :kat),
                   verwendungszweck = COALESCE(NULLIF(verwendungszweck, ''), import_verwendungszweck)
             WHERE id = :id
        """), {"id": r["buchung"], "emp": r["empfaenger_id"], "kat": r["standard_kategorie_id"]})
        conn.execute(sa.text(
            "UPDATE haushaltsbuch_eintrag SET abgleich_status = 'verknuepft' "
            "WHERE id = :e AND abgleich_status = 'offen'"
        ), {"e": r["eintrag"]})


def downgrade() -> None:
    pass
