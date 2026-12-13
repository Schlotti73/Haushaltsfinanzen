"""Amazon-Bestellungen: einlesen, mit Buchungen abgleichen, Artikel anzeigen.

Der Anker ist die Bestellnummer. Amazon schreibt sie in jede Abbuchung
(„Amazon Payments Europe S.C.A. 302-1234567-1234567 Amzn Mktp De …“ im
Empfänger oder „302-7654321-7654321Amazon.de…“ im Verwendungszweck), und die
Bestellübersicht zeigt sie im Kopf jeder Bestellung. Über sie ist die
Zuordnung eindeutig - ein Abgleich über Betrag und Datum wäre bei
Teillieferungen (eine Bestellung, mehrere Abbuchungen) und Gutschriften
nicht zu leisten.

Die Notiz der Buchung bleibt dabei unberührt: sie ist der vereinheitlichte
Händlername und speist die Auswahlliste am Notizfeld. Lange Artikeltitel
hätten dort nichts verloren.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Iterable, Optional

from sqlalchemy import select as db_select
from sqlalchemy.orm import Session

from app.models import AmazonArtikel, AmazonBestellung, Buchung, Konto

# 3 Ziffern (oder D01 bei digitalen Bestellungen), 7, 7. Die Lookarounds statt
# \b, weil im Verwendungszweck oft Buchstaben direkt anschließen
# („…-9517939Amazon.de“) und \b zwischen Ziffer und Buchstabe nicht greift.
BESTELLNR_RE = re.compile(r"(?<![\dA-Za-z])(\d{3}|D01)-(\d{7})-(\d{7})(?!\d)")

MONATE = {
    "januar": 1, "februar": 2, "märz": 3, "maerz": 3, "april": 4, "mai": 5,
    "juni": 6, "juli": 7, "august": 8, "september": 9, "oktober": 10,
    "november": 11, "dezember": 12,
}
DATUM_RE = re.compile(r"(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]+)\s+(\d{4})")
BETRAG_RE = re.compile(r"(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})\s*€")

# Trennstellen, an denen ein Amazon-Titel vom Produktnamen in die
# Werbebeschreibung übergeht. Gekürzt wird an der ersten davon.
_KURZ_TRENNER = re.compile(r",\s|\s\|\s|\s\[|\s\(|\s[-–]\s")
KURZNAME_MAX = 70

STATUS_STORNIERT = "storniert"


def bestellnummer_aus(*texte: Optional[str]) -> Optional[str]:
    """Die erste Amazon-Bestellnummer in den Texten, normalisiert."""
    for text in texte:
        if not text:
            continue
        m = BESTELLNR_RE.search(text)
        if m:
            return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    return None


# Nur Buchungen auf diesen Kontotypen gehören zu Amazon-Bestellungen: dort
# laufen die Abbuchungen. Spar-, Darlehens- und Depotkonten bleiben draußen.
KONTO_TYPEN = ("giro",)


def konto_zaehlt(db: Session, konto_id: Optional[int]) -> bool:
    konto = db.get(Konto, konto_id) if konto_id else None
    return bool(konto and konto.typ in KONTO_TYPEN)


def konten_filter():
    """SQL-Bedingung: die Buchung liegt auf einem Konto aus KONTO_TYPEN."""
    return Buchung.konto_id.in_(
        db_select(Konto.id).where(Konto.typ.in_(KONTO_TYPEN))
    )


def setze_bestellnummer(buchung: Buchung) -> bool:
    """Trägt die Bestellnummer aus dem Bankrohtext ein, falls noch keine da ist.

    Eine schon gesetzte Nummer bleibt: sie kann von Hand zugeordnet sein.
    """
    if buchung.bestellnummer:
        return False
    nr = bestellnummer_aus(
        buchung.import_empfaenger, buchung.import_verwendungszweck, buchung.verwendungszweck
    )
    if not nr:
        return False
    buchung.bestellnummer = nr
    return True


def normalisiere_nr(text: Optional[str]) -> Optional[str]:
    """Bestellnummer aus Eingabetext; verträgt OCR-Verwechslungen O↔0 in D01."""
    if not text:
        return None
    t = text.strip().upper().replace(" ", "")
    t = re.sub(r"^D[O0]1", "D01", t)
    m = re.fullmatch(r"(\d{3}|D01)-?(\d{7})-?(\d{7})", t)
    if not m:
        return bestellnummer_aus(text)
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"


def datum_iso(text: Optional[str]) -> Optional[str]:
    """„9. Dezember 2026“ → „2026-12-09“."""
    if not text:
        return None
    m = DATUM_RE.search(text)
    if not m:
        return None
    monat = MONATE.get(m.group(2).lower())
    if not monat:
        return None
    try:
        return datetime(int(m.group(3)), monat, int(m.group(1))).date().isoformat()
    except ValueError:
        return None


def summe_aus(text: Optional[str]) -> tuple[Optional[float], Optional[str]]:
    """Betrag in Euro und, wenn es keiner ist, der Text (z.B. Audible-Guthaben)."""
    if not text:
        return None, None
    t = text.strip()
    m = BETRAG_RE.search(t if "€" in t else t + " €")
    if m and re.search(r"\d,\d{2}", t):
        return float(m.group(1).replace(".", "") + "." + m.group(2)), None
    return None, t[:80] or None


def kurzname(titel: str) -> str:
    """Produktname ohne Werbezusätze: bis zum ersten Trenner, höchstens 70 Zeichen."""
    t = re.sub(r"\s+", " ", titel or "").strip().rstrip(".…").strip()
    m = _KURZ_TRENNER.search(t)
    # Nicht so früh kürzen, dass nur die Marke übrig bleibt
    if m and m.start() >= 12:
        t = t[: m.start()]
    if len(t) > KURZNAME_MAX:
        t = t[:KURZNAME_MAX].rsplit(" ", 1)[0] + "…"
    return t


def eingabe_bereinigen(roh: dict) -> Optional[dict]:
    """Eine Bestellung aus Lesezeichen oder Screenshot in einheitliche Form bringen.

    Erwartet nr, datum (Text oder ISO), summe (Text oder Zahl), status (Liste
    oder Text) und artikel (Liste von Titeln). Ohne gültige Nummer: None.
    """
    nr = normalisiere_nr(str(roh.get("nr") or ""))
    if not nr:
        return None
    datum = roh.get("datum")
    if datum and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(datum)):
        datum = datum_iso(str(datum))
    summe = roh.get("summe")
    summe_text = roh.get("summe_text")
    if isinstance(summe, str):
        summe, summe_text = summe_aus(summe)
    elif isinstance(summe, (int, float)):
        summe = round(float(summe), 2)
    else:
        summe = None
    status = status_liste(roh.get("status"))
    artikel = []
    for a in roh.get("artikel") or []:
        titel = re.sub(r"\s+", " ", str(a)).strip()
        if len(titel) >= 3 and titel not in artikel:
            artikel.append(titel)
    return {
        "nr": nr,
        "datum": datum or None,
        "summe": summe,
        "summe_text": summe_text,
        "status": status,
        "artikel": artikel,
    }


# Link- und Knopftexte der Bestellkarte, die wie ein Status aussehen
_KEIN_STATUS = re.compile(r"^(lieferung verfolgen|bestelldetails anzeigen|rechnung)$", re.I)


def status_liste(status) -> list[str]:
    """Lieferstatus als Liste, ohne Link-Texte wie „Lieferung verfolgen“."""
    if isinstance(status, str):
        status = status.split(" · ")
    aus = []
    for s in status or []:
        s = re.sub(r"\s+", " ", str(s)).strip()
        if s and not _KEIN_STATUS.match(s) and s not in aus:
            aus.append(s)
    return aus


def ist_storniert(status: Iterable[str]) -> bool:
    return any(s.lower().startswith(STATUS_STORNIERT) for s in status)


def buchungen_je_nr(db: Session, nummern: Iterable[str]) -> dict[str, list[Buchung]]:
    nummern = [n for n in set(nummern) if n]
    if not nummern:
        return {}
    ergebnis: dict[str, list[Buchung]] = {}
    for b in (
        db.query(Buchung)
        .filter(Buchung.bestellnummer.in_(nummern), konten_filter())
        .order_by(Buchung.datum, Buchung.id)
        .all()
    ):
        ergebnis.setdefault(b.bestellnummer, []).append(b)
    return ergebnis


def zuordnung(summe: Optional[float], status: list[str], buchungen: list[Buchung],
              anders_bezahlt: bool = False) -> dict:
    """Wie eine Bestellung zu den Buchungen steht.

    art: zugeordnet | teil (mehrere Abbuchungen) | wartet (noch keine
    Abbuchung) | ohne (storniert oder nicht in Euro bezahlt).
    summe_passt: Abbuchungen ergeben zusammen die Bestellsumme (None, wenn
    sich das nicht prüfen lässt).
    """
    abbuchungen = [b for b in buchungen if b.betrag < 0]
    gutschriften = [b for b in buchungen if b.betrag > 0]
    summe_passt = None
    if summe is not None and abbuchungen:
        summe_passt = abs(round(-sum(b.betrag for b in abbuchungen), 2) - summe) < 0.005
    if len(abbuchungen) > 1:
        art = "teil"
    elif buchungen:
        art = "zugeordnet"
    elif ist_storniert(status) or summe is None or anders_bezahlt:
        art = "ohne"
    else:
        art = "wartet"
    return {
        "art": art,
        "summe_passt": summe_passt,
        "abbuchungen": len(abbuchungen),
        "gutschriften": len(gutschriften),
        "anders_bezahlt": anders_bezahlt,
    }


def buchung_kurz(b: Buchung) -> dict:
    return {
        "id": b.id,
        "datum": b.datum,
        "betrag": b.betrag,
        "kategorie_id": b.kategorie_id,
        "konto_id": b.konto_id,
        "notiz": b.notiz,
        "status": b.status,
    }


def vorschau(db: Session, bestellungen: list[dict]) -> list[dict]:
    """Eingelesene Bestellungen mit ihrer Zuordnung, ohne etwas zu speichern."""
    je_nr = buchungen_je_nr(db, (b["nr"] for b in bestellungen))
    # Schon eingelesene Nummern, mit ihrem „anders bezahlt“
    vorhanden = dict(
        db.query(AmazonBestellung.nr, AmazonBestellung.anders_bezahlt)
        .filter(AmazonBestellung.nr.in_([b["nr"] for b in bestellungen])).all()
    )
    zeilen = []
    for b in bestellungen:
        buchungen = je_nr.get(b["nr"], [])
        zeilen.append({
            **b,
            "kurznamen": [kurzname(a) for a in b["artikel"]],
            "bekannt": b["nr"] in vorhanden,
            "buchungen": [buchung_kurz(x) for x in buchungen],
            **zuordnung(b["summe"], b["status"], buchungen, bool(vorhanden.get(b["nr"]))),
        })
    return zeilen


def zusammenfuehren(listen: Iterable[list[dict]]) -> list[dict]:
    """Bestellungen mehrerer Seiten/Bilder vereinigen; gleiche Nummer = eine.

    Eine Bestellung am Bildrand steht oft auf zwei Screenshots, einmal nur mit
    Kopf und einmal mit Artikeln. Felder werden ergänzt, Artikel vereinigt.
    """
    je_nr: dict[str, dict] = {}
    reihenfolge: list[str] = []
    for liste in listen:
        for b in liste:
            e = je_nr.get(b["nr"])
            if e is None:
                je_nr[b["nr"]] = {**b, "status": list(b["status"]), "artikel": list(b["artikel"])}
                reihenfolge.append(b["nr"])
                continue
            for feld in ("datum", "summe", "summe_text"):
                if e.get(feld) is None and b.get(feld) is not None:
                    e[feld] = b[feld]
            e["status"] += [s for s in b["status"] if s not in e["status"]]
            e["artikel"] += [a for a in b["artikel"] if a not in e["artikel"]]
    return [je_nr[nr] for nr in reihenfolge]


def uebernehmen(db: Session, bestellungen: list[dict], quelle: str) -> dict:
    """Bestellungen speichern oder auffrischen.

    Vorhandene Werte werden nur ergänzt bzw. durch neuere ersetzt, nie
    geleert: ein Screenshot ohne Summe darf eine bekannte Summe nicht löschen.
    Artikel werden nur ergänzt, nie entfernt: ein am Bildrand abgeschnittener
    Screenshot würde sonst Artikel samt Kurzname und Zuweisung zu einer
    Teil-Abbuchung löschen. Wer einen Artikel loswerden will, entfernt die
    Bestellung und liest sie neu ein.
    """
    neu = aktualisiert = 0
    jetzt = datetime.utcnow()
    for b in bestellungen:
        best = db.query(AmazonBestellung).filter(AmazonBestellung.nr == b["nr"]).first()
        if best is None:
            best = AmazonBestellung(nr=b["nr"], quelle=quelle, eingelesen_am=jetzt)
            db.add(best)
            neu += 1
        else:
            aktualisiert += 1
        if b.get("datum"):
            best.datum = b["datum"]
        if b.get("summe") is not None:
            best.summe = b["summe"]
            best.summe_text = None
        elif b.get("summe_text") and best.summe is None:
            best.summe_text = b["summe_text"]
        if b.get("status"):
            best.status = " · ".join(b["status"])
        best.aktualisiert_am = jetzt
        if b.get("artikel"):
            # Nur ergänzen: vorhandene Artikel (mit Kurzname und Zuweisung)
            # bleiben in ihrer Reihenfolge, neue kommen hinten dazu.
            vorhanden = {a.titel for a in best.artikel}
            naechste = max((a.position for a in best.artikel), default=-1) + 1
            for t in b["artikel"]:
                if t in vorhanden:
                    continue
                best.artikel.append(AmazonArtikel(position=naechste, titel=t, kurzname=kurzname(t)))
                vorhanden.add(t)
                naechste += 1
    db.flush()
    mit_buchung = db.query(Buchung.id).filter(
        Buchung.bestellnummer.in_([b["nr"] for b in bestellungen])
    ).count()
    return {"neu": neu, "aktualisiert": aktualisiert, "buchungen_mit_artikeln": mit_buchung}


_WORT_RE = re.compile(r"[A-Za-zÄÖÜäöüß0-9][A-Za-zÄÖÜäöüß0-9+\-]{3,}")


def _woerter(texte: Iterable[str]) -> set[str]:
    return {w.lower() for t in texte for w in _WORT_RE.findall(t or "")}


def kategorie_vorschlaege(db: Session, bestellungen: list[AmazonBestellung],
                          sonstiges_ids: set[int]) -> dict[int, int]:
    """Kategorie je Bestellung aus früheren Bestellungen mit ähnlichen Artikeln.

    Verglichen werden die Wörter der Titel (ab vier Zeichen). Gilt nur für
    Bestellungen, deren Abbuchungen noch keine eigene Kategorie haben, und
    nur, wenn mindestens zwei Wörter übereinstimmen. Kategorien wie
    „Sonstiges“ zählen nicht als Vorbild.
    """
    vorbilder: list[tuple[int, set[str], int]] = []
    for best, kat in (
        db.query(AmazonBestellung, Buchung.kategorie_id)
        .join(Buchung, Buchung.bestellnummer == AmazonBestellung.nr)
        .filter(Buchung.kategorie_id.isnot(None), Buchung.betrag < 0)
        .all()
    ):
        if kat in sonstiges_ids:
            continue
        vorbilder.append((best.id, _woerter(a.titel for a in best.artikel), kat))
    ergebnis: dict[int, int] = {}
    for best in bestellungen:
        eigene = _woerter(a.titel for a in best.artikel)
        if not eigene:
            continue
        bester, beste_treffer = None, 1
        for vorbild_id, woerter, kat in vorbilder:
            if vorbild_id == best.id:
                continue
            treffer = len(eigene & woerter)
            if treffer > beste_treffer:
                bester, beste_treffer = kat, treffer
        if bester is not None:
            ergebnis[best.id] = bester
    return ergebnis
