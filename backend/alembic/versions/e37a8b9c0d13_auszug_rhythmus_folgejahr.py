"""Kontoauszug-Rhythmus je Konto, Folgejahr-Regel je Fahrzeug-Kostenart

Revision ID: e37a8b9c0d13
Revises: d26f7a8b9c02
Create Date: 2026-12-11

- konten.kontoauszug_rhythmus: Monate zwischen zwei Auszügen (0 = keiner,
  1, 2, 3, 6, 12). Konten, die schon einmal einen Import hatten, starten mit
  1 (monatlich) – das ist, was die bisherige Erinnerung für sie annahm.
- fahrzeug_kostenkategorie.folgejahr_ab_monat: Zahlungen ab diesem Monat
  zählen in der Kostenrechnung zum Folgejahr (NULL = Zahlungsjahr).

Nur add_column: ein batch-Umbau von konten würde die Tabelle neu anlegen, und
mit foreign_keys=ON hängen Buchungen per CASCADE daran.
"""
from alembic import op
import sqlalchemy as sa

revision = "e37a8b9c0d13"
down_revision = "d26f7a8b9c02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "konten",
        sa.Column("kontoauszug_rhythmus", sa.Integer(), nullable=False, server_default="0"),
    )
    op.execute(
        """
        UPDATE konten SET kontoauszug_rhythmus = 1
        WHERE id IN (SELECT konto_id FROM kontoauszug WHERE konto_id IS NOT NULL)
           OR id IN (SELECT konto_id FROM buchungen
                     WHERE konto_id IS NOT NULL
                       AND (kontoauszug_id IS NOT NULL OR import_hash IS NOT NULL
                            OR quelle = 'import'))
        """
    )
    op.add_column(
        "fahrzeug_kostenkategorie",
        sa.Column("folgejahr_ab_monat", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    # drop_column baut die Tabelle in SQLite neu – siehe Kopf. Darum bleiben
    # die Spalten stehen; sie stören eine ältere Fassung nicht.
    pass
