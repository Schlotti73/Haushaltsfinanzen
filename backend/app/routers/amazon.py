"""Amazon-Bestellungen: einlesen (Lesezeichen oder Screenshot), Liste, Zuordnung.

Fachliche Regeln stehen in `services/amazon.py`; der Ablauf für den Nutzer:
1. Einlesen liefert eine Vorschau (nichts wird gespeichert).
2. Übernehmen speichert Bestellungen und Artikel.
3. Die Buchungen zeigen die Artikel über die Bestellnummer, die der
   Kontoauszug-Import aus dem Bankrohtext setzt.
"""

from __future__ import annotations

import logging
import time
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Body, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import AmazonArtikel, AmazonArtikelBuchung, AmazonBestellung, Buchung, Kategorie
from app.services import amazon
from app.services.ocr.amazon_screenshot import KeineBestellungen, lies_bestellungen

router = APIRouter(prefix="/amazon", tags=["amazon"])
_log = logging.getLogger(__name__)

MAX_BILD_BYTES = 15 * 1024 * 1024
LESEZEICHEN_FORMAT = "haushaltsfinanzen-amazon"


class Einlesen(BaseModel):
    """Inhalt der Zwischenablage aus dem Lesezeichen oder die Vorschau zum Übernehmen."""
    format: Optional[str] = None
    quelle: str = "lesezeichen"
    bestellungen: list[dict]


class ArtikelAenderung(BaseModel):
    kurzname: str


class Zuordnen(BaseModel):
    buchung_id: int


def _bereinigt(roh: list[dict]) -> list[dict]:
    return [b for b in (amazon.eingabe_bereinigen(x) for x in roh if isinstance(x, dict)) if b]


@router.post("/vorschau")
def vorschau(body: Einlesen, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Was das Lesezeichen kopiert hat, mit Zuordnung zu den Buchungen."""
    if body.format and body.format != LESEZEICHEN_FORMAT:
        raise HTTPException(400, "Unbekanntes Format in der Zwischenablage.")
    bestellungen = amazon.zusammenfuehren([_bereinigt(body.bestellungen)])
    if not bestellungen:
        raise HTTPException(422, "Keine Bestellung mit gültiger Bestellnummer gefunden.")
    return {"bestellungen": amazon.vorschau(db, bestellungen)}


@router.post("/screenshot")
async def screenshot(
    bilder: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Liest Bestellungen aus Screenshots. Die Bilder werden nicht gespeichert."""
    start = time.monotonic()
    listen = []
    hinweise = []
    for i, bild in enumerate(bilder, start=1):
        inhalt = await bild.read()
        if len(inhalt) > MAX_BILD_BYTES:
            raise HTTPException(413, f"Bild {i} ist größer als 15 MB.")
        try:
            listen.append(_bereinigt(lies_bestellungen(inhalt)))
        except KeineBestellungen as exc:
            hinweise.append(f"Bild {i}: {exc}")
            listen.append([])
        except ValueError as exc:
            raise HTTPException(422, f"Bild {i}: {exc}") from exc
    gefunden = sum(len(x) for x in listen)
    bestellungen = amazon.zusammenfuehren(listen)
    if not bestellungen:
        raise HTTPException(422, " ".join(hinweise) or "Keine Bestellung erkannt.")
    return {
        "bestellungen": amazon.vorschau(db, bestellungen),
        "je_bild": [len(x) for x in listen],
        "doppelt": gefunden - len(bestellungen),
        "sekunden": round(time.monotonic() - start, 1),
        "hinweise": hinweise,
    }


@router.post("/uebernehmen")
def uebernehmen(body: Einlesen, db: Session = Depends(get_db), _=Depends(get_current_user)):
    quelle = body.quelle if body.quelle in ("lesezeichen", "screenshot") else "lesezeichen"
    bestellungen = amazon.zusammenfuehren([_bereinigt(body.bestellungen)])
    if not bestellungen:
        raise HTTPException(422, "Keine Bestellung mit gültiger Bestellnummer.")
    ergebnis = amazon.uebernehmen(db, bestellungen, quelle)
    db.commit()
    return ergebnis


def _sonstiges_ids(db: Session) -> set[int]:
    return {
        kid for (kid,) in db.query(Kategorie.id)
        .filter(func.lower(Kategorie.name) == "sonstiges").all()
    }


def _bestellung_out(best: AmazonBestellung, buchungen: list[Buchung],
                    vorschlag: Optional[int], sonstiges: set[int]) -> dict:
    status = amazon.status_liste(best.status or "")
    z = amazon.zuordnung(best.summe, status, buchungen, best.anders_bezahlt)
    abbuchungen = [b.id for b in buchungen if b.betrag < 0]
    return {
        "id": best.id,
        "nr": best.nr,
        "datum": best.datum,
        "summe": best.summe,
        "summe_text": best.summe_text,
        "status": status,
        "quelle": best.quelle,
        "artikel": [{"id": a.id, "titel": a.titel, "kurzname": a.kurzname or a.titel}
                    for a in best.artikel],
        "buchungen": [
            {**amazon.buchung_kurz(b),
             "vorschlag": vorschlag if (vorschlag and (b.kategorie_id is None or b.kategorie_id in sonstiges)
                                        and b.kategorie_id != vorschlag) else None,
             # Teillieferung: welche Abbuchung (1..n) und welche Artikel ihr
             # von Hand zugewiesen sind
             "teil": abbuchungen.index(b.id) + 1 if len(abbuchungen) > 1 and b.id in abbuchungen else None,
             "artikel_ids": [a.id for a in best.artikel if b.id in a.buchung_ids]}
            for b in buchungen
        ],
        **z,
    }


@router.get("/bestellungen")
def bestellungen(
    art: Optional[str] = None,
    suche: Optional[str] = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Alle eingelesenen Bestellungen, neueste zuerst, mit Zuordnung.

    art filtert auf zugeordnet (inkl. Teillieferungen) | wartet | ohne.
    Die Zähler je Art gelten immer für alle Bestellungen der Suche.
    """
    q = db.query(AmazonBestellung)
    if suche:
        like = f"%{suche.strip()}%"
        mit_artikel = db.query(AmazonArtikel.bestellung_id).filter(
            or_(AmazonArtikel.titel.ilike(like), AmazonArtikel.kurzname.ilike(like))
        )
        q = q.filter(or_(AmazonBestellung.nr.ilike(like), AmazonBestellung.id.in_(mit_artikel)))
    alle = q.order_by(AmazonBestellung.datum.desc().nulls_last(), AmazonBestellung.id.desc()).all()
    je_nr = amazon.buchungen_je_nr(db, (b.nr for b in alle))
    sonstiges = _sonstiges_ids(db)
    vorschlaege = amazon.kategorie_vorschlaege(db, alle, sonstiges)
    zeilen = [_bestellung_out(b, je_nr.get(b.nr, []), vorschlaege.get(b.id), sonstiges) for b in alle]
    anzahl = {"alle": len(zeilen), "zugeordnet": 0, "wartet": 0, "ohne": 0}
    for z in zeilen:
        anzahl["zugeordnet" if z["art"] in ("zugeordnet", "teil") else z["art"]] += 1
    if art == "zugeordnet":
        zeilen = [z for z in zeilen if z["art"] in ("zugeordnet", "teil")]
    elif art in ("wartet", "ohne"):
        zeilen = [z for z in zeilen if z["art"] == art]
    return {"anzahl": anzahl, "bestellungen": zeilen}


def _bestellung(db: Session, bestellung_id: int) -> AmazonBestellung:
    best = db.get(AmazonBestellung, bestellung_id)
    if not best:
        raise HTTPException(404, "Bestellung nicht gefunden")
    return best


@router.patch("/artikel/{artikel_id}")
def artikel_aendern(artikel_id: int, body: ArtikelAenderung,
                    db: Session = Depends(get_db), _=Depends(get_current_user)):
    artikel = db.get(AmazonArtikel, artikel_id)
    if not artikel:
        raise HTTPException(404, "Artikel nicht gefunden")
    name = " ".join(body.kurzname.split())
    artikel.kurzname = name or amazon.kurzname(artikel.titel)
    db.commit()
    return {"id": artikel.id, "kurzname": artikel.kurzname}


@router.get("/bestellungen/{bestellung_id}/kandidaten")
def kandidaten(bestellung_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Buchungen ohne Bestellnummer, die zur Bestellung passen könnten.

    Für Abbuchungen, deren Bankrohtext keine Nummer trägt (ältere Importe,
    von Hand erfasste Buchungen). Zeitraum: zwei Tage vor bis 45 Tage nach
    der Bestellung; gleicher Betrag zuerst.
    """
    best = _bestellung(db, bestellung_id)
    q = db.query(Buchung).filter(Buchung.bestellnummer.is_(None), Buchung.betrag < 0,
                                 amazon.konten_filter())
    if best.datum:
        tag = date.fromisoformat(best.datum)
        q = q.filter(Buchung.datum >= (tag - timedelta(days=2)).isoformat(),
                     Buchung.datum <= (tag + timedelta(days=45)).isoformat())
    text = func.lower(
        func.coalesce(Buchung.empfaenger, "") + " " + func.coalesce(Buchung.import_empfaenger, "")
        + " " + func.coalesce(Buchung.notiz, "")
    )
    q = q.filter(or_(text.like("%amazon%"), text.like("%amzn%")))
    treffer = q.limit(200).all()
    if best.summe is not None:
        treffer.sort(key=lambda b: (abs(-b.betrag - best.summe) > 0.005, b.datum))
    else:
        treffer.sort(key=lambda b: b.datum)
    return [
        {**amazon.buchung_kurz(b), "empfaenger": b.empfaenger,
         "betrag_passt": best.summe is not None and abs(-b.betrag - best.summe) < 0.005}
        for b in treffer[:30]
    ]


@router.post("/bestellungen/{bestellung_id}/zuordnen")
def zuordnen(bestellung_id: int, body: Zuordnen,
             db: Session = Depends(get_db), _=Depends(get_current_user)):
    best = _bestellung(db, bestellung_id)
    buchung = db.get(Buchung, body.buchung_id)
    if not buchung:
        raise HTTPException(404, "Buchung nicht gefunden")
    if not amazon.konto_zaehlt(db, buchung.konto_id):
        raise HTTPException(409, "Amazon-Bestellungen gehören nur zu Buchungen auf Girokonten.")
    if buchung.bestellnummer and buchung.bestellnummer != best.nr:
        raise HTTPException(
            409, f"Die Buchung gehört schon zur Bestellung {buchung.bestellnummer}."
        )
    buchung.bestellnummer = best.nr
    db.commit()
    return {"ok": True}


@router.post("/buchungen/{buchung_id}/loesen")
def loesen(buchung_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Nimmt einer Buchung die Bestellnummer (z.B. nach falscher Zuordnung)."""
    buchung = db.get(Buchung, buchung_id)
    if not buchung:
        raise HTTPException(404, "Buchung nicht gefunden")
    buchung.bestellnummer = None
    db.query(AmazonArtikelBuchung).filter(AmazonArtikelBuchung.buchung_id == buchung_id).delete()
    db.commit()
    return {"ok": True}


class BestellungAenderung(BaseModel):
    anders_bezahlt: bool


@router.patch("/bestellungen/{bestellung_id}")
def bestellung_aendern(bestellung_id: int, body: BestellungAenderung,
                       db: Session = Depends(get_db), _=Depends(get_current_user)):
    """„Anders bezahlt“ setzen oder zurücknehmen (Konto außerhalb der App,
    Gutschein). Kommt doch eine Abbuchung, gilt die Bestellung als zugeordnet."""
    best = _bestellung(db, bestellung_id)
    best.anders_bezahlt = body.anders_bezahlt
    db.commit()
    return {"id": best.id, "anders_bezahlt": best.anders_bezahlt}


class ArtikelZuweisung(BaseModel):
    artikel_ids: list[int]


@router.put("/buchungen/{buchung_id}/artikel")
def artikel_zuweisen(buchung_id: int, body: ArtikelZuweisung,
                     db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Legt fest, welche Artikel der Bestellung in dieser Abbuchung stecken.

    Für Teillieferungen: ohne Zuweisung zeigt jede Abbuchung alle Artikel.
    Eine leere Liste nimmt die Zuweisung dieser Buchung zurück.
    """
    buchung = db.get(Buchung, buchung_id)
    if not buchung:
        raise HTTPException(404, "Buchung nicht gefunden")
    best = buchung.amazon_bestellung if buchung.bestellnummer else None
    if not best:
        raise HTTPException(409, "Die Buchung gehört zu keiner eingelesenen Bestellung.")
    erlaubt = {a.id for a in best.artikel}
    fremd = set(body.artikel_ids) - erlaubt
    if fremd:
        raise HTTPException(400, "Artikel gehören nicht zu dieser Bestellung.")
    db.query(AmazonArtikelBuchung).filter(AmazonArtikelBuchung.buchung_id == buchung_id).delete()
    for aid in sorted(set(body.artikel_ids)):
        db.add(AmazonArtikelBuchung(artikel_id=aid, buchung_id=buchung_id))
    db.commit()
    return {"ok": True}


@router.delete("/bestellungen/{bestellung_id}", status_code=204)
def loeschen(bestellung_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Entfernt die Bestellung samt Artikeln. Die Buchungen behalten ihre
    Bestellnummer; liest man die Bestellung erneut ein, hängt sie wieder dran."""
    db.delete(_bestellung(db, bestellung_id))
    db.commit()
