"""
Haushaltsbuch-Einträge (Phase 8).

Jeder Eintrag ist immer durch genau eine Buchung gedeckt (buchung_id NOT NULL):
  - bezahlart='bar'              -> Platzhalter-Buchung ohne Konto (zählt als Ausgabe)
  - bezahlart='karte'|'konto'    -> Buchung mit Konto, abgleich_status='offen'
                                     bis sie ggf. mit einer importierten
                                     Bank-Buchung verknüpft wird (Phase 8.5)
"""

from __future__ import annotations

import difflib
import re
import shutil
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.auth import get_current_user
from app.config import settings
from app.database import get_db
from app.models import (
    Beleg, Buchung, Geschaeft, HaushaltsbuchArtikelKorrektur, HaushaltsbuchEintrag,
    HaushaltsbuchPosition, Kategorie,
)
from app.schemas import (
    AbgleichAuswahl, AbgleichZeile, HaushaltsbuchListeOut, HaushaltsbuchListeZeile,
    HaushaltsbuchEintragCreate, HaushaltsbuchEintragOut, HaushaltsbuchEintragUpdate,
    HaushaltsbuchOcrVorschau, HaushaltsbuchPositionCreate,
)
from app.services import hhb_deckung
from app.services.hhb_match import abgleich_liste, finde_kandidaten
from app.services.ocr.preprocess import verbessere_und_lies
from app.services import zuschnitt as zuschnitt_service
from app.services.ocr.parser import parse_kassenzettel
from app.services.ocr.dispatcher import waehle_muster, baue_profil, kategorie_map

router = APIRouter(prefix="/haushaltsbuch", tags=["haushaltsbuch"])

# Mittlere Tesseract-Worterkennungssicherheit (0-100) als Schwellwerte fuer die
# Qualitaetseinschaetzung der OCR-Vorschau.
KONFIDENZ_FEHLGESCHLAGEN = 40
KONFIDENZ_UNSICHER = 65


def _load_eintrag(db: Session, eintrag_id: int) -> HaushaltsbuchEintrag:
    e = (
        db.query(HaushaltsbuchEintrag)
        .options(selectinload(HaushaltsbuchEintrag.positionen), selectinload(HaushaltsbuchEintrag.geschaeft))
        .filter(HaushaltsbuchEintrag.id == eintrag_id)
        .first()
    )
    if not e:
        raise HTTPException(404, "Nicht gefunden")
    return e


def _get_or_create_geschaeft(db: Session, geschaeft_id: Optional[int], geschaeft_name: Optional[str]) -> Optional[Geschaeft]:
    if geschaeft_id is not None:
        g = db.get(Geschaeft, geschaeft_id)
        if not g:
            raise HTTPException(404, "Geschäft nicht gefunden")
        return g
    name = (geschaeft_name or "").strip()
    if not name:
        return None
    g = db.query(Geschaeft).filter(Geschaeft.name == name).first()
    if g:
        return g
    g = Geschaeft(name=name)
    db.add(g)
    db.flush()
    return g


def _apply_positionen(eintrag: HaushaltsbuchEintrag, positionen_data: list) -> None:
    eintrag.positionen = [
        HaushaltsbuchPosition(
            bezeichnung=p.bezeichnung,
            menge=p.menge,
            einzelpreis=p.einzelpreis,
            gesamtpreis=p.gesamtpreis,
            kategorie_id=p.kategorie_id,
        )
        for p in positionen_data
    ]


# ── Artikel-Auswahl & OCR-Korrektur (Phase: Bereichsmarkierung/Artikel-Auswahl) ──
# Vorschläge/Korrekturen sind bewusst je Geschäft getrennt (Druckerschrift/
# Sortiment ist geschäftsspezifisch, siehe Skill „ocr").

_FUZZY_CUTOFF = 0.72  # eher konservativ, um Fehl-Vorschläge bei ähnlichen Artikeln zu vermeiden


def _normalisiere_artikel(text: Optional[str]) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def _bekannte_artikel(db: Session, geschaeft_id: Optional[int]) -> list[str]:
    """Bereits erfasste Artikel-Bezeichnungen desselben Geschäfts (für Kombobox/Fuzzy-Fallback)."""
    if not geschaeft_id:
        return []
    rows = (
        db.query(HaushaltsbuchPosition.bezeichnung)
        .join(HaushaltsbuchEintrag, HaushaltsbuchPosition.eintrag_id == HaushaltsbuchEintrag.id)
        .filter(HaushaltsbuchEintrag.geschaeft_id == geschaeft_id)
        .distinct()
        .all()
    )
    return sorted({r[0] for r in rows if r[0] and r[0].strip()}, key=str.lower)


def _schlage_bezeichnung_vor(db: Session, geschaeft_id: Optional[int], roh: str) -> str:
    """Vorschlag für eine OCR-Bezeichnung: erst exakter Treffer in der gelernten
    Korrektur-Historie, sonst Fuzzy-Fallback gegen bekannte Artikel desselben
    Geschäfts (per difflib, keine neue Abhängigkeit). Ohne Treffer: Rohtext unverändert."""
    if not geschaeft_id or not roh.strip():
        return roh
    norm = _normalisiere_artikel(roh)
    treffer = (
        db.query(HaushaltsbuchArtikelKorrektur)
        .filter(
            HaushaltsbuchArtikelKorrektur.geschaeft_id == geschaeft_id,
            HaushaltsbuchArtikelKorrektur.ocr_text == norm,
        )
        .first()
    )
    if treffer:
        return treffer.bezeichnung

    bekannt_norm = {_normalisiere_artikel(b): b for b in _bekannte_artikel(db, geschaeft_id)}
    kandidaten = difflib.get_close_matches(norm, bekannt_norm.keys(), n=1, cutoff=_FUZZY_CUTOFF)
    if kandidaten and kandidaten[0] != norm:
        return bekannt_norm[kandidaten[0]]
    return roh


def _lerne_korrekturen(db: Session, geschaeft_id: Optional[int], positionen: list[HaushaltsbuchPositionCreate]) -> None:
    """Merkt sich für jede aus OCR stammende, vor dem Speichern geänderte
    Bezeichnung eine Korrektur (Rohtext -> endgültige Bezeichnung) für dieses
    Geschäft, damit derselbe Lesefehler beim nächsten Mal automatisch
    vorgeschlagen wird."""
    if not geschaeft_id:
        return
    for p in positionen:
        roh = p.ocr_bezeichnung
        final = (p.bezeichnung or "").strip()
        if not roh or not final or _normalisiere_artikel(final) == _normalisiere_artikel(roh):
            continue
        norm = _normalisiere_artikel(roh)
        vorhanden = (
            db.query(HaushaltsbuchArtikelKorrektur)
            .filter(
                HaushaltsbuchArtikelKorrektur.geschaeft_id == geschaeft_id,
                HaushaltsbuchArtikelKorrektur.ocr_text == norm,
            )
            .first()
        )
        if vorhanden:
            vorhanden.bezeichnung = final
            vorhanden.aktualisiert_am = datetime.utcnow()
        else:
            db.add(HaushaltsbuchArtikelKorrektur(
                geschaeft_id=geschaeft_id, ocr_text=norm, bezeichnung=final,
                aktualisiert_am=datetime.utcnow(),
            ))


@router.get("", response_model=list[HaushaltsbuchEintragOut])
def list_eintraege(
    geschaeft_id: Optional[int] = None,
    abgleich_status: Optional[str] = None,
    datum_von: Optional[str] = None,
    datum_bis: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    q = db.query(HaushaltsbuchEintrag).options(
        selectinload(HaushaltsbuchEintrag.positionen), selectinload(HaushaltsbuchEintrag.geschaeft)
    )
    if geschaeft_id is not None:
        q = q.filter(HaushaltsbuchEintrag.geschaeft_id == geschaeft_id)
    if abgleich_status:
        q = q.filter(HaushaltsbuchEintrag.abgleich_status == abgleich_status)
    if datum_von:
        q = q.filter(HaushaltsbuchEintrag.datum >= datum_von)
    if datum_bis:
        q = q.filter(HaushaltsbuchEintrag.datum <= datum_bis)
    return q.order_by(HaushaltsbuchEintrag.datum.desc(), HaushaltsbuchEintrag.id.desc()).limit(limit).all()


def _kategorie_teilbaum(db: Session, kategorie_id: int) -> list[int]:
    kinder: dict[int, list[int]] = {}
    for kid, eltern in db.query(Kategorie.id, Kategorie.uebergeordnet_id).all():
        if eltern is not None:
            kinder.setdefault(eltern, []).append(kid)
    ids, offen = [kategorie_id], [kategorie_id]
    while offen:
        ebene = kinder.get(offen.pop(), [])
        ids.extend(ebene)
        offen.extend(ebene)
    return ids


@router.get("/liste", response_model=HaushaltsbuchListeOut)
def liste(
    suche: Optional[str] = None,
    geschaeft_id: Optional[int] = None,
    kategorie_id: Optional[int] = None,
    bezahlart: Optional[str] = None,
    abgleich_status: Optional[str] = None,
    datum_von: Optional[str] = None,
    datum_bis: Optional[str] = None,
    nur_mit_foto: bool = False,
    seite: int = Query(1, ge=1),
    pro_seite: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Eintragsliste mit Suche (auch in Artikelnamen), Filtern und Seiten.

    Kategorie trifft, wenn ein Artikel in ihr (oder darunter) liegt oder der
    nicht aufgeteilte Rest, der auf die Standard-Kategorie des Geschäfts fällt.
    """
    E, P = HaushaltsbuchEintrag, HaushaltsbuchPosition
    bed = []
    if geschaeft_id is not None:
        bed.append(E.geschaeft_id == geschaeft_id)
    if bezahlart:
        bed.append(E.bezahlart == bezahlart)
    if abgleich_status:
        bed.append(E.abgleich_status == abgleich_status)
    if datum_von:
        bed.append(E.datum >= datum_von)
    if datum_bis:
        bed.append(E.datum <= datum_bis)
    if nur_mit_foto:
        bed.append(select(Beleg.id).where(Beleg.eintrag_id == E.id).exists())
    like = f"%{suche.strip()}%" if suche and suche.strip() else None
    if like:
        bed.append(or_(
            E.geschaeft.has(Geschaeft.name.ilike(like)),
            E.notiz.ilike(like),
            select(P.id).where(P.eintrag_id == E.id, P.bezeichnung.ilike(like)).exists(),
        ))
    if kategorie_id is not None:
        ids = _kategorie_teilbaum(db, kategorie_id)
        aufgeteilt = (
            select(func.coalesce(func.sum(P.gesamtpreis), 0)).where(P.eintrag_id == E.id).scalar_subquery()
        )
        bed.append(or_(
            select(P.id).where(P.eintrag_id == E.id, P.kategorie_id.in_(ids)).exists(),
            E.geschaeft.has(Geschaeft.standard_kategorie_id.in_(ids)) & (E.betrag_gesamt - aufgeteilt > 0.005),
        ))

    gesamt = db.query(func.count(E.id)).filter(*bed).scalar() or 0
    summe = round(db.query(func.sum(E.betrag_gesamt)).filter(*bed).scalar() or 0.0, 2)
    eintraege = (
        db.query(E).filter(*bed)
        .options(selectinload(E.positionen), selectinload(E.geschaeft), selectinload(E.belege))
        .order_by(E.datum.desc(), E.id.desc())
        .offset((seite - 1) * pro_seite).limit(pro_seite).all()
    )
    nadel = suche.strip().lower() if like else None
    items = [
        HaushaltsbuchListeZeile(
            id=e.id, datum=e.datum, geschaeft_id=e.geschaeft_id,
            geschaeft=e.geschaeft.name if e.geschaeft else None,
            betrag_gesamt=e.betrag_gesamt, bezahlart=e.bezahlart, abgleich_status=e.abgleich_status,
            herkunft=e.herkunft, positionen=len(e.positionen), fotos=len(e.belege), notiz=e.notiz,
            treffer=next((p.bezeichnung for p in e.positionen if nadel and nadel in p.bezeichnung.lower()), None),
        )
        for e in eintraege
    ]
    return HaushaltsbuchListeOut(gesamt=gesamt, summe=summe, seite=seite, pro_seite=pro_seite, items=items)


@router.get("/abgleich-kandidaten", response_model=list[HaushaltsbuchEintragOut])
def abgleich_kandidaten(
    datum: str,
    betrag: float,
    empfaenger_text: Optional[str] = None,
    empfaenger_id: Optional[int] = None,
    verwendungszweck: Optional[str] = None,
    tage_toleranz: int = 3,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Findet offene Haushaltsbuch-Einträge, die zu einer Bank-Buchung passen
    könnten (Phase 8.5: Import-Commit oder manuelle Buchung)."""
    return finde_kandidaten(
        db, datum=datum, betrag=betrag, empfaenger_text=empfaenger_text, empfaenger_id=empfaenger_id,
        verwendungszweck=verwendungszweck, tage_toleranz=tage_toleranz,
    )


@router.get("/abgleich", response_model=list[AbgleichZeile])
def abgleich(db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Alle offenen Einträge mit dem besten Bank-Kandidaten und der Passung.

    Solange ein offener Eintrag neben seiner Bank-Buchung steht, zählt der
    Einkauf doppelt. Diese Liste ist der Ort, an dem das abgeräumt wird.
    """
    aus = []
    for z in abgleich_liste(db):
        e, k = z["eintrag"], z["bester"]
        aus.append(AbgleichZeile(
            eintrag_id=e.id, datum=e.datum, betrag=e.betrag_gesamt, bezahlart=e.bezahlart,
            geschaeft=e.geschaeft.name if e.geschaeft else None,
            positionen=len(e.positionen), fotos=len(e.belege), notiz=e.notiz,
            passung=z["passung"], anzahl=z["anzahl"],
            buchung_id=k["buchung"].id if k else None,
            buchung_datum=k["buchung"].datum if k else None,
            buchung_betrag=k["buchung"].betrag if k else None,
            buchung_empfaenger=(k["buchung"].import_empfaenger or k["buchung"].empfaenger) if k else None,
            buchung_konto_id=k["buchung"].konto_id if k else None,
            abstand_tage=k["abstand"] if k else None,
        ))
    return aus


@router.post("/abgleich")
def abgleich_ausfuehren(body: AbgleichAuswahl, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Gleicht die angehakten Paare ab. Ein Paar, das inzwischen nicht mehr
    passt (Eintrag nicht offen, Buchung schon vergeben), wird übersprungen und
    gemeldet – die anderen werden trotzdem übernommen."""
    erledigt, fehler = 0, []
    for paar in body.paare:
        eintrag = db.get(HaushaltsbuchEintrag, paar.eintrag_id)
        bank = db.get(Buchung, paar.buchung_id)
        if not eintrag or not bank:
            fehler.append(f"Eintrag {paar.eintrag_id}: nicht gefunden")
            continue
        try:
            hhb_deckung.ersetze_platzhalter(db, eintrag, bank)
            erledigt += 1
        except hhb_deckung.DeckungsFehler as f:
            fehler.append(f"Eintrag {paar.eintrag_id}: {f}")
    db.commit()
    return {"abgeglichen": erledigt, "fehler": fehler}


@router.get("/artikel-vorschlaege", response_model=list[str])
def artikel_vorschlaege(geschaeft_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Bereits erfasste Artikel-Bezeichnungen dieses Geschäfts, für die Kombobox
    beim manuellen Erfassen von Artikeln."""
    return _bekannte_artikel(db, geschaeft_id)


@router.get("/{eintrag_id}", response_model=HaushaltsbuchEintragOut)
def get_eintrag(eintrag_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    return _load_eintrag(db, eintrag_id)


@router.post("", response_model=HaushaltsbuchEintragOut, status_code=201)
def create_eintrag(body: HaushaltsbuchEintragCreate, db: Session = Depends(get_db), user=Depends(get_current_user)):
    geschaeft = _get_or_create_geschaeft(db, body.geschaeft_id, body.geschaeft_name)
    konto_id = body.konto_id if body.bezahlart != "bar" else None
    abgleich_status = "bar_ohne_konto" if body.bezahlart == "bar" else "offen"

    buchung = Buchung(
        konto_id=konto_id,
        datum=body.datum,
        betrag=-abs(body.betrag_gesamt),
        empfaenger=geschaeft.name if geschaeft else None,
        # Der Empfänger-FK des Geschäfts wird mitgeführt, damit Haushaltsbuch-Einkäufe
        # in Empfänger-Auswertungen auftauchen (der String bleibt Anzeigewert).
        empfaenger_id=geschaeft.empfaenger_id if geschaeft else None,
        kategorie_id=geschaeft.standard_kategorie_id if geschaeft else None,
        notiz=body.notiz,
        status="gebucht",
        quelle="haushaltsbuch",
        erstellt_von=user.id,
    )
    db.add(buchung)
    db.flush()

    eintrag = HaushaltsbuchEintrag(
        datum=body.datum,
        geschaeft_id=geschaeft.id if geschaeft else None,
        betrag_gesamt=abs(body.betrag_gesamt),
        bezahlart=body.bezahlart,
        konto_id=konto_id,
        buchung_id=buchung.id,
        abgleich_status=abgleich_status,
        notiz=body.notiz,
        erstellt_von=user.id,
    )
    db.add(eintrag)
    db.flush()
    _apply_positionen(eintrag, body.positionen)
    _lerne_korrekturen(db, geschaeft.id if geschaeft else None, body.positionen)
    db.commit()
    return _load_eintrag(db, eintrag.id)


@router.patch("/{eintrag_id}", response_model=HaushaltsbuchEintragOut)
def update_eintrag(eintrag_id: int, body: HaushaltsbuchEintragUpdate, db: Session = Depends(get_db), _=Depends(get_current_user)):
    eintrag = _load_eintrag(db, eintrag_id)
    buchung = db.get(Buchung, eintrag.buchung_id)
    data = body.model_dump(exclude_none=True, exclude={"positionen", "geschaeft_id", "geschaeft_name"})

    if body.geschaeft_id is not None or body.geschaeft_name is not None:
        geschaeft = _get_or_create_geschaeft(db, body.geschaeft_id, body.geschaeft_name)
        eintrag.geschaeft_id = geschaeft.id if geschaeft else None
        if buchung:
            buchung.empfaenger = geschaeft.name if geschaeft else None
            buchung.empfaenger_id = geschaeft.empfaenger_id if geschaeft else None

    if "datum" in data:
        eintrag.datum = data["datum"]
        if buchung:
            buchung.datum = data["datum"]
    if "betrag_gesamt" in data:
        eintrag.betrag_gesamt = abs(data["betrag_gesamt"])
        if buchung:
            buchung.betrag = -abs(data["betrag_gesamt"])
    if "bezahlart" in data:
        eintrag.bezahlart = data["bezahlart"]
    if "konto_id" in data:
        eintrag.konto_id = data["konto_id"]
        if buchung and eintrag.bezahlart != "bar":
            buchung.konto_id = data["konto_id"]
    if "notiz" in data:
        eintrag.notiz = data["notiz"]
        if buchung:
            buchung.notiz = data["notiz"]

    if body.positionen is not None:
        _apply_positionen(eintrag, body.positionen)
        _lerne_korrekturen(db, eintrag.geschaeft_id, body.positionen)

    db.commit()
    return _load_eintrag(db, eintrag_id)


@router.delete("/{eintrag_id}", status_code=204)
def delete_eintrag(eintrag_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    eintrag = db.get(HaushaltsbuchEintrag, eintrag_id)
    if not eintrag:
        raise HTTPException(404, "Nicht gefunden")
    buchung = db.get(Buchung, eintrag.buchung_id)
    db.delete(eintrag)
    # Nur die eigene Platzhalter-Buchung mitlöschen, keine verknüpfte Bank-Buchung
    if buchung and buchung.quelle == "haushaltsbuch":
        db.delete(buchung)
    db.commit()
    beleg_ordner = settings.belege_dir / f"eintrag-{eintrag_id}"
    if beleg_ordner.is_dir():
        shutil.rmtree(beleg_ordner)


@router.post("/{eintrag_id}/ocr", response_model=HaushaltsbuchOcrVorschau)
def ocr_vorschau(eintrag_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Texterkennung auf dem zuletzt hochgeladenen Beleg-Foto; liefert nur eine
    Vorschau der erkannten Artikel-Kandidaten (keine Speicherung)."""
    eintrag = db.get(HaushaltsbuchEintrag, eintrag_id)
    if not eintrag:
        raise HTTPException(404, "Nicht gefunden")

    beleg = (
        db.query(Beleg)
        .filter(Beleg.eintrag_id == eintrag_id)
        .order_by(Beleg.hochgeladen_am.desc())
        .first()
    )
    if not beleg:
        raise HTTPException(404, "Kein Beleg-Foto für diesen Eintrag vorhanden")

    bildpfad = settings.belege_dir / beleg.dateipfad
    if not bildpfad.exists():
        raise HTTPException(404, "Beleg-Datei nicht gefunden")
    if bildpfad.suffix.lower() == ".pdf":
        raise HTTPException(400, "Texterkennung ist nur für Foto-Belege (JPEG/PNG/WebP) verfügbar, nicht für PDF")

    vorschau_pfad = settings.belege_dir / f"eintrag-{eintrag_id}" / "vorschau.jpg"
    z = beleg.zuschnitt
    ocr = verbessere_und_lies(
        bildpfad, speicher_pfad=vorschau_pfad,
        ecken_rel=z["ecken"] if z else None, drehung=z["drehung"] if z else 0,
    )
    rohtext, konfidenz = ocr.rohtext, ocr.konfidenz

    # Stand der bestätigte Zuschnitt auf dem Kopf, dreht die Texterkennung ihn
    # nach – aber nur, wenn der Benutzer nicht selbst gedreht hat (seine
    # Entscheidung geht vor) und die Erkennung eindeutig ist: ein aufrechter Bon
    # liefert um 180° gedreht so gut wie keine Preiszeilen.
    zuschnitt_nachgedreht = False
    if z and ocr.gewendet and not z.get("von_hand_gedreht") and ocr.preiszeilen >= 3:
        beleg.zuschnitt = {**z, "drehung": (z["drehung"] + 180) % 360}
        zuschnitt_service.erzeuge(beleg.dateipfad, beleg.zuschnitt)
        zuschnitt_nachgedreht = True

    # Geschäft datengetrieben erkennen (Phase 10) und Parser entsprechend tunen.
    muster = waehle_muster(db, rohtext)
    roh_positionen = parse_kassenzettel(rohtext, baue_profil(muster))
    schluessel_kat = kategorie_map(muster)

    kat_lebensmittel = db.query(Kategorie).filter(Kategorie.name == "Lebensmittel").first()
    kat_haushalt = db.query(Kategorie).filter(Kategorie.name == "Haushaltswaren").first()
    kat_id_7 = kat_lebensmittel.id if kat_lebensmittel else None
    kat_id_19 = kat_haushalt.id if kat_haushalt else None

    positionen = []
    for p in roh_positionen:
        satz = p.pop("mwst_satz", None)
        schluessel = p.pop("mwst_schluessel", None)
        # 1. geschäftsspezifische Schlüssel→Kategorie-Zuordnung, sonst 2. satzbasiert
        if schluessel and schluessel in schluessel_kat:
            p["kategorie_id"] = schluessel_kat[schluessel]
        elif satz == 7.0:
            p["kategorie_id"] = kat_id_7
        elif satz is not None:
            p["kategorie_id"] = kat_id_19
        # Artikel-Auswahl/OCR-Korrektur: Rohtext merken, Bezeichnung ggf. anhand
        # gelernter Korrekturen/bekannter Artikel dieses Geschäfts vorschlagen.
        roh_bezeichnung = p["bezeichnung"]
        p["ocr_bezeichnung"] = roh_bezeichnung
        p["bezeichnung"] = _schlage_bezeichnung_vor(db, eintrag.geschaeft_id, roh_bezeichnung)
        positionen.append(p)

    hinweis = None
    foto_wiederholen = False
    if konfidenz is not None and konfidenz < KONFIDENZ_FEHLGESCHLAGEN:
        hinweis = (
            f"Texterkennung nicht möglich: Foto ist zu unscharf oder zu dunkel "
            f"(Erkennungssicherheit {konfidenz:.0f}%). Bitte Foto erneut aufnehmen?"
        )
        foto_wiederholen = True
    elif not positionen:
        hinweis = "Keine Artikel erkannt – Foto ggf. unscharf oder Kassenzettel nicht vollständig im Bild. Foto erneut aufnehmen?"
        foto_wiederholen = True
    elif konfidenz is not None and konfidenz < KONFIDENZ_UNSICHER:
        hinweis = (
            f"Texterkennung nur bedingt möglich (Erkennungssicherheit {konfidenz:.0f}%) – "
            f"erkannte Artikel bitte sorgfältig prüfen. Foto erneut aufnehmen?"
        )
        foto_wiederholen = True

    eintrag.ocr_rohtext = rohtext
    eintrag.ocr_konfidenz = konfidenz
    eintrag.ocr_hinweis = hinweis
    eintrag.ocr_status = "geparst" if positionen else "roh"
    db.commit()

    return HaushaltsbuchOcrVorschau(
        rohtext=rohtext,
        positionen=positionen,
        konfidenz=konfidenz,
        hinweis=hinweis,
        foto_wiederholen_empfohlen=foto_wiederholen,
        ocr_variante=ocr.variante,
        ocr_segmentiert=ocr.segmentiert,
        ocr_preiszeilen=ocr.preiszeilen,
        hat_vorschau=vorschau_pfad.exists(),
        bekannte_artikel=_bekannte_artikel(db, eintrag.geschaeft_id),
        zuschnitt_nachgedreht=zuschnitt_nachgedreht,
        betrag_gesamt=eintrag.betrag_gesamt,
    )


@router.get("/{eintrag_id}/beleg-vorschau")
def beleg_vorschau(eintrag_id: int, _=Depends(get_current_user)):
    """Liefert das von der OCR-Pipeline entzerrte/verbesserte Belegfoto (falls vorhanden)."""
    pfad = settings.belege_dir / f"eintrag-{eintrag_id}" / "vorschau.jpg"
    if not pfad.exists():
        raise HTTPException(404, "Kein Vorschaubild – bitte erst Texterkennung starten")
    return FileResponse(str(pfad), media_type="image/jpeg")


@router.post("/{eintrag_id}/verknuepfen", response_model=HaushaltsbuchEintragOut)
def verknuepfen(eintrag_id: int, buchung_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Ersetzt die Platzhalter-Buchung eines offenen Eintrags durch eine echte
    Bank-/manuelle Buchung (Phase 8.5). Die alte Platzhalter-Buchung wird
    gelöscht, damit sie nicht doppelt in der Statistik auftaucht."""
    eintrag = db.get(HaushaltsbuchEintrag, eintrag_id)
    if not eintrag:
        raise HTTPException(404, "Eintrag nicht gefunden")
    neue_buchung = db.get(Buchung, buchung_id)
    if not neue_buchung:
        raise HTTPException(404, "Buchung nicht gefunden")
    try:
        hhb_deckung.ersetze_platzhalter(db, eintrag, neue_buchung)
    except hhb_deckung.DeckungsFehler as fehler:
        raise HTTPException(400, str(fehler))
    db.commit()
    return _load_eintrag(db, eintrag_id)
