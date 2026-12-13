"""Erinnerungen fuer das Dashboard.

Alles wird bei jedem Abruf aus den vorhandenen Daten berechnet und nichts
gespeichert: eine Erinnerung verschwindet genau dann, wenn ihre Ursache weg
ist. Damit kann kein einzelner Posten stillgelegt werden und trotzdem offen
bleiben - der Preis dafuer ist, dass sich eine Erinnerung nicht zurueckstellen
laesst.

Abschalten laesst sich dagegen eine ganze *Art*, je Datenbank in den
Einstellungen. Das ist etwas anderes als Zurueckstellen: es ist eine Aussage
darueber, dass diese Sorte Hinweis in dieser Installation nicht erwuenscht
ist, und sie gilt, bis sie zurueckgenommen wird. Eine abgeschaltete Art wird
gar nicht erst berechnet - das spart die Abfragen und haelt den Zaehler in der
Dashboard-Karte ehrlich.

Jede Art liefert hoechstens eine Zeile mit einer Anzahl. Die Einzelheiten
gehoeren auf die Zielseite, sonst waechst die Dashboard-Karte mit jedem
vergessenen Posten.
"""

from __future__ import annotations

from datetime import date
from typing import List

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Buchung, Konto, WiederkehrendeBuchung
from app.routers.gebaeude import sammle_offene_ablesungen
from app.routers.fahrzeuge import sammle_offene_staende, sammle_termine
from app.routers.vertraege import sammle_fristen, sammle_preisgarantien
from app.schemas import Erinnerung, ErinnerungEintrag
from app.services import auszug_status
from app.services import einstellungen as einst

router = APIRouter(prefix="/erinnerungen", tags=["erinnerungen"])


def _ablesungen(db: Session) -> Erinnerung | None:
    offen = sammle_offene_ablesungen(db)
    if not offen:
        return None
    jahre = sum(len(o.jahre) for o in offen)
    return Erinnerung(
        art="ablesungen",
        text=("Eine Jahresablesung fehlt" if jahre == 1
              else f"{jahre} Jahresablesungen fehlen"),
        zusatz=("bei einem Zähler" if len(offen) == 1
                else f"bei {len(offen)} Zählern"),
        anzahl=jahre,
        ziel="/gebaeude",
    )


def _import_faellig(db: Session, heute: date) -> Erinnerung | None:
    """Konten, deren nächster Kontoauszug nach ihrem Rhythmus überfällig ist.

    Die Regel steht in services/auszug_status.py. Die Konten werden beim
    Namen genannt (bis zu fünf), jedes mit einem Link auf den Import, in dem
    es vorgewählt ist.
    """
    rueckstaendig = [s for s in auszug_status.status_je_konto(db, heute)
                     if s.status in ("ueberfaellig", "nie")]
    if not rueckstaendig:
        return None
    eintraege = []
    for s in rueckstaendig:
        if s.status == "nie":
            zusatz = "noch nie importiert"
        else:
            tage = (heute - date.fromisoformat(s.faellig_ab)).days
            seit = "ab heute fällig" if tage == 0 else (
                "seit 1 Tag fällig" if tage == 1 else f"seit {tage} Tagen fällig")
            zusatz = f"letzter Auszug bis {_de(s.stand)} · {seit}"
        eintraege.append(ErinnerungEintrag(text=s.konto, zusatz=zusatz, ziel=f"/import?konto={s.konto_id}"))
    return Erinnerung(
        art="import",
        text=("Ein Konto wartet auf den Kontoauszug" if len(rueckstaendig) == 1
              else f"{len(rueckstaendig)} Konten warten auf den Kontoauszug"),
        zusatz="",
        anzahl=len(rueckstaendig),
        ziel="/konten",
        eintraege=eintraege,
    )


def _de(iso: str) -> str:
    return f"{iso[8:10]}.{iso[5:7]}.{iso[:4]}"


def _vorlauf(db: Session, heute: date) -> Erinnerung | None:
    """Vorlagen, deren geplante Buchungen nicht weit genug in die Zukunft reichen."""
    monate = einst.erinnerung_vorlauf_monate(db)
    horizont = (heute + relativedelta(months=monate)).isoformat()

    letzter_termin = dict(
        db.query(Buchung.wiederkehrend_id, func.max(Buchung.datum))
        .filter(Buchung.wiederkehrend_id.isnot(None))
        .group_by(Buchung.wiederkehrend_id)
        .all()
    )

    knapp = 0
    for wb in db.query(WiederkehrendeBuchung).filter(WiederkehrendeBuchung.aktiv == True).all():
        # Laeuft die Vorlage vor dem Horizont aus, ist nichts nachzuziehen.
        if wb.end_datum and wb.end_datum < horizont:
            continue
        if (letzter_termin.get(wb.id) or "") < horizont:
            knapp += 1
    if not knapp:
        return None
    return Erinnerung(
        art="vorlauf",
        text=("Eine wiederkehrende Buchung ist nicht weit genug geplant" if knapp == 1
              else f"{knapp} wiederkehrende Buchungen sind nicht weit genug geplant"),
        zusatz=f"weniger als {monate} Monate im Voraus",
        anzahl=knapp,
        ziel="/wiederkehrend",
    )


def _ueberfaellig(db: Session, heute: date) -> Erinnerung | None:
    """Geplante Buchungen, deren Termin vorbei ist.

    Entweder sind sie tatsaechlich gelaufen und nur nicht abgeglichen, oder die
    Vorlage dahinter ist tot. Beides faellt sonst nie auf, weil der Blick nach
    vorn geht.
    """
    anzahl = (
        db.query(Buchung)
        .filter(Buchung.status == "geplant", Buchung.datum < heute.isoformat())
        .count()
    )
    if not anzahl:
        return None
    return Erinnerung(
        art="ueberfaellig",
        text=("Eine geplante Buchung ist überfällig" if anzahl == 1
              else f"{anzahl} geplante Buchungen sind überfällig"),
        zusatz="Termin liegt in der Vergangenheit",
        anzahl=anzahl,
        # Eigener Filterwert statt "geplant bis gestern": die Buchungsliste
        # rechnet "überfällig" selbst aus (status geplant, Datum vor heute), und
        # dieser Link muss nicht wissen, wie.
        ziel="/buchungen?status=ueberfaellig",
    )


def _kuendigungen(db: Session, heute: date) -> Erinnerung | None:
    """Vertraege, deren Kuendigungstermin naeherrueckt.

    Die einzige Erinnerung, bei der das Versaeumnis Geld kostet statt nur
    Ordnung: ist der Termin vorbei, laeuft der Vertrag eine weitere Periode.
    Der Termin selbst ist gerechnet, nicht gespeichert - siehe
    `routers/vertraege.kuendigungstermin`.
    """
    tage = einst.erinnerung_kuendigung_tage(db)
    treffer = sammle_fristen(db, heute, tage)
    if not treffer:
        return None
    naechster = treffer[0]
    return Erinnerung(
        art="kuendigung",
        text=("Ein Vertrag kann bald nicht mehr gekündigt werden" if len(treffer) == 1
              else f"{len(treffer)} Verträge können bald nicht mehr gekündigt werden"),
        # Beim naechsten Termin die Tage, sonst waere die Zeile bei mehreren
        # Vertraegen nur eine Zahl ohne Dringlichkeit.
        zusatz=(f"{naechster[0].name}: noch {(naechster[1] - heute).days} Tage"
                if len(treffer) == 1
                else f"frühester Termin {naechster[1]} ({naechster[0].name})"),
        anzahl=len(treffer),
        ziel="/vertraege",
    )


def _preisgarantien(db: Session, heute: date) -> Erinnerung | None:
    """Energievertraege, deren Preisgarantie bald endet.

    Haengt am Schalter der Kuendigungs-Erinnerung und an ihrem Vorlauf: beides
    sagt "jetzt waere der Moment, den Vertrag anzusehen".
    """
    tage = einst.erinnerung_kuendigung_tage(db)
    treffer = sammle_preisgarantien(db, heute, tage)
    if not treffer:
        return None
    naechster = treffer[0]
    return Erinnerung(
        art="preisgarantie",
        text=("Bei einem Vertrag endet die Preisgarantie" if len(treffer) == 1
              else f"Bei {len(treffer)} Verträgen endet die Preisgarantie"),
        zusatz=(f"{naechster[0].name}: bis {_de(naechster[1].isoformat())}"
                if len(treffer) == 1
                else f"früheste am {_de(naechster[1].isoformat())} ({naechster[0].name})"),
        anzahl=len(treffer),
        ziel="/vertraege",
    )


def _fahrzeugtermine(db: Session, heute: date) -> Erinnerung | None:
    """Fahrzeugtermine, die nach Datum oder nach Kilometern naeherruecken.

    Zwei Vorlaeufe, weil ein Termin zwei Maßstaebe hat: die HU laeuft nach
    Datum ab, der Zahnriemen nach Kilometern. Gemahnt wird, was zuerst
    erreicht wird - der Kilometerstand gerechnet aus dem letzten Stand und der
    Fahrleistung der letzten zwoelf Monate.
    """
    treffer = sammle_termine(
        db, heute, einst.erinnerung_fahrzeug_tage(db), einst.erinnerung_fahrzeug_km(db)
    )
    if not treffer:
        return None
    fahrzeug, termin, lage = treffer[0]
    if lage["rest_tage"] is not None and (
        lage["rest_km"] is None or lage["rest_tage"] <= 0 or lage["rest_km"] > lage["rest_tage"]
    ):
        naeher = f"noch {lage['rest_tage']} Tage"
    else:
        naeher = f"noch {lage['rest_km']} km"
    if lage["ueberfaellig"]:
        naeher = "überfällig"
    return Erinnerung(
        art="fahrzeug_termin",
        text=("Ein Fahrzeugtermin steht an" if len(treffer) == 1
              else f"{len(treffer)} Fahrzeugtermine stehen an"),
        zusatz=f"{fahrzeug.name} · {termin.name}: {naeher}",
        anzahl=len(treffer),
        ziel="/fahrzeuge",
    )


def _kmstaende(db: Session, heute: date) -> Erinnerung | None:
    """Fehlende Kilometerstaende zum 31.12.

    Dieselbe Rolle wie die Jahresablesung am Zaehler: ohne den Stand zum
    Jahresende ist die Fahrleistung des Jahres zu kurz gerechnet und die
    Kosten je Kilometer damit zu hoch.
    """
    offen = sammle_offene_staende(db, heute)
    if not offen:
        return None
    jahre = sum(len(fehlend) for _f, fehlend in offen)
    return Erinnerung(
        art="kmstand",
        text=("Ein Kilometerstand zum Jahresende fehlt" if jahre == 1
              else f"{jahre} Kilometerstände zum Jahresende fehlen"),
        zusatz=(f"bei {offen[0][0].name}" if len(offen) == 1
                else f"bei {len(offen)} Fahrzeugen"),
        anzahl=jahre,
        ziel="/fahrzeuge",
    )


@router.get("", response_model=List[Erinnerung])
def list_erinnerungen(db: Session = Depends(get_db), _=Depends(get_current_user)):
    heute = date.today()
    # Die Schalter stehen vor dem Aufruf, nicht dahinter: eine abgeschaltete
    # Art soll ihre Abfragen gar nicht erst absetzen.
    arten = []
    if einst.erinnerung_ablesungen_an(db):
        arten.append(_ablesungen(db))
    if einst.erinnerung_import_an(db):
        arten.append(_import_faellig(db, heute))
    if einst.erinnerung_vorlauf_an(db):
        arten.append(_vorlauf(db, heute))
    if einst.erinnerung_ueberfaellig_an(db):
        arten.append(_ueberfaellig(db, heute))
    if einst.erinnerung_kuendigung_an(db):
        arten.append(_kuendigungen(db, heute))
        arten.append(_preisgarantien(db, heute))
    if einst.erinnerung_fahrzeug_an(db):
        arten.append(_fahrzeugtermine(db, heute))
    if einst.erinnerung_kmstand_an(db):
        arten.append(_kmstaende(db, heute))
    return [e for e in arten if e is not None]
