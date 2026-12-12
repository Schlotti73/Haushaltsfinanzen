"""Deckung eines Haushaltsbuch-Eintrags durch genau eine Buchung.

Jeder Eintrag hängt an genau einer Buchung (`haushaltsbuch_eintrag.buchung_id`,
NOT NULL). Solange kein Kontoauszug ihn belegt, ist das eine Platzhalter-Buchung
(`quelle='haushaltsbuch'`), danach die echte Bank-Buchung. Zwei Buchungen für
denselben Einkauf darf es nie geben – sonst zählt er doppelt in Saldo und
Statistik. Deshalb laufen alle Wege, die diese Deckung ändern, hier durch:

- `ersetze_platzhalter`: Abgleich. Der Eintrag wandert auf die Bank-Buchung,
  der Platzhalter wird gelöscht.
- `gib_frei`: Umkehrung. Der Eintrag bekommt einen neuen Platzhalter und steht
  wieder auf „offen“ (beim Lösen und wenn die Bank-Buchung gelöscht wird).
- `eintrag_aus_buchung`: nachträglich einen Eintrag zu einer Bank-Buchung
  anlegen, die noch keinen deckt. Er hängt sofort an ihr, ohne Platzhalter.
- `loesche_buchungen`: Löschen von Buchungen, ohne dass ein Eintrag still
  verschwindet oder das Löschen an der NOT-NULL-Spalte scheitert. Räumt dabei
  auch die Transfer-Markierung des Partners ab.
"""

from __future__ import annotations

import shutil
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.models import Buchung, Geschaeft, HaushaltsbuchEintrag


class DeckungsFehler(ValueError):
    """Eine Verknüpfung, die die Deckungsregel verletzen würde."""


def ist_platzhalter(b: Buchung) -> bool:
    return b.quelle == "haushaltsbuch"


def _status_offen(eintrag: HaushaltsbuchEintrag) -> str:
    return "bar_ohne_konto" if eintrag.bezahlart == "bar" else "offen"


def ersetze_platzhalter(db: Session, eintrag: HaushaltsbuchEintrag, bank: Buchung) -> Optional[int]:
    """Hängt einen offenen Eintrag an die Bank-Buchung und löscht den Platzhalter.

    Gibt die id des gelöschten Platzhalters zurück (für die Liste im Browser).
    Committet nicht.
    """
    if eintrag.abgleich_status != "offen":
        raise DeckungsFehler("Nur offene Einträge können abgeglichen werden")
    if ist_platzhalter(bank):
        raise DeckungsFehler("Ein Platzhalter kann keinen Eintrag decken")
    if bank.haushaltsbuch_eintrag is not None:
        raise DeckungsFehler("Diese Buchung deckt schon einen Haushaltsbuch-Eintrag")

    alt = db.get(Buchung, eintrag.buchung_id)
    eintrag.buchung_id = bank.id
    eintrag.abgleich_status = "verknuepft"
    db.flush()

    geloescht = None
    if alt is not None and ist_platzhalter(alt):
        geloescht = alt.id
        db.expire(alt, ["haushaltsbuch_eintrag"])
        db.delete(alt)
        db.flush()
    db.expire(bank, ["haushaltsbuch_eintrag"])
    return geloescht


def platzhalter_wird_bank(platzhalter: Buchung,
                          empfaenger_id: Optional[int] = None,
                          kategorie_id: Optional[int] = None,
                          notiz: Optional[str] = None,
                          verwendungszweck: Optional[str] = None) -> bool:
    """Macht aus einem Platzhalter die Bank-Buchung, wenn der Import ihn belegt.

    Der Import kann eine Kontoauszug-Zeile einer vorhandenen Buchung zuordnen –
    auch einem Platzhalter. Dann gibt es keine zweite Bank-Buchung, mit der man
    abgleichen könnte; der Platzhalter *ist* jetzt die Bank-Buchung. Ohne diesen
    Schritt bliebe er 'haushaltsbuch' und der Eintrag für immer 'offen'.

    Leere Felder füllen die Werte der Import-Regeln oder das Geschäft. Gibt True
    zurück, wenn umgestellt wurde. Committet nicht; Bankfelder und Bankdatum
    setzt der Aufrufer (der Eintrag behält sein Kaufdatum).
    """
    if not ist_platzhalter(platzhalter):
        return False
    platzhalter.quelle = "import"
    e = platzhalter.haushaltsbuch_eintrag
    g = e.geschaeft if e is not None else None
    if platzhalter.empfaenger_id is None:
        platzhalter.empfaenger_id = empfaenger_id or (g.empfaenger_id if g else None)
    if platzhalter.kategorie_id is None:
        platzhalter.kategorie_id = kategorie_id or (g.standard_kategorie_id if g else None)
    if not platzhalter.notiz and notiz:
        platzhalter.notiz = notiz
    if not platzhalter.verwendungszweck and verwendungszweck:
        platzhalter.verwendungszweck = verwendungszweck
    if e is not None and e.abgleich_status == "offen":
        e.abgleich_status = "verknuepft"
    return True


def gib_frei(db: Session, eintrag: HaushaltsbuchEintrag) -> Buchung:
    """Gibt den Eintrag von seiner Bank-Buchung frei: neuer Platzhalter, Status offen.

    Der Platzhalter entsteht so, wie ihn `create_eintrag` angelegt hätte. Committet nicht.
    """
    g = eintrag.geschaeft
    platzhalter = Buchung(
        konto_id=eintrag.konto_id if eintrag.bezahlart != "bar" else None,
        datum=eintrag.datum,
        betrag=-abs(eintrag.betrag_gesamt),
        empfaenger=g.name if g else None,
        empfaenger_id=g.empfaenger_id if g else None,
        kategorie_id=g.standard_kategorie_id if g else None,
        notiz=eintrag.notiz,
        status="gebucht",
        quelle="haushaltsbuch",
        erstellt_von=eintrag.erstellt_von,
    )
    db.add(platzhalter)
    db.flush()
    alte_id = eintrag.buchung_id
    eintrag.buchung_id = platzhalter.id
    eintrag.abgleich_status = _status_offen(eintrag)
    db.flush()
    alt = db.get(Buchung, alte_id)
    if alt is not None:
        db.expire(alt, ["haushaltsbuch_eintrag"])
    return platzhalter


def ist_einkauf_ohne_eintrag(b: Buchung) -> Optional[str]:
    """None, wenn zu dieser Buchung ein Eintrag angelegt werden darf, sonst der Grund."""
    if ist_platzhalter(b):
        return "ist selbst ein Haushaltsbuch-Platzhalter"
    if b.haushaltsbuch_eintrag is not None:
        return "deckt schon einen Haushaltsbuch-Eintrag"
    if b.ist_transfer:
        return "ist ein Transfer"
    if b.betrag >= 0:
        return "ist keine Ausgabe"
    if b.status != "gebucht":
        return "ist noch nicht gebucht"
    return None


def eintrag_aus_buchung(db: Session, bank: Buchung, geschaeft: Geschaeft,
                        user_id: Optional[int] = None) -> HaushaltsbuchEintrag:
    """Legt zu einer Bank-Buchung einen Eintrag an, der direkt an ihr hängt.

    Kein Platzhalter, keine Positionen: Saldo und Statistik bleiben, wie sie
    sind. Datum ist das Bank-Datum; Kartenzahlungen buchen oft ein paar Tage
    nach dem Einkauf, der Nutzer kann es im Haushaltsbuch korrigieren.
    Bezahlart 'karte' – ob es eine Überweisung war, weiß die Buchung nicht.
    """
    grund = ist_einkauf_ohne_eintrag(bank)
    if grund:
        raise DeckungsFehler(f"Buchung {bank.id} {grund}.")
    eintrag = HaushaltsbuchEintrag(
        datum=bank.datum,
        geschaeft_id=geschaeft.id,
        betrag_gesamt=round(abs(bank.betrag), 2),
        bezahlart="karte",
        konto_id=bank.konto_id,
        buchung_id=bank.id,
        abgleich_status="verknuepft",
        herkunft="buchung",
        erstellt_von=user_id,
    )
    db.add(eintrag)
    db.flush()
    bank.haushaltsbuch_eintrag = eintrag
    return eintrag


def eintrag_info(e: HaushaltsbuchEintrag) -> dict:
    return {
        "eintrag_id": e.id,
        "datum": e.datum,
        "geschaeft": e.geschaeft.name if e.geschaeft else None,
        "betrag": e.betrag_gesamt,
        "bezahlart": e.bezahlart,
        "positionen": len(e.positionen),
        "fotos": len(e.belege),
    }


def loesch_vorschau(db: Session, ids: Iterable[int]) -> dict:
    """Was beim Löschen dieser Buchungen am Haushaltsbuch und an Transfers hängt."""
    ids = set(ids)
    buchungen = db.query(Buchung).filter(Buchung.id.in_(ids)).all() if ids else []
    mitloeschen, freigeben = [], []
    transfers = 0
    for b in buchungen:
        e = b.haushaltsbuch_eintrag
        if e is not None:
            (mitloeschen if ist_platzhalter(b) else freigeben).append(eintrag_info(e))
        if b.ist_transfer and b.gegenbuchung_id and b.gegenbuchung_id not in ids:
            transfers += 1
    return {
        "anzahl": len(buchungen),
        "eintraege_mitloeschen": mitloeschen,
        "eintraege_freigeben": freigeben,
        "transfers_bereinigen": transfers,
    }


def loesche_buchungen(db: Session, buchungen: Iterable[Buchung]) -> list[int]:
    """Löscht Buchungen samt der Folgen für Haushaltsbuch und Transfers.

    - Platzhalter: der Eintrag geht mit, samt Positionen und Fotos.
    - Bank-Buchung mit Eintrag: der Eintrag bleibt und wird freigegeben.
    - Transfer: der Partner verliert die Transfer-Markierung.

    Gibt die ids der gelöschten Einträge zurück (deren Foto-Ordner der Aufrufer
    nach dem Commit mit `raeume_ordner` entfernt). Committet nicht.
    """
    buchungen = list(buchungen)
    ids = {b.id for b in buchungen}
    weg_eintraege: list[int] = []
    for b in buchungen:
        e = b.haushaltsbuch_eintrag
        if e is not None:
            if ist_platzhalter(b):
                weg_eintraege.append(e.id)
                db.delete(e)
            else:
                gib_frei(db, e)
            db.flush()
            db.expire(b, ["haushaltsbuch_eintrag"])
        if b.ist_transfer and b.gegenbuchung_id and b.gegenbuchung_id not in ids:
            partner = db.get(Buchung, b.gegenbuchung_id)
            if partner is not None:
                partner.ist_transfer = False
                partner.gegenbuchung_id = None
    for b in buchungen:
        db.delete(b)
    db.flush()
    return weg_eintraege


def raeume_ordner(eintrag_ids: Iterable[int]) -> None:
    for eid in eintrag_ids:
        ordner = settings.belege_dir / f"eintrag-{eid}"
        if ordner.is_dir():
            shutil.rmtree(ordner, ignore_errors=True)
