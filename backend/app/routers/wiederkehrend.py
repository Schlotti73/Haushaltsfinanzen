from datetime import date

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.database import get_db
from app.models import Buchung, Empfaenger, WiederkehrendeBuchung
from app.schemas import (
    MitziehenAuswahl,
    MitziehenVorschau,
    WiederkehrendCreate,
    WiederkehrendOut,
    WiederkehrendPatchOut,
    WiederkehrendUpdate,
)
from app.services import vorlagen_abgleich

router = APIRouter(prefix="/wiederkehrend", tags=["wiederkehrend"])


@router.get("", response_model=list[WiederkehrendOut])
def list_wiederkehrend(nur_aktiv: bool = True, db: Session = Depends(get_db), _=Depends(get_current_user)):
    q = db.query(WiederkehrendeBuchung)
    if nur_aktiv:
        q = q.filter(WiederkehrendeBuchung.aktiv == True)
    vorlagen = q.order_by(WiederkehrendeBuchung.empfaenger).all()
    stand = planungsstand(db, vorlagen, date.today())
    return [{**WiederkehrendOut.model_validate(wk).model_dump(), **stand[wk.id]} for wk in vorlagen]


def planungsstand(db: Session, vorlagen, heute: date) -> dict[int, dict]:
    """Wie weit jede Vorlage schon in Buchungen steht – für die Spalte „Geplant bis".

    `geplant_bis` ist der späteste Termin, zu dem es eine Buchung gibt. Eine
    Lücke ist nur, wenn der nächste fällige Termin ab heute keine Buchung hat:
    dann fehlt in der Liquidität schon die nächste Zahlung. Dass weiter hinten
    noch nichts generiert ist, ist dagegen normal und meldet die Erinnerung
    „nicht weit genug geplant". Inaktive Vorlagen und solche ohne weiteren
    Termin vor ihrem Ende haben nie eine Lücke.

    Verglichen wird `wiederkehrend_termin`, nicht `datum`: der Abgleich mit
    dem Kontoauszug setzt `datum` auf den Banktag (siehe routers/generierung.py).
    """
    ids = [wk.id for wk in vorlagen]
    if not ids:
        return {}
    bis = dict(
        db.query(Buchung.wiederkehrend_id, func.max(Buchung.wiederkehrend_termin))
        .filter(Buchung.wiederkehrend_id.in_(ids))
        .group_by(Buchung.wiederkehrend_id)
        .all()
    )
    raus: dict[int, dict] = {}
    for wk in vorlagen:
        naechster = None
        if wk.aktiv:
            reihe = vorlagen_abgleich.termine(
                wk.rhythmus, wk.start_datum, wk.end_datum, heute, heute + relativedelta(years=1, days=1)
            )
            naechster = reihe[0].isoformat() if reihe else None
        luecke = False
        if naechster:
            luecke = (
                db.query(Buchung.id)
                .filter(Buchung.wiederkehrend_id == wk.id, Buchung.wiederkehrend_termin == naechster)
                .first()
                is None
            )
        raus[wk.id] = {"geplant_bis": bis.get(wk.id), "naechster_termin": naechster, "luecke": luecke}
    return raus


def _empfaenger_uebernehmen(db: Session, wk: WiederkehrendeBuchung) -> None:
    """Ist ein Stammsatz gewählt, trägt die Vorlage auch seinen Namen.

    Der Text in `empfaenger` landet in jeder generierten Buchung; liefe er
    neben dem Stammsatz eigene Wege, zeigten Buchung und Vorlage verschiedene
    Namen für denselben Empfänger.
    """
    if wk.empfaenger_id is None:
        return
    e = db.get(Empfaenger, wk.empfaenger_id)
    if e is None:
        raise HTTPException(400, "Empfänger nicht gefunden")
    wk.empfaenger = e.name


@router.get("/{wk_id}", response_model=WiederkehrendOut)
def get_wiederkehrend(wk_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    wk = db.get(WiederkehrendeBuchung, wk_id)
    if not wk:
        raise HTTPException(404, "Nicht gefunden")
    return wk


@router.post("", response_model=WiederkehrendOut, status_code=201)
def create_wiederkehrend(body: WiederkehrendCreate, db: Session = Depends(get_db), _=Depends(require_admin)):
    wk = WiederkehrendeBuchung(**body.model_dump())
    _empfaenger_uebernehmen(db, wk)
    db.add(wk)
    db.commit()
    db.refresh(wk)
    return wk


@router.patch("/{wk_id}", response_model=WiederkehrendPatchOut)
def update_wiederkehrend(
    wk_id: int,
    body: WiederkehrendUpdate,
    stichtag: str | None = Query(None, description="Ab wann die Vorschau greift; Standard heute"),
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    """Ändert die Vorlage und sagt, was an geplanten Buchungen daran hängt.

    Das Mitziehen passiert hier *nicht* – die Antwort ist eine Vorschau, und
    geschrieben wird erst, was der Dialog als Auswahl zurückschickt. Die alten
    Werte werden vor dem Speichern festgehalten: nur mit ihnen ist zu erkennen,
    welche geplante Buchung von Hand abweicht und darum nicht ungefragt
    überschrieben werden darf.
    """
    wk = db.get(WiederkehrendeBuchung, wk_id)
    if not wk:
        raise HTTPException(404, "Nicht gefunden")

    alt = vorlagen_abgleich.werte_von(wk)
    war_aktiv = wk.aktiv

    for field, val in body.model_dump(exclude_none=True).items():
        setattr(wk, field, val)
    _empfaenger_uebernehmen(db, wk)
    db.commit()
    db.refresh(wk)

    tag = _stichtag(stichtag)
    plan = vorlagen_abgleich.plan(
        db, wk, alt, stichtag=tag, aktiv_aus=bool(war_aktiv and not wk.aktiv)
    )
    return {"vorlage": wk, "mitziehen": plan}


@router.post("/{wk_id}/geplante-vorschau", response_model=WiederkehrendPatchOut)
def geplante_vorschau(
    wk_id: int,
    body: MitziehenVorschau,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    """Dieselbe Vorschau für einen anderen Stichtag, ohne die Vorlage anzufassen.

    Verschiebt man im Dialog das „gilt ab"-Datum, muss der ganze Plan neu
    gerechnet werden: bei geänderten Terminen hängt schon die Paarung am
    Stichtag, ein Filtern der vorhandenen Liste würde die Zuordnung verschieben.
    Die alten Vorlagenwerte kommen dafür aus dem Dialog zurück – gespeichert ist
    die Vorlage längst, in der Datenbank stehen sie also nicht mehr.
    """
    wk = db.get(WiederkehrendeBuchung, wk_id)
    if not wk:
        raise HTTPException(404, "Nicht gefunden")
    plan = vorlagen_abgleich.plan(
        db,
        wk,
        body.alt.model_dump(),
        stichtag=_stichtag(body.stichtag),
        aktiv_aus=body.aktiv_aus,
    )
    return {"vorlage": wk, "mitziehen": plan}


@router.post("/{wk_id}/geplante-anwenden")
def geplante_anwenden(
    wk_id: int,
    body: MitziehenAuswahl,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    """Schreibt die im Dialog angehakten Zeilen."""
    wk = db.get(WiederkehrendeBuchung, wk_id)
    if not wk:
        raise HTTPException(404, "Nicht gefunden")
    return vorlagen_abgleich.anwenden(
        db,
        wk,
        stichtag=_stichtag(body.stichtag),
        felder=body.felder,
        aendern=[(e.buchung_id, e.termin) for e in body.aendern],
        loeschen=body.loeschen,
        neu=body.neu,
    )


def _stichtag(wert: str | None) -> date:
    if not wert:
        return date.today()
    try:
        return date.fromisoformat(wert)
    except ValueError:
        raise HTTPException(400, "Stichtag muss ein Datum im Format JJJJ-MM-TT sein")


@router.delete("/{wk_id}", status_code=204)
def delete_wiederkehrend(wk_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    wk = db.get(WiederkehrendeBuchung, wk_id)
    if not wk:
        raise HTTPException(404, "Nicht gefunden")
    db.delete(wk)
    db.commit()
