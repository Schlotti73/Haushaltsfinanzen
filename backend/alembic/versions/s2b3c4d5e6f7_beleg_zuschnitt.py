"""Belege: bestätigter Zuschnitt eines Fotos.

`zuschnitt` hält als JSON die vier Ecken (relativ zum Original), die Drehung
und ob von Hand gedreht wurde. NULL heißt: ganzes Foto, nichts zugeschnitten.
Das Original bleibt unverändert, der Zuschnitt liegt als abgeleitete Datei
`<name>.zuschnitt.jpg` daneben (services/zuschnitt.py).

Revision ID: s2b3c4d5e6f7
Revises: r1a2b3c4d5e6
Create Date: 2026-12-18
"""

from alembic import op
import sqlalchemy as sa

revision = "s2b3c4d5e6f7"
down_revision = "r1a2b3c4d5e6"
branch_labels = None
depends_on = None


def _spalten(conn, tabelle: str) -> set[str]:
    return {r[1] for r in conn.execute(sa.text(f"PRAGMA table_info({tabelle})"))}


def upgrade() -> None:
    conn = op.get_bind()
    if "zuschnitt" not in _spalten(conn, "belege"):
        conn.execute(sa.text("ALTER TABLE belege ADD COLUMN zuschnitt JSON"))


def downgrade() -> None:
    conn = op.get_bind()
    if "zuschnitt" in _spalten(conn, "belege"):
        conn.execute(sa.text("ALTER TABLE belege DROP COLUMN zuschnitt"))
