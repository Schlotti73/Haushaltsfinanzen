"""Verträge: Art, Gebäude, Bescheid und Angaben je Art.

`art` ist eine feste Liste (Versicherung, Energie, …, Öffentliche Abgabe,
Sonstiges). Bestehende Verträge bekommen „sonstiges“: welche Art sie haben,
weiß nur der Mensch, und ein falsch geratenes „Öffentliche Abgabe“ würde den
Kündigungstermin ausblenden.

`gebaeude_id` folgt dem Muster von `fahrzeug_id`; `bescheid_vom` gilt nur
für öffentliche Abgaben; `zusatz` hält die Felder je Art als JSON.

Revision ID: n4c5d6e7f809
Revises: k9e14c5d6e79
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa

revision = "n4c5d6e7f809"
down_revision = "k9e14c5d6e79"
branch_labels = None
depends_on = None


def _spalten(conn, tabelle: str) -> set[str]:
    return {r[1] for r in conn.execute(sa.text(f"PRAGMA table_info({tabelle})"))}


def upgrade() -> None:
    conn = op.get_bind()
    vorhanden = _spalten(conn, "vertraege")
    if "art" not in vorhanden:
        conn.execute(sa.text(
            "ALTER TABLE vertraege ADD COLUMN art VARCHAR NOT NULL DEFAULT 'sonstiges'"
        ))
    if "gebaeude_id" not in vorhanden:
        conn.execute(sa.text(
            "ALTER TABLE vertraege ADD COLUMN gebaeude_id INTEGER"
            " REFERENCES gebaeude(id) ON DELETE SET NULL"
        ))
        conn.execute(sa.text("CREATE INDEX idx_vertraege_gebaeude ON vertraege(gebaeude_id)"))
    if "bescheid_vom" not in vorhanden:
        conn.execute(sa.text("ALTER TABLE vertraege ADD COLUMN bescheid_vom VARCHAR"))
    if "zusatz" not in vorhanden:
        conn.execute(sa.text("ALTER TABLE vertraege ADD COLUMN zusatz JSON"))


def downgrade() -> None:
    conn = op.get_bind()
    vorhanden = _spalten(conn, "vertraege")
    if "gebaeude_id" in vorhanden:
        conn.execute(sa.text("DROP INDEX IF EXISTS idx_vertraege_gebaeude"))
    for spalte in ("zusatz", "bescheid_vom", "gebaeude_id", "art"):
        if spalte in vorhanden:
            conn.execute(sa.text(f"ALTER TABLE vertraege DROP COLUMN {spalte}"))
