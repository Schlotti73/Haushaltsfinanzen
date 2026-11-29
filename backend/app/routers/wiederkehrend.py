from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.database import get_db
from app.models import WiederkehrendeBuchung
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
    return q.order_by(WiederkehrendeBuchung.empfaenger).all()


@router.get("/{wk_id}", response_model=WiederkehrendOut)
def get_wiederkehrend(wk_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    wk = db.get(WiederkehrendeBuchung, wk_id)
    if not wk:
        raise HTTPException(404, "Nicht gefunden")
    return wk


@router.post("", response_model=WiederkehrendOut, status_code=201)
def create_wiederkehrend(body: WiederkehrendCreate, db: Session = Depends(get_db), _=Depends(require_admin)):
    wk = WiederkehrendeBuchung(**body.model_dump())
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
