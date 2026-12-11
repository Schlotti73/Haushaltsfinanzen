"""Welchem Jahr eine Kostenbuchung zugerechnet wird.

Manche Beiträge werden im Herbst für das nächste Jahr bezahlt – die
KFZ-Versicherung etwa im November für das ganze Folgejahr. Nach dem
Zahlungsdatum gezählt, fehlt der Beitrag in seinem Jahr und steht doppelt im
Jahr davor. Die Regel "zählt fürs Folgejahr ab Monat X" verschiebt solche
Zahlungen in der Kostenrechnung um ein Jahr; die Buchung selbst bleibt, wo
sie ist (Saldo, Statistik und Liquidität sehen weiter das Zahlungsdatum).

Gemeinsam für alle Kostenstellen gedacht: das Fahrzeug nutzt es, das Gebäude
(Gebäudeversicherung) kann es mit derselben Spalte an seiner Zuordnung
übernehmen.
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import Integer, func
from sqlalchemy.orm import Session

from app.models import Buchung

# Erlaubte Monate für die Regel. Früher als Juli ergibt keinen Sinn: eine
# Zahlung im ersten Halbjahr ist kein Vorausbeitrag fürs nächste Jahr.
MONATE = (7, 8, 9, 10, 11, 12)


def kostenjahr(datum: str, ab_monat: Optional[int]) -> int:
    """Das Jahr, dem eine Zahlung vom `datum` (ISO) zugerechnet wird."""
    jahr, monat = int(datum[:4]), int(datum[5:7])
    if ab_monat and monat >= ab_monat:
        return jahr + 1
    return jahr


def kosten_je_jahr(db: Session, regeln: dict[int, Optional[int]]) -> dict[int, float]:
    """Kosten der Kategorien je Jahr, aus den gebuchten Buchungen.

    `regeln`: Kategorie-ID → Folgejahr-Monat oder None. Ausgaben stehen
    negativ in den Buchungen und werden hier positive Kosten; eine Erstattung
    bleibt negativ und mindert das Jahr (kein abs()).
    """
    ids = [k for k in regeln if k]
    if not ids:
        return {}
    # Je Kategorie, Jahr und Monat summiert – genug, um die Regel anzuwenden,
    # ohne jede einzelne Buchung zu laden.
    rows = (
        db.query(
            Buchung.kategorie_id,
            func.substr(Buchung.datum, 1, 7),
            func.sum(Buchung.betrag),
        )
        .filter(Buchung.kategorie_id.in_(ids), Buchung.status == "gebucht")
        .group_by(Buchung.kategorie_id, func.substr(Buchung.datum, 1, 7))
        .all()
    )
    aus: dict[int, float] = {}
    for kat, monat, summe in rows:
        if not monat:
            continue
        j = kostenjahr(monat + "-01", regeln.get(kat))
        aus[j] = aus.get(j, 0.0) - (summe or 0.0)
    return {j: round(s, 2) for j, s in aus.items()}


def verschobene(db: Session, regeln: dict[int, Optional[int]], ab_jahr: int) -> list[Buchung]:
    """Die Buchungen, die die Regel in ein anderes Jahr legt (ab `ab_jahr`)."""
    aus: list[Buchung] = []
    for kat, ab in regeln.items():
        if not ab:
            continue
        aus += (
            db.query(Buchung)
            .filter(
                Buchung.kategorie_id == kat,
                Buchung.status == "gebucht",
                Buchung.datum >= f"{ab_jahr - 1}-{ab:02d}-01",
                func.cast(func.substr(Buchung.datum, 6, 2), Integer) >= ab,
            )
            .all()
        )
    return sorted(aus, key=lambda b: b.datum, reverse=True)

