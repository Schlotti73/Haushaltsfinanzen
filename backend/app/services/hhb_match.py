"""
Abgleich-Match-Service (Phase 8.5): findet offene Haushaltsbuch-Einträge,
die zu einer Bank-Buchung (Import oder manuell) passen könnten.

Matching-Strategie:
  1. Betrag muss (auf 1 Cent) übereinstimmen
  2. Datum innerhalb der Toleranz (Tage)
  3. Geschäft <-> Bank-Buchung, in dieser Reihenfolge:
       a) Empfänger-Link-ID-Treffer (sicherster Weg)
       b) Name-Fuzzy/Substring gegen den Empfänger-Text
       c) Geschäftsname als eigenständiges Wort im Verwendungszweck
          -> deckt Zahlungsdienstleister (PayPal, Klarna …) ab, bei denen der
             Kontoauszug immer denselben Empfänger trägt und der echte Laden
             nur im Verwendungszweck steht.
"""

from __future__ import annotations

import re
from datetime import date, timedelta
from difflib import SequenceMatcher
from typing import Optional

from sqlalchemy.orm import Session, selectinload

from app.models import HaushaltsbuchEintrag

FUZZY_SCHWELLE = 0.6


def _tag_offset(datum_iso: str, tage: int) -> str:
    d = date.fromisoformat(datum_iso)
    return (d + timedelta(days=tage)).isoformat()


def _aehnlichkeit(a: str, b: str) -> float:
    return SequenceMatcher(None, a.lower(), b.lower()).ratio()


def _name_matcht(geschaeft_name: Optional[str], empfaenger_text: Optional[str]) -> bool:
    if not geschaeft_name or not empfaenger_text:
        return False
    g, e = geschaeft_name.lower(), empfaenger_text.lower()
    if g in e or e in g:
        return True
    return _aehnlichkeit(g, e) >= FUZZY_SCHWELLE


def _name_in_verwendungszweck(geschaeft_name: Optional[str], verwendungszweck: Optional[str]) -> bool:
    """True, wenn der Geschäftsname als eigenständiges Wort im Verwendungszweck steht.

    Bewusst kein Fuzzy-Match: der Verwendungszweck ist Freitext, in dem eine
    Ähnlichkeitsquote über den ganzen Text kaum aussagt. Der Wort-Grenzen-Treffer
    (\\b…\\b) verhindert Zufallstreffer kurzer Namen (z. B. „dm" in „Grundmiete").
    """
    name = (geschaeft_name or "").strip()
    if len(name) < 3 or not verwendungszweck:
        return False
    return re.search(rf"\b{re.escape(name)}\b", verwendungszweck, re.IGNORECASE) is not None


def finde_kandidaten(
    db: Session,
    datum: str,
    betrag: float,
    empfaenger_text: Optional[str] = None,
    empfaenger_id: Optional[int] = None,
    verwendungszweck: Optional[str] = None,
    geschaeft_id: Optional[int] = None,
    tage_toleranz: int = 3,
    limit: int = 5,
) -> list[HaushaltsbuchEintrag]:
    """Findet offene Haushaltsbuch-Einträge, die zu Datum/Betrag/Empfänger passen.

    `geschaeft_id` stammt aus dem Import-Regel-Treffer (Stufe Händler) und ist
    der sicherste Weg überhaupt: dort wurde der Laden bereits eindeutig
    identifiziert, hier muss nichts mehr geraten werden.
    """
    betrag_abs = abs(betrag)
    eintraege = (
        db.query(HaushaltsbuchEintrag)
        .options(selectinload(HaushaltsbuchEintrag.geschaeft))
        .filter(
            HaushaltsbuchEintrag.abgleich_status == "offen",
            HaushaltsbuchEintrag.betrag_gesamt.between(betrag_abs - 0.01, betrag_abs + 0.01),
            HaushaltsbuchEintrag.datum.between(
                _tag_offset(datum, -tage_toleranz), _tag_offset(datum, +tage_toleranz)
            ),
        )
        .all()
    )

    treffer = []
    for e in eintraege:
        geschaeft_name = e.geschaeft.name if e.geschaeft else None
        if geschaeft_id and e.geschaeft_id == geschaeft_id:
            treffer.append(e)
        elif empfaenger_id and e.geschaeft and e.geschaeft.empfaenger_id == empfaenger_id:
            treffer.append(e)
        elif _name_matcht(geschaeft_name, empfaenger_text):
            treffer.append(e)
        elif _name_in_verwendungszweck(geschaeft_name, verwendungszweck):
            treffer.append(e)
    return treffer[:limit]


# ── Abgleich-Ansicht: bester Bank-Kandidat je offenem Eintrag ───────────────

# Bank-Buchung 1 Tag vor bis 6 Tage nach dem Einkauf: Kartenzahlungen werden
# erst Tage später gebucht, ein Vortag deckt Belege nach Mitternacht ab.
ABGLEICH_TAGE_VOR = 1
ABGLEICH_TAGE_NACH = 6


def _betrag_toleranz(betrag: float) -> float:
    return max(abs(betrag) * 0.05, 0.50)


def _name_passt(eintrag: HaushaltsbuchEintrag, b) -> bool:
    g = eintrag.geschaeft
    if g is None:
        return False
    if g.empfaenger_id and b.empfaenger_id == g.empfaenger_id:
        return True
    return (
        _name_matcht(g.name, b.empfaenger)
        or _name_matcht(g.name, b.import_empfaenger)
        or _name_in_verwendungszweck(g.name, b.import_verwendungszweck or b.verwendungszweck)
    )


def bank_kandidaten(db: Session, eintrag: HaushaltsbuchEintrag, limit: int = 10) -> list[dict]:
    """Bank-Buchungen, die einen Eintrag decken könnten, beste zuerst.

    Jede mit `exakt` (Betrag auf den Cent), `name` (Geschäft passt zum
    Empfänger) und dem Abstand in Tagen.
    """
    from app.models import Buchung  # vermeidet Import-Kreis über models

    tol = _betrag_toleranz(eintrag.betrag_gesamt)
    kandidaten = (
        db.query(Buchung)
        .outerjoin(HaushaltsbuchEintrag, HaushaltsbuchEintrag.buchung_id == Buchung.id)
        .filter(
            HaushaltsbuchEintrag.id.is_(None),
            Buchung.quelle != "haushaltsbuch",
            Buchung.ist_transfer.is_(False),
            Buchung.betrag.between(-eintrag.betrag_gesamt - tol, -eintrag.betrag_gesamt + tol),
            Buchung.datum.between(
                _tag_offset(eintrag.datum, -ABGLEICH_TAGE_VOR),
                _tag_offset(eintrag.datum, ABGLEICH_TAGE_NACH),
            ),
        )
        .all()
    )
    tag0 = date.fromisoformat(eintrag.datum)
    aus = []
    for b in kandidaten:
        abstand = (date.fromisoformat(b.datum) - tag0).days
        aus.append({
            "buchung": b,
            "exakt": abs(abs(b.betrag) - eintrag.betrag_gesamt) < 0.005,
            "name": _name_passt(eintrag, b),
            "abstand": abstand,
            "gleiches_konto": bool(eintrag.konto_id) and b.konto_id == eintrag.konto_id,
        })
    aus.sort(key=lambda k: (not (k["exakt"] and k["name"]), not k["exakt"], not k["name"],
                            not k["gleiches_konto"], abs(k["abstand"])))
    return aus[:limit]


def abgleich_liste(db: Session) -> list[dict]:
    """Alle offenen Einträge mit ihrem besten Bank-Kandidaten und der Passung.

    Passung:
      eindeutig         – genau eine Bank-Buchung mit gleichem Betrag und passendem
                          Geschäft, und sie ist für keinen anderen Eintrag die beste
      mehrdeutig        – mehrere solche, oder zwei Einträge wollen dieselbe
      name_abweichend   – Betrag und Datum passen, das Geschäft nicht erkennbar
      betrag_abweichend – Geschäft passt, Betrag nur ungefähr
      kein_treffer      – nichts im Zeitfenster
    """
    eintraege = (
        db.query(HaushaltsbuchEintrag)
        .options(selectinload(HaushaltsbuchEintrag.geschaeft),
                 selectinload(HaushaltsbuchEintrag.positionen),
                 selectinload(HaushaltsbuchEintrag.belege))
        .filter(HaushaltsbuchEintrag.abgleich_status == "offen")
        .order_by(HaushaltsbuchEintrag.datum.desc(), HaushaltsbuchEintrag.id.desc())
        .all()
    )
    zeilen = []
    for e in eintraege:
        kand = bank_kandidaten(db, e)
        voll = [k for k in kand if k["exakt"] and k["name"]]
        if len(voll) == 1:
            passung, bester = "eindeutig", voll[0]
        elif len(voll) > 1:
            passung, bester = "mehrdeutig", voll[0]
        elif any(k["exakt"] for k in kand):
            passung, bester = "name_abweichend", next(k for k in kand if k["exakt"])
        elif any(k["name"] for k in kand):
            passung, bester = "betrag_abweichend", next(k for k in kand if k["name"])
        else:
            passung, bester = "kein_treffer", None
        zeilen.append({"eintrag": e, "passung": passung, "bester": bester,
                       "anzahl": len(voll) or len(kand)})

    # Dieselbe Bank-Buchung darf nicht zwei Einträge "eindeutig" decken.
    gezaehlt: dict[int, int] = {}
    for z in zeilen:
        if z["bester"]:
            bid = z["bester"]["buchung"].id
            gezaehlt[bid] = gezaehlt.get(bid, 0) + 1
    for z in zeilen:
        if z["passung"] == "eindeutig" and gezaehlt[z["bester"]["buchung"].id] > 1:
            z["passung"] = "mehrdeutig"
    return zeilen
