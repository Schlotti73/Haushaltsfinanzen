"""Wie aktuell die Kontoauszüge je Konto sind.

Regel (abgenommen im Grillen zu UI v0.1, Punkt 5/6):

- Stand = das späteste `zeitraum_bis` im Auszugs-Archiv. Fehlt das, das Datum
  der letzten Buchung, die ein Auszug belegt (kontoauszug_id, import_hash oder
  quelle='import' – Importe vor dem Archiv haben nur die beiden letzten).
- Der Stand wird auf das Ende seines Rhythmus-Zeitraums aufgerundet. Der
  Zeitraum aus dem Archiv endet oft am Tag der letzten Buchung (28.10.), der
  Auszug selbst aber am Monatsende; das Aufrunden macht das egal.
- Zeiträume zählen ab Januar: quartalsweise endet am 31.03./30.06./…,
  halbjährlich am 30.06./31.12., jährlich am 31.12.
- Fällig ist der nächste Zeitraum, sobald er vorbei ist und die Karenz
  (globale Einstellung in Tagen) verstrichen ist. Monatlich, Stand 31.10.,
  Karenz 10: der Auszug für November ist ab dem 10.12. überfällig.
- Ein Konto mit Rhythmus, aber ohne jeden Import, ist "nie" – es mahnt,
  damit ein vergessenes Konto auffällt. Wer es von Hand führt, stellt
  "keiner" ein.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Optional

from dateutil.relativedelta import relativedelta
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models import Buchung, Konto, Kontoauszug
from app.schemas import KontoAuszugStatus
from app.services import einstellungen as einst


def zeitraum_ende(tag: date, monate: int) -> date:
    """Letzter Tag des Rhythmus-Zeitraums, in dem `tag` liegt."""
    index = (tag.month - 1) // monate
    erster_danach = date(tag.year, 1, 1) + relativedelta(months=(index + 1) * monate)
    return erster_danach - timedelta(days=1)


def naechstes_ende(ende: date, monate: int) -> date:
    """Ende des Zeitraums, der auf den mit `ende` folgt."""
    return ende + timedelta(days=1) + relativedelta(months=monate) - timedelta(days=1)


def _letzte_staende(db: Session) -> dict[int, tuple[str, str]]:
    """Konto-ID → (Datum, Quelle) des jüngsten belegten Standes."""
    aus: dict[int, tuple[str, str]] = {}
    for konto_id, bis in (
        db.query(Kontoauszug.konto_id, func.max(Kontoauszug.zeitraum_bis))
        .filter(Kontoauszug.zeitraum_bis.isnot(None))
        .group_by(Kontoauszug.konto_id)
        .all()
    ):
        if konto_id and bis:
            aus[konto_id] = (bis[:10], "archiv")
    for konto_id, datum in (
        db.query(Buchung.konto_id, func.max(Buchung.datum))
        .filter(or_(
            Buchung.kontoauszug_id.isnot(None),
            Buchung.import_hash.isnot(None),
            Buchung.quelle == "import",
        ))
        .group_by(Buchung.konto_id)
        .all()
    ):
        if konto_id and datum and konto_id not in aus:
            aus[konto_id] = (datum[:10], "buchung")
    return aus


def status_je_konto(db: Session, heute: Optional[date] = None) -> list[KontoAuszugStatus]:
    """Status aller aktiven Konten, in der Reihenfolge der Konten-Übersicht."""
    heute = heute or date.today()
    karenz = einst.erinnerung_auszug_karenz(db)
    staende = _letzte_staende(db)
    aus: list[KontoAuszugStatus] = []
    for k in (
        db.query(Konto).filter(Konto.aktiv == True).order_by(Konto.sortierung, Konto.name).all()
    ):
        monate = k.kontoauszug_rhythmus or 0
        zeile = KontoAuszugStatus(konto_id=k.id, konto=k.name, rhythmus=monate)
        stand = staende.get(k.id)
        if stand:
            tag = date.fromisoformat(stand[0])
            zeile.stand_quelle = stand[1]
            if monate:
                ende = zeitraum_ende(tag, monate)
                faellig = naechstes_ende(ende, monate) + timedelta(days=karenz)
                zeile.stand = ende.isoformat()
                zeile.faellig_ab = faellig.isoformat()
                zeile.status = "ueberfaellig" if faellig <= heute else "aktuell"
            else:
                zeile.stand = tag.isoformat()
        elif monate:
            zeile.status = "nie"
        aus.append(zeile)
    return aus
