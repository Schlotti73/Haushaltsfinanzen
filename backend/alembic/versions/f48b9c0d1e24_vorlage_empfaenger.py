"""Empfänger-Stammsatz an der wiederkehrenden Buchung, Jahres-Tippfehler

Revision ID: f48b9c0d1e24
Revises: e37a8b9c0d13
Create Date: 2026-12-11

- wiederkehrende_buchungen.empfaenger_id: der Empfänger aus den Stammdaten.
  Bestehende Vorlagen werden einmalig über den Namen verknüpft, aber nur, wo
  genau ein Stammsatz passt (Groß-/Kleinschreibung und Leerraum egal). Der
  Text in `empfaenger` bleibt stehen – er ist der Name, den die Buchungen
  tragen, und für Vorlagen ohne Treffer die einzige Angabe.
- Geplante Buchungen einer so verknüpften Vorlage bekommen denselben
  Empfänger, wo sie noch keinen haben: sie wären sonst die einzigen ihrer
  Reihe ohne ihn.
- Start- und Enddaten mit zweistelligem Jahr ("0026-12-28") waren Tippfehler
  im Formular; sie werden auf 20xx gesetzt. Die Termine hängen nur an Monat
  und Tag des Starts, die generierten Buchungen stimmen also schon.

Nur add_column, ohne REFERENCES: ein batch-Umbau würde die Tabelle neu
anlegen. Das Lösen beim Löschen eines Empfängers übernimmt der Router.
"""
from alembic import op
import sqlalchemy as sa

revision = "f48b9c0d1e24"
down_revision = "e37a8b9c0d13"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "wiederkehrende_buchungen",
        sa.Column("empfaenger_id", sa.Integer(), nullable=True),
    )
    op.execute(
        """
        UPDATE wiederkehrende_buchungen
        SET empfaenger_id = (
            SELECT e.id FROM empfaenger e
            WHERE lower(trim(e.name)) = lower(trim(wiederkehrende_buchungen.empfaenger))
        )
        WHERE empfaenger IS NOT NULL AND trim(empfaenger) <> ''
          AND (SELECT count(*) FROM empfaenger e
               WHERE lower(trim(e.name)) = lower(trim(wiederkehrende_buchungen.empfaenger))) = 1
        """
    )
    op.execute(
        """
        UPDATE buchungen
        SET empfaenger_id = (SELECT w.empfaenger_id FROM wiederkehrende_buchungen w
                             WHERE w.id = buchungen.wiederkehrend_id)
        WHERE status = 'geplant' AND empfaenger_id IS NULL
          AND wiederkehrend_id IN (SELECT id FROM wiederkehrende_buchungen
                                   WHERE empfaenger_id IS NOT NULL)
        """
    )
    for spalte in ("start_datum", "end_datum"):
        op.execute(
            f"""
            UPDATE wiederkehrende_buchungen
            SET {spalte} = '20' || substr({spalte}, 3)
            WHERE {spalte} LIKE '00__-__-__'
            """
        )


def downgrade() -> None:
    # drop_column baut die Tabelle in SQLite neu – siehe Kopf.
    pass
