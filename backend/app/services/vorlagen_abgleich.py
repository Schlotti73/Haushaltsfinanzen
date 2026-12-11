"""Mitziehen der geplanten Buchungen, wenn sich ihre Vorlage ändert.

Ändert sich eine wiederkehrende Vorlage – Mieterhöhung, neuer Rhythmus,
gekündigter Vertrag –, stehen die schon generierten, noch nicht gebuchten
Buchungen weiter auf den alten Werten. Dieses Modul rechnet aus, was mitgezogen
werden müsste (`plan`), und wendet die Auswahl an (`anwenden`). Es entscheidet
nichts allein: der Dialog im Frontend bekommt den Plan zu sehen, und nur was
dort angehakt ist, kommt als Auswahl zurück.

Drei Regeln tragen das Ganze:

* Bezug ist `wiederkehrend_termin`, nie `datum`. Letzteres kann der PDF-Abgleich
  auf das echte Bankdatum verschoben haben (siehe routers/import_pdf.py), und
  eine so verschobene Buchung darf nicht dadurch aus dem Stichtag fallen.
* Umdatiert wird nur, wenn sich an der Vorlage wirklich ein Datumsfeld geändert
  hat. Sonst würde eine einzeln gelöschte Buchung in der Mitte die Paarung nach
  Reihenfolge um einen Termin verschieben – bei einer reinen Betragsänderung
  wäre das ein stiller Datenschaden.
* Der Horizont ist der späteste vorhandene Termin, nicht ein neues Zeitfenster.
  Weiter nach vorn zu generieren ist Sache von routers/generierung.py; sonst
  legte ein verlängertes Enddatum hier heimlich zwölf Buchungen an.
"""

from __future__ import annotations

from datetime import date
from typing import Iterable, Optional

from dateutil.relativedelta import relativedelta
from sqlalchemy.orm import Session

from app.models import Buchung, WiederkehrendeBuchung
from app.services import hhb_deckung

# Was mitgezogen werden darf. "termin" steht für das Paar aus `datum` und
# `wiederkehrend_termin` – die beiden auseinanderlaufen zu lassen wäre genau
# der Zustand, den dieses Modul als Handarbeit liest.
FELDER = ("betrag", "termin", "kategorie_id", "konto_id", "empfaenger")

# Welches Vorlagenfeld auf welchen mitziehbaren Namen wirkt. Rhythmus, Start
# und Ende verschieben keine Werte, sondern die Termine – darum alle drei auf
# "termin". `projekt_id` steht bewusst nicht in der Tabelle: am Projekt hängt
# über `geplante_ausgabe_id` eine zweite Verknüpfung, die hier niemand sieht.
_QUELLE = {
    "betrag": "betrag",
    "rhythmus": "termin",
    "start_datum": "termin",
    "end_datum": "termin",
    "kategorie_id": "kategorie_id",
    "konto_id": "konto_id",
    "empfaenger": "empfaenger",
    "empfaenger_id": "empfaenger",
}

_SCHRITT = {"monatlich": 1, "zweimonatlich": 2, "quartal": 3, "jaehrlich": 12}


def als_datum(wert) -> Optional[date]:
    """ISO-Text oder date zu date. Leer bleibt leer."""
    if not wert:
        return None
    if isinstance(wert, date):
        return wert
    return date.fromisoformat(str(wert))


def termine(rhythmus: str, start, ende, von, bis) -> list[date]:
    """Alle Fälligkeitstermine einer Vorlage im Fenster [von, bis].

    Die Schrittweite läuft bewusst kumulativ vom Startdatum aus und nicht als
    `start + n * schritt`: bei einem Start am 31. verschiebt relativedelta auf
    den 28. Februar und rechnet von dort weiter. Das ist das Verhalten, mit dem
    der vorhandene Bestand erzeugt wurde – eine "sauberere" Rechnung würde die
    ganze Reihe gegen den Bestand verschieben.
    """
    start = als_datum(start)
    ende = als_datum(ende)
    von = als_datum(von)
    bis = als_datum(bis)
    monate = _SCHRITT.get(rhythmus)
    if start is None or von is None or bis is None or monate is None:
        return []

    raus: list[date] = []
    aktuell = start
    while aktuell <= bis:
        if ende and aktuell > ende:
            break
        if aktuell >= von:
            raus.append(aktuell)
        aktuell += relativedelta(months=monate)
    return raus


def werte_von(wb: WiederkehrendeBuchung) -> dict:
    """Die Vorlagenfelder, die `geaenderte_felder` vergleicht."""
    return {f: getattr(wb, f) for f in _QUELLE}


def geaenderte_felder(alt: dict, wb: WiederkehrendeBuchung) -> list[str]:
    """Die mitziehbaren Namen, auf die sich die Änderung an der Vorlage auswirkt."""
    treffer: set[str] = set()
    for feld, name in _QUELLE.items():
        if alt.get(feld) != getattr(wb, feld):
            treffer.add(name)
    return [f for f in FELDER if f in treffer]


def betroffen(db: Session, wb_id: int, stichtag: date) -> list[Buchung]:
    """Noch nicht gebuchte Buchungen dieser Vorlage ab dem Stichtag.

    `wiederkehrend_termin` muss gesetzt sein: ohne Termin gibt es keinen
    stabilen Bezug, nach dem sich paaren oder ein Stichtag prüfen ließe. Der
    Generator setzt ihn immer; eine Buchung ohne ihn ist von Hand entstanden
    und bleibt deshalb außen vor.
    """
    return (
        db.query(Buchung)
        .filter(
            Buchung.wiederkehrend_id == wb_id,
            Buchung.status == "geplant",
            Buchung.wiederkehrend_termin.isnot(None),
            Buchung.wiederkehrend_termin >= stichtag.isoformat(),
        )
        .order_by(Buchung.wiederkehrend_termin, Buchung.id)
        .all()
    )


def neue_termine(wb: WiederkehrendeBuchung, stichtag: date, bestand: list[Buchung]) -> list[date]:
    """Die Terminreihe der geänderten Vorlage über denselben Horizont wie der Bestand."""
    if not bestand:
        return []
    horizont = als_datum(max(b.wiederkehrend_termin for b in bestand))
    return termine(wb.rhythmus, wb.start_datum, wb.end_datum, stichtag, horizont)


def _haengt_dran(b: Buchung) -> Optional[str]:
    """Was beim Löschen dieser Buchung mitverloren geht – oder None."""
    teile = []
    if b.belege:
        teile.append("ein Beleg" if len(b.belege) == 1 else f"{len(b.belege)} Belege")
    if b.notiz:
        teile.append("eine Notiz")
    if b.geplante_ausgabe_id:
        teile.append("ein Projektposten")
    if b.haushaltsbuch_eintrag is not None:
        teile.append("ein Haushaltsbuch-Eintrag")
    return " und ".join(teile) if teile else None


def _handarbeit(b: Buchung, alt: dict, felder: Iterable[str]) -> list[str]:
    """Abweichungen vom alten Vorlagenwert – nur in den Feldern, die jetzt
    überschrieben würden.

    Eine Buchung, deren Kategorie abweicht, soll bei einer reinen
    Betragsänderung nicht als Handarbeit gelten: sonst stünde fast jede Zeile
    mit leerem Haken da und der Hinweis verliert seinen Sinn.
    """
    gruende = []
    if "betrag" in felder and b.betrag != alt.get("betrag"):
        gruende.append("Betrag")
    if "termin" in felder and b.datum != b.wiederkehrend_termin:
        gruende.append("Datum")
    if "kategorie_id" in felder and b.kategorie_id != alt.get("kategorie_id"):
        gruende.append("Kategorie")
    if "konto_id" in felder and b.konto_id != alt.get("konto_id"):
        gruende.append("Konto")
    if "empfaenger" in felder and (b.empfaenger or None) != (alt.get("empfaenger") or None):
        gruende.append("Empfänger")
    return gruende


def plan(
    db: Session,
    wb: WiederkehrendeBuchung,
    alt: dict,
    *,
    stichtag: date,
    aktiv_aus: bool,
) -> Optional[dict]:
    """Was mitgezogen werden müsste. None, wenn es nichts zu zeigen gibt."""
    bestand = betroffen(db, wb.id, stichtag)
    if not bestand:
        return None

    if aktiv_aus:
        # Inaktiv heißt: hier kommt nichts mehr. Die geplanten Buchungen stehen
        # sonst weiter in Liquidität und Prognose, obwohl der Vertrag beendet
        # ist – darum wird hier das Löschen angeboten, nicht das Ändern.
        eintraege = [_eintrag_loeschen(b, grund="Vorlage ist inaktiv") for b in bestand]
        return {
            "stichtag": stichtag.isoformat(),
            "felder": [],
            "aktiv_aus": True,
            "alt": {k: alt.get(k) for k in _QUELLE},
            "eintraege": eintraege,
        }

    felder = geaenderte_felder(alt, wb)
    if not felder:
        return None

    eintraege: list[dict] = []
    if "termin" in felder:
        neue = neue_termine(wb, stichtag, bestand)
        for i, b in enumerate(bestand):
            if i < len(neue):
                eintraege.append(_eintrag_aendern(b, wb, alt, felder, neue[i]))
            else:
                eintraege.append(_eintrag_loeschen(b, grund="kein Termin mehr vorhanden"))
        for termin in neue[len(bestand):]:
            eintraege.append(_eintrag_neu(wb, termin))
    else:
        for b in bestand:
            eintraege.append(_eintrag_aendern(b, wb, alt, felder, als_datum(b.wiederkehrend_termin)))

    return {
        "stichtag": stichtag.isoformat(),
        "felder": felder,
        "aktiv_aus": False,
        "alt": {k: alt.get(k) for k in _QUELLE},
        "eintraege": eintraege,
    }


def _eintrag_aendern(b: Buchung, wb, alt: dict, felder, termin: Optional[date]) -> dict:
    gruende = _handarbeit(b, alt, felder)
    neu_termin = termin.isoformat() if termin else b.wiederkehrend_termin
    return {
        "art": "aendern",
        "buchung_id": b.id,
        "termin": neu_termin,
        "warnung": None,
        "handarbeit": gruende,
        # Von Hand Geändertes kommt mit leerem Haken: der Dialog zeigt es,
        # überschreibt es aber nur auf ausdrücklichen Wunsch.
        "vorgewaehlt": not gruende,
        "datum_alt": b.datum,
        "datum_neu": neu_termin if "termin" in felder else b.datum,
        "betrag_alt": b.betrag,
        "betrag_neu": wb.betrag if "betrag" in felder else b.betrag,
        "kategorie_alt_id": b.kategorie_id,
        "kategorie_neu_id": wb.kategorie_id if "kategorie_id" in felder else b.kategorie_id,
        "konto_alt_id": b.konto_id,
        "konto_neu_id": wb.konto_id if "konto_id" in felder else b.konto_id,
        "empfaenger_alt": b.empfaenger,
        "empfaenger_neu": wb.empfaenger if "empfaenger" in felder else b.empfaenger,
    }


def _eintrag_loeschen(b: Buchung, *, grund: str) -> dict:
    dran = _haengt_dran(b)
    return {
        "art": "loeschen",
        "buchung_id": b.id,
        "termin": b.wiederkehrend_termin,
        "warnung": f"{dran} geht mit verloren" if dran else grund,
        "handarbeit": [],
        # Hängt noch etwas an der Buchung, bleibt der Haken leer: ein Beleg ist
        # nicht wiederherstellbar, ein Termin schon.
        "vorgewaehlt": dran is None,
        "datum_alt": b.datum,
        "datum_neu": None,
        "betrag_alt": b.betrag,
        "betrag_neu": None,
        "kategorie_alt_id": b.kategorie_id,
        "kategorie_neu_id": None,
        "konto_alt_id": b.konto_id,
        "konto_neu_id": None,
        "empfaenger_alt": b.empfaenger,
        "empfaenger_neu": None,
    }


def _eintrag_neu(wb, termin: date) -> dict:
    return {
        "art": "neu",
        "buchung_id": None,
        "termin": termin.isoformat(),
        "warnung": None,
        "handarbeit": [],
        "vorgewaehlt": True,
        "datum_alt": None,
        "datum_neu": termin.isoformat(),
        "betrag_alt": None,
        "betrag_neu": wb.betrag,
        "kategorie_alt_id": None,
        "kategorie_neu_id": wb.kategorie_id,
        "konto_alt_id": None,
        "konto_neu_id": wb.konto_id,
        "empfaenger_alt": None,
        "empfaenger_neu": wb.empfaenger,
    }


def anwenden(
    db: Session,
    wb: WiederkehrendeBuchung,
    *,
    stichtag: date,
    felder: Iterable[str],
    aendern: list[tuple[int, str]],
    loeschen: list[int],
    neu: list[str],
) -> dict:
    """Wendet die im Dialog angehakte Auswahl an.

    Der Aufruf liefert nur, *welche* Zeilen gelten sollen – die Werte kommen aus
    der Vorlage. Ein Client kann die Auswahl damit einschränken, aber keinen
    Betrag und kein Datum erfinden: beides wird gegen den frisch berechneten
    Plan geprüft. Das hält auch den Fall aus, dass zwischen Dialog und Klick
    eine der Buchungen gebucht wurde – sie fällt dann aus `bestand` und wird
    übersprungen.
    """
    felder = [f for f in felder if f in FELDER]
    bestand = betroffen(db, wb.id, stichtag)
    erlaubt = {b.id: b for b in bestand}
    reihe = {t.isoformat() for t in neue_termine(wb, stichtag, bestand)}

    geaendert = geloescht = angelegt = uebersprungen = 0

    for buchung_id, termin in aendern:
        b = erlaubt.get(buchung_id)
        if b is None:
            uebersprungen += 1
            continue
        if "betrag" in felder:
            b.betrag = wb.betrag
        if "kategorie_id" in felder:
            b.kategorie_id = wb.kategorie_id
        if "konto_id" in felder:
            b.konto_id = wb.konto_id
        if "empfaenger" in felder:
            b.empfaenger = wb.empfaenger
            b.empfaenger_id = wb.empfaenger_id
        if "termin" in felder:
            if termin not in reihe:
                uebersprungen += 1
                continue
            b.datum = termin
            b.wiederkehrend_termin = termin
        geaendert += 1

    for buchung_id in loeschen:
        b = erlaubt.get(buchung_id)
        if b is None:
            uebersprungen += 1
            continue
        # Über die Deckungsregel: ein Haushaltsbuch-Eintrag an der Buchung
        # bekommt einen Platzhalter, ein Transfer-Partner wird bereinigt.
        hhb_deckung.loesche_buchungen(db, [b])
        geloescht += 1

    # Erst nach Ändern und Löschen anlegen: sonst sieht die Dublettenprüfung
    # unten noch den Termin, der gerade umdatiert oder entfernt wurde.
    db.flush()
    for termin in neu:
        if termin not in reihe:
            uebersprungen += 1
            continue
        schon_da = (
            db.query(Buchung)
            .filter(
                Buchung.wiederkehrend_id == wb.id,
                Buchung.wiederkehrend_termin == termin,
            )
            .first()
        )
        if schon_da is not None:
            uebersprungen += 1
            continue
        # Feld für Feld wie in routers/generierung.py – eine hier nachgebaute
        # Buchung muss von einer generierten nicht zu unterscheiden sein.
        db.add(
            Buchung(
                konto_id=wb.konto_id,
                datum=termin,
                betrag=wb.betrag,
                empfaenger=wb.empfaenger,
                empfaenger_id=wb.empfaenger_id,
                kategorie_id=wb.kategorie_id,
                projekt_id=wb.projekt_id,
                status="geplant",
                quelle="wiederkehrend",
                wiederkehrend_id=wb.id,
                wiederkehrend_termin=termin,
            )
        )
        angelegt += 1

    db.commit()
    return {
        "geaendert": geaendert,
        "geloescht": geloescht,
        "angelegt": angelegt,
        "uebersprungen": uebersprungen,
    }
