"""Benutzer: eigene Anordnung des Seitenmenues.

`menue` haelt als JSON die Reihenfolge der Gruppen, der Eintraege je Gruppe
und die ausgeblendeten Eintraege. NULL heisst Standard-Anordnung. Die bisher
im Browser (localStorage) gespeicherten ausgeblendeten Module uebernimmt das
Frontend beim ersten Laden.

Revision ID: r1a2b3c4d5e6
Revises: n4c5d6e7f809
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa

revision = "r1a2b3c4d5e6"
down_revision = "n4c5d6e7f809"
branch_labels = None
depends_on = None


def _spalten(conn, tabelle: str) -> set[str]:
    return {r[1] for r in conn.execute(sa.text(f"PRAGMA table_info({tabelle})"))}


def upgrade() -> None:
    conn = op.get_bind()
    if "menue" not in _spalten(conn, "benutzer"):
        conn.execute(sa.text("ALTER TABLE benutzer ADD COLUMN menue JSON"))


def downgrade() -> None:
    conn = op.get_bind()
    if "menue" in _spalten(conn, "benutzer"):
        conn.execute(sa.text("ALTER TABLE benutzer DROP COLUMN menue"))
