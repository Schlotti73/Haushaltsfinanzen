from __future__ import annotations

from datetime import date, datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, field_validator, model_validator


# ── Hilfsbasis ─────────────────────────────────────────────────────────────
class OrmBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ── Benutzer ────────────────────────────────────────────────────────────────
class MenueAnordnung(BaseModel):
    """Eigene Anordnung des Seitenmenues. Gespeichert wird, was der Benutzer
    eingestellt hat; welche Eintraege es gibt, weiss nur das Frontend - es
    gleicht beim Laden ab, also prueft das Backend nur die Form."""
    gruppen: List[str] = []
    eintraege: dict[str, List[str]] = {}
    admin: List[str] = []
    versteckt: List[str] = []


class BenutzerOut(OrmBase):
    id: int
    name: str
    rolle: str
    aktiv: bool
    menue: Optional[dict] = None


class BenutzerCreate(BaseModel):
    name: str
    passwort: str
    rolle: str = "bearbeiter"


class BenutzerUpdate(BaseModel):
    name: Optional[str] = None
    passwort: Optional[str] = None
    rolle: Optional[str] = None
    aktiv: Optional[bool] = None


class LoginRequest(BaseModel):
    name: str
    passwort: str
    # Zweiter Faktor: TOTP-Code oder Wiederherstellungscode
    code: Optional[str] = None


# ── Konten ──────────────────────────────────────────────────────────────────
# Muss mit dem CHECK-Constraint ck_konto_typ in models.py übereinstimmen.
KontoTyp = Literal["giro", "spar", "darlehen", "kredit", "depot"]
# Rechenart innerhalb typ='darlehen'. None wird wie "annuitaet" behandelt (Bestandsdaten).
DarlehenArt = Literal["annuitaet", "endfaellig"]


# Monate zwischen zwei Kontoauszügen; 0 = keiner erwartet.
AuszugRhythmus = Literal[0, 1, 2, 3, 6, 12]


class KontoOut(OrmBase):
    id: int
    name: str
    typ: str
    bank: Optional[str]
    iban: Optional[str]
    bic: Optional[str]
    startsaldo: float
    startdatum: Optional[str]
    aktiv: bool
    sortierung: int
    darlehen_art: Optional[DarlehenArt] = None
    darlehen_betrag: Optional[float] = None
    zinssatz: Optional[float] = None
    effektiver_zinssatz: Optional[float] = None
    tilgungssatz: Optional[float] = None
    rate: Optional[float] = None
    tilgung_start: Optional[str] = None
    vollauszahlung_datum: Optional[str] = None
    zinsbindung_jahre: Optional[int] = None
    laufzeit_monate: Optional[int] = None
    isin: Optional[str] = None
    anteile: Optional[float] = None
    kurs: Optional[float] = None
    kurs_datum: Optional[str] = None
    kontoauszug_rhythmus: int = 0


class KontoCreate(BaseModel):
    name: str
    typ: KontoTyp
    bank: Optional[str] = None
    iban: Optional[str] = None
    bic: Optional[str] = None
    startsaldo: float = 0
    startdatum: Optional[str] = None
    sortierung: int = 0
    darlehen_art: Optional[DarlehenArt] = None
    darlehen_betrag: Optional[float] = None
    zinssatz: Optional[float] = None
    effektiver_zinssatz: Optional[float] = None
    tilgungssatz: Optional[float] = None
    rate: Optional[float] = None
    tilgung_start: Optional[str] = None
    vollauszahlung_datum: Optional[str] = None
    zinsbindung_jahre: Optional[int] = None
    laufzeit_monate: Optional[int] = None
    # Depot (typ='depot'): manuell gepflegt, siehe Konto-Modell
    isin: Optional[str] = None
    anteile: Optional[float] = None
    kurs: Optional[float] = None
    kurs_datum: Optional[str] = None
    kontoauszug_rhythmus: AuszugRhythmus = 0


class KontoUpdate(BaseModel):
    name: Optional[str] = None
    typ: Optional[KontoTyp] = None
    bank: Optional[str] = None
    iban: Optional[str] = None
    bic: Optional[str] = None
    startsaldo: Optional[float] = None
    startdatum: Optional[str] = None
    aktiv: Optional[bool] = None
    sortierung: Optional[int] = None
    darlehen_art: Optional[DarlehenArt] = None
    darlehen_betrag: Optional[float] = None
    zinssatz: Optional[float] = None
    effektiver_zinssatz: Optional[float] = None
    tilgungssatz: Optional[float] = None
    rate: Optional[float] = None
    tilgung_start: Optional[str] = None
    vollauszahlung_datum: Optional[str] = None
    zinsbindung_jahre: Optional[int] = None
    laufzeit_monate: Optional[int] = None
    isin: Optional[str] = None
    anteile: Optional[float] = None
    kurs: Optional[float] = None
    kurs_datum: Optional[str] = None
    kontoauszug_rhythmus: Optional[AuszugRhythmus] = None


class KontoAuszugStatus(BaseModel):
    """Wie aktuell die Kontoauszüge eines Kontos sind, siehe services/auszug_status.py."""

    konto_id: int
    konto: str
    rhythmus: int
    stand: Optional[str] = None          # letzter Auszug bis (auf das Zeitraumende gerundet)
    stand_quelle: Optional[str] = None   # 'archiv' | 'buchung'
    faellig_ab: Optional[str] = None     # ab diesem Tag ist der nächste Auszug überfällig
    status: str = "aus"                  # 'aus' | 'aktuell' | 'ueberfaellig' | 'nie'


# ── Sondertilgungen (Darlehenskonto) ─────────────────────────────────────────
class SondertilgungOut(OrmBase):
    id: int
    konto_id: int
    datum: str
    betrag: float
    notiz: Optional[str]


class SondertilgungCreate(BaseModel):
    datum: str
    betrag: float
    notiz: Optional[str] = None


class SondertilgungUpdate(BaseModel):
    datum: Optional[str] = None
    betrag: Optional[float] = None
    notiz: Optional[str] = None


# ── Kategorien ──────────────────────────────────────────────────────────────
class KategorieOut(OrmBase):
    id: int
    name: str
    art: str
    uebergeordnet_id: Optional[int]
    aktiv: bool


class KategorieMitKindern(KategorieOut):
    kinder: List["KategorieMitKindern"] = []


class KategorieFlach(KategorieOut):
    """Flache Liste in Baum-Reihenfolge, fuer Dropdowns.

    ebene: 0 = oberste Ebene (fuer die Einrueckung im Dropdown).
    pfad:  voller Pfad "Nebenkosten / Musterweg 1 / Strom EG". Nur damit
           sind gleichnamige Kategorien in verschiedenen Zweigen
           unterscheidbar und suchbar.
    """

    ebene: int = 0
    pfad: str = ""


class KategorieCreate(BaseModel):
    name: str
    art: str = "ausgabe"
    uebergeordnet_id: Optional[int] = None


class KategorieUpdate(BaseModel):
    name: Optional[str] = None
    art: Optional[str] = None
    uebergeordnet_id: Optional[int] = None
    aktiv: Optional[bool] = None


# ── Projekte ────────────────────────────────────────────────────────────────
class ProjektOut(OrmBase):
    id: int
    name: str
    typ: str
    budget: Optional[float]
    start_datum: Optional[str]
    ende_datum: Optional[str]
    aktiv: bool
    darlehen_konto_id: Optional[int] = None


class ProjektCreate(BaseModel):
    name: str
    typ: str
    budget: Optional[float] = None
    start_datum: Optional[str] = None
    ende_datum: Optional[str] = None
    darlehen_konto_id: Optional[int] = None


class ProjektUpdate(BaseModel):
    name: Optional[str] = None
    typ: Optional[str] = None
    budget: Optional[float] = None
    start_datum: Optional[str] = None
    ende_datum: Optional[str] = None
    aktiv: Optional[bool] = None
    darlehen_konto_id: Optional[int] = None


# ── Geplante Ausgaben (Projekt-Posten) ───────────────────────────────────────
class GeplanteAusgabeOut(OrmBase):
    id: int
    projekt_id: int
    bezeichnung: str
    betrag: float
    notiz: Optional[str]
    kategorie_id: Optional[int]
    sortierung: int
    erledigt: bool
    darlehen_konto_id: Optional[int] = None


class GeplanteAusgabeCreate(BaseModel):
    bezeichnung: str
    betrag: float
    notiz: Optional[str] = None
    kategorie_id: Optional[int] = None
    sortierung: int = 0
    erledigt: bool = False
    darlehen_konto_id: Optional[int] = None


class GeplanteAusgabeUpdate(BaseModel):
    bezeichnung: Optional[str] = None
    betrag: Optional[float] = None
    notiz: Optional[str] = None
    kategorie_id: Optional[int] = None
    sortierung: Optional[int] = None
    erledigt: Optional[bool] = None
    darlehen_konto_id: Optional[int] = None


class BuchungVerknuepfung(BaseModel):
    """Verknüpft/löst Buchungen mit/von einem geplanten Ausgabenposten."""
    buchung_ids: list[int]


# ── Buchungen ───────────────────────────────────────────────────────────────
class BuchungPositionOut(OrmBase):
    id: int
    kategorie_id: Optional[int]
    betrag: float
    notiz: Optional[str]


class BuchungPositionCreate(BaseModel):
    kategorie_id: Optional[int] = None
    betrag: float
    notiz: Optional[str] = None


class BuchungOut(OrmBase):
    id: int
    konto_id: Optional[int]
    datum: str
    betrag: float
    empfaenger: Optional[str]
    empfaenger_id: Optional[int] = None
    kategorie_id: Optional[int]
    projekt_id: Optional[int]
    notiz: Optional[str]
    verwendungszweck: Optional[str] = None
    status: str
    quelle: str
    import_verwendungszweck: Optional[str] = None
    import_empfaenger: Optional[str] = None
    import_iban: Optional[str] = None
    import_umsatzart: Optional[str] = None
    import_mandatsreferenz: Optional[str] = None
    import_referenz: Optional[str] = None
    erstellt_am: datetime
    ist_transfer: bool = False
    gegenbuchung_id: Optional[int] = None
    verknuepft_mit_id: Optional[int] = None
    verknuepfung_typ: Optional[str] = None
    geplante_ausgabe_id: Optional[int] = None
    hh_abgleich_status: Optional[str] = None
    # Beleg durch einen Kontoauszug – unabhängig von `quelle`, die die Herkunft
    # nennt (eine bestätigte geplante Buchung bleibt "wiederkehrend").
    kontoauszug_id: Optional[int] = None
    import_belegt: bool = False
    auszug_dateiname: Optional[str] = None
    auszug_von: Optional[str] = None
    auszug_bis: Optional[str] = None
    gegenbuchung_konto_id: Optional[int] = None
    positionen: List[BuchungPositionOut] = []
    # Amazon: Bestellnummer aus dem Bankrohtext und die Kurznamen der Artikel,
    # sofern die Bestellung eingelesen ist.
    bestellnummer: Optional[str] = None
    amazon_artikel: List[str] = []
    amazon_teil: Optional[dict] = None


class BuchungCreate(BaseModel):
    konto_id: Optional[int] = None
    datum: str
    betrag: float
    empfaenger: Optional[str] = None
    kategorie_id: Optional[int] = None
    projekt_id: Optional[int] = None
    notiz: Optional[str] = None
    verwendungszweck: Optional[str] = None
    # Von Hand nachtragbar: Verträge ordnen Lastschriften darüber zu, auch
    # bei einer selbst angelegten Buchung.
    import_mandatsreferenz: Optional[str] = None
    status: str = "gebucht"
    quelle: str = "manuell"
    positionen: List[BuchungPositionCreate] = []


class BuchungUpdate(BaseModel):
    konto_id: Optional[int] = None
    datum: Optional[str] = None
    betrag: Optional[float] = None
    empfaenger: Optional[str] = None
    empfaenger_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    projekt_id: Optional[int] = None
    notiz: Optional[str] = None
    verwendungszweck: Optional[str] = None
    import_mandatsreferenz: Optional[str] = None
    status: Optional[str] = None
    positionen: Optional[List[BuchungPositionCreate]] = None


class BuchungFilter(BaseModel):
    konto_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    # Vorgabe: Unterkategorien zaehlen mit. An einem Knoten mit Kindern haengen
    # meist keine Buchungen direkt, der Filter liefe sonst ins Leere.
    nur_diese_kategorie: bool = False
    projekt_id: Optional[int] = None
    status: Optional[str] = None
    quelle: Optional[str] = None
    datum_von: Optional[str] = None
    datum_bis: Optional[str] = None
    suche: Optional[str] = None
    geplant_ab: Optional[str] = None
    seite: int = 1
    pro_seite: int = 50


class BuchungBulkUpdate(BaseModel):
    """Mehrfachaenderung: entweder ueber ids oder ueber die Filterkriterien.

    Mit alle_gefilterten faehrt der Server ueber dieselben Filter wie die Liste,
    statt eine ID-Liste zu erwarten - sonst muesste das Frontend bei tausenden
    Treffern erst alle Seiten laden, und die Auswahl koennte veralten.
    Gesetzt wird nur, was im Request tatsaechlich vorkommt (model_fields_set),
    damit null ein Feld bewusst leeren kann.
    """

    ids: Optional[List[int]] = None
    alle_gefilterten: bool = False
    filter: Optional[BuchungFilter] = None

    kategorie_id: Optional[int] = None
    empfaenger_id: Optional[int] = None
    empfaenger: Optional[str] = None
    status: Optional[str] = None


class BuchungListOut(BaseModel):
    gesamt: int
    summe: float
    seite: int
    pro_seite: int
    items: List[BuchungOut]


# ── Planung ─────────────────────────────────────────────────────────────────
class PlanungOut(OrmBase):
    id: int
    kategorie_id: int
    jahr: int
    betrag_geplant: float


class PlanungCreate(BaseModel):
    kategorie_id: int
    jahr: int
    betrag_geplant: float


# ── DarlehenRaten ────────────────────────────────────────────────────────────
class DarlehenRateOut(OrmBase):
    id: int
    projekt_id: int
    datum: str
    restschuld: Optional[float]
    tilgung: Optional[float]
    zinsen: Optional[float]
    einzahlung: Optional[float]
    zinssatz: Optional[float]


# ── Empfänger ────────────────────────────────────────────────────────────────
class EmpfaengerOut(OrmBase):
    id: int
    name: str
    iban: Optional[str]
    kategorie_id: Optional[int]
    notiz: Optional[str]


class EmpfaengerCreate(BaseModel):
    name: str
    iban: Optional[str] = None
    kategorie_id: Optional[int] = None
    notiz: Optional[str] = None


class EmpfaengerUpdate(BaseModel):
    name: Optional[str] = None
    iban: Optional[str] = None
    kategorie_id: Optional[int] = None
    notiz: Optional[str] = None


# ── Import-Regeln (Phase 16) ─────────────────────────────────────────────────
class ImportRegelOut(OrmBase):
    id: int
    name: str
    stufe: str
    schluesselwoerter: list[str]
    iban_muster: Optional[str]
    empfaenger_id: Optional[int]
    empfaenger_name: Optional[str] = None
    kategorie_id: Optional[int]
    notiz_text: Optional[str]
    aktiv: bool
    notiz: Optional[str]


class ImportRegelCreate(BaseModel):
    name: str
    stufe: str = "haendler"
    schluesselwoerter: list[str] = []
    iban_muster: Optional[str] = None
    empfaenger_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    notiz_text: Optional[str] = None
    aktiv: bool = True
    notiz: Optional[str] = None


class ImportRegelUpdate(BaseModel):
    name: Optional[str] = None
    stufe: Optional[str] = None
    schluesselwoerter: Optional[list[str]] = None
    iban_muster: Optional[str] = None
    empfaenger_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    notiz_text: Optional[str] = None
    aktiv: Optional[bool] = None
    notiz: Optional[str] = None


class BestandslaufAnfrage(BaseModel):
    """Regeln auf bereits importierte Buchungen anwenden."""
    ueberschreiben: bool = False
    anwenden: bool = False   # False = reine Vorschau


class BestandslaufZeile(BaseModel):
    buchung_id: int
    datum: str
    betrag: float
    bank_empfaenger: Optional[str]
    alt_empfaenger: Optional[str]
    neu_empfaenger: Optional[str]
    alt_kategorie_id: Optional[int]
    neu_kategorie_id: Optional[int]
    alt_notiz: Optional[str]
    neu_notiz: Optional[str]
    alt_empfaenger_id: Optional[int] = None
    neu_empfaenger_id: Optional[int] = None
    regel_hinweis: Optional[str]


class BestandslaufErgebnis(BaseModel):
    geprueft: int
    betroffen: int
    geaendert: int
    zeilen: list[BestandslaufZeile]


class RegelImportErgebnis(BaseModel):
    angelegt: int
    aktualisiert: int
    hinweise: list[str]


# ── Geschäfte (Phase 8, Phase 15) ─────────────────────────────────────────────
class MwstKatEintrag(BaseModel):
    """Eine MwSt-Schlüssel→Kategorie-Zuordnung (A/B/1/2 … → Kategorie-ID)."""
    schluessel: str
    kategorie_id: int


class GeschaeftEmpfaengerVorschlag(BaseModel):
    geschaeft_id: int
    geschaeft: str
    empfaenger_id: int
    empfaenger: str
    buchungen: int


class VorschlagEntscheidung(BaseModel):
    empfaenger_id: int
    annehmen: bool


class GeschaeftOut(OrmBase):
    id: int
    name: str
    standard_kategorie_id: Optional[int]
    empfaenger_id: Optional[int]
    aktiv: bool
    # Phase 15: Verknüpftes Kassenzettel-Muster + dessen Artikel-Kategorisierung.
    # Wird beim Serialisieren aus ORM-Objekten (z. B. im Haushaltsbuch-Eintrag)
    # nicht befüllt (Defaults), im Geschäfte-Router aber explizit gesetzt.
    kassenzettel_muster_id: Optional[int] = None
    mwst_kategorie_map: List[MwstKatEintrag] = []


class GeschaeftCreate(BaseModel):
    name: str
    standard_kategorie_id: Optional[int] = None
    empfaenger_id: Optional[int] = None
    mwst_kategorie_map: Optional[List[MwstKatEintrag]] = None


class GeschaeftUpdate(BaseModel):
    name: Optional[str] = None
    standard_kategorie_id: Optional[int] = None
    empfaenger_id: Optional[int] = None
    aktiv: Optional[bool] = None
    mwst_kategorie_map: Optional[List[MwstKatEintrag]] = None


# ── Haushaltsbuch-Einträge (Phase 8) ─────────────────────────────────────────
class _EinzelpreisLeerStattNull(BaseModel):
    """Einzelpreis 0 bei vorhandenem Gesamtpreis heißt „nicht erfasst“.

    Ältere Oberflächen (auch ein nach dem Update nicht neu geladener Browser-Tab)
    speichern 0 statt leer und zeigen beim Öffnen dann 0 statt des Gesamtpreises.
    Beim Lesen bereinigt das den Altbestand, beim Schreiben neue Einträge."""

    @model_validator(mode="after")
    def _einzelpreis_leer(self):
        if self.einzelpreis == 0 and self.gesamtpreis:
            self.einzelpreis = None
        return self


class HaushaltsbuchPositionOut(OrmBase, _EinzelpreisLeerStattNull):
    id: int
    bezeichnung: str
    menge: float
    einzelpreis: Optional[float]
    gesamtpreis: float
    kategorie_id: Optional[int]


class HaushaltsbuchPositionCreate(_EinzelpreisLeerStattNull):
    bezeichnung: str
    menge: float = 1
    einzelpreis: Optional[float] = None
    gesamtpreis: float
    kategorie_id: Optional[int] = None
    # Roh-Text der OCR-Erkennung vor evtl. automatischer Korrektur (nur bei
    # aus der Texterkennung stammenden Positionen gesetzt). Wird beim Speichern
    # mit der endgültigen Bezeichnung verglichen, um Korrekturen zu lernen.
    ocr_bezeichnung: Optional[str] = None


class AbgleichZeile(BaseModel):
    eintrag_id: int
    datum: str
    betrag: float
    bezahlart: str
    geschaeft: Optional[str] = None
    positionen: int = 0
    fotos: int = 0
    notiz: Optional[str] = None
    # eindeutig | mehrdeutig | name_abweichend | betrag_abweichend | kein_treffer
    passung: str
    anzahl: int = 0
    buchung_id: Optional[int] = None
    buchung_datum: Optional[str] = None
    buchung_betrag: Optional[float] = None
    buchung_empfaenger: Optional[str] = None
    buchung_konto_id: Optional[int] = None
    abstand_tage: Optional[int] = None


class AbgleichPaar(BaseModel):
    eintrag_id: int
    buchung_id: int


class AbgleichAuswahl(BaseModel):
    paare: List[AbgleichPaar]


class EintragAusBuchung(BaseModel):
    buchung_id: int
    geschaeft_id: int


class EintraegeAusBuchungen(BaseModel):
    paare: List[EintragAusBuchung]


class HaushaltsbuchListeZeile(BaseModel):
    id: int
    datum: str
    geschaeft_id: Optional[int]
    geschaeft: Optional[str]
    betrag_gesamt: float
    bezahlart: str
    abgleich_status: str
    herkunft: str
    positionen: int
    fotos: int
    notiz: Optional[str]
    treffer: Optional[str] = None


class HaushaltsbuchListeOut(BaseModel):
    gesamt: int
    summe: float
    seite: int
    pro_seite: int
    items: List[HaushaltsbuchListeZeile]


class HaushaltsbuchEintragOut(OrmBase):
    id: int
    datum: str
    geschaeft_id: Optional[int]
    geschaeft: Optional[GeschaeftOut] = None
    betrag_gesamt: float
    bezahlart: str
    konto_id: Optional[int]
    buchung_id: int
    abgleich_status: str
    ocr_status: str
    notiz: Optional[str]
    herkunft: str = "erfasst"
    erstellt_am: datetime
    positionen: List[HaushaltsbuchPositionOut] = []


class HaushaltsbuchEintragCreate(BaseModel):
    datum: str
    geschaeft_id: Optional[int] = None
    geschaeft_name: Optional[str] = None
    betrag_gesamt: float
    bezahlart: str = "bar"
    konto_id: Optional[int] = None
    notiz: Optional[str] = None
    positionen: List[HaushaltsbuchPositionCreate] = []

    @field_validator("bezahlart")
    @classmethod
    def _bezahlart_gueltig(cls, v: str) -> str:
        if v not in ("bar", "karte", "konto"):
            raise ValueError("bezahlart muss 'bar', 'karte' oder 'konto' sein")
        return v


class HaushaltsbuchOcrVorschau(BaseModel):
    rohtext: str
    positionen: List[HaushaltsbuchPositionCreate] = []
    konfidenz: Optional[float] = None
    hinweis: Optional[str] = None
    foto_wiederholen_empfohlen: bool = False
    ocr_variante: Optional[str] = None
    ocr_segmentiert: Optional[bool] = None
    ocr_preiszeilen: Optional[int] = None
    hat_vorschau: bool = False
    # Bereits erfasste Artikel-Bezeichnungen desselben Geschäfts, für die
    # Kombobox-Auswahl beim Korrigieren erkannter Artikel.
    bekannte_artikel: List[str] = []
    # Der bestätigte Zuschnitt stand auf dem Kopf und wurde um 180° nachgedreht.
    zuschnitt_nachgedreht: bool = False
    # Belegsumme des Eintrags, zum Vergleich mit der Summe der erkannten Artikel.
    betrag_gesamt: Optional[float] = None


class HaushaltsbuchEintragUpdate(BaseModel):
    datum: Optional[str] = None
    geschaeft_id: Optional[int] = None
    geschaeft_name: Optional[str] = None
    betrag_gesamt: Optional[float] = None
    bezahlart: Optional[str] = None
    konto_id: Optional[int] = None
    notiz: Optional[str] = None
    positionen: Optional[List[HaushaltsbuchPositionCreate]] = None


# ── WiederkehrendeBuchungen ──────────────────────────────────────────────────
class WiederkehrendOut(OrmBase):
    id: int
    konto_id: Optional[int]
    betrag: float
    empfaenger: Optional[str]
    kategorie_id: Optional[int]
    projekt_id: Optional[int]
    rhythmus: str
    start_datum: str
    end_datum: Optional[str]
    aktiv: bool
    # Die Vorlage als Rate eines Vertrags. 1:n - Strom hat den monatlichen
    # Abschlag und die Jahresabrechnung am selben Vertrag.
    vertrag_id: Optional[int] = None
    empfaenger_id: Optional[int] = None
    # Nur in der Liste gefüllt (GET /wiederkehrend): Termin der letzten schon
    # generierten Buchung, der nächste fällige Termin ab heute und ob für ihn
    # eine Buchung fehlt. Gerechnet, nicht gespeichert - wie überall, wo ein
    # Zustand vom heutigen Tag abhängt.
    geplant_bis: Optional[str] = None
    naechster_termin: Optional[str] = None
    luecke: bool = False


def _vorlagen_datum(wert: Optional[str]) -> Optional[str]:
    """ISO-Datum mit plausiblem Jahr.

    Ein Datumsfeld nimmt beim Tippen gern "0026" statt "2026" an. Die Reihe
    stimmt dann zufällig noch (sie hängt nur an Monat und Tag), aber Liste
    und Hochrechnung zeigen Unsinn - darum hier abweisen.
    """
    if not wert:
        return wert
    try:
        d = date.fromisoformat(wert)
    except ValueError:
        raise ValueError("Datum im Format JJJJ-MM-TT erwartet")
    if not 2000 <= d.year <= 2200:
        raise ValueError(f"Jahr {d.year} ist kein plausibles Jahr (2000 bis 2200)")
    return wert


class WiederkehrendCreate(BaseModel):
    konto_id: Optional[int] = None
    betrag: float
    empfaenger: Optional[str] = None
    empfaenger_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    projekt_id: Optional[int] = None
    rhythmus: str
    start_datum: str
    end_datum: Optional[str] = None
    vertrag_id: Optional[int] = None

    @field_validator("start_datum", "end_datum")
    @classmethod
    def _datum_pruefen(cls, v):
        return _vorlagen_datum(v)


class WiederkehrendUpdate(BaseModel):
    betrag: Optional[float] = None
    empfaenger: Optional[str] = None
    empfaenger_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    projekt_id: Optional[int] = None
    rhythmus: Optional[str] = None
    start_datum: Optional[str] = None
    end_datum: Optional[str] = None
    aktiv: Optional[bool] = None
    vertrag_id: Optional[int] = None

    @field_validator("start_datum", "end_datum")
    @classmethod
    def _datum_pruefen(cls, v):
        return _vorlagen_datum(v)


class MitziehenEintrag(BaseModel):
    """Eine Zeile des Mitzieh-Dialogs: was mit dieser geplanten Buchung geschähe."""

    art: str  # 'aendern' | 'loeschen' | 'neu'
    buchung_id: Optional[int] = None
    termin: Optional[str] = None
    warnung: Optional[str] = None
    # Felder, in denen diese Buchung vom alten Vorlagenwert abweicht - sie ist
    # dann von Hand geaendert worden und kommt mit leerem Haken.
    handarbeit: list[str] = []
    vorgewaehlt: bool = True
    datum_alt: Optional[str] = None
    datum_neu: Optional[str] = None
    betrag_alt: Optional[float] = None
    betrag_neu: Optional[float] = None
    kategorie_alt_id: Optional[int] = None
    kategorie_neu_id: Optional[int] = None
    konto_alt_id: Optional[int] = None
    konto_neu_id: Optional[int] = None
    empfaenger_alt: Optional[str] = None
    empfaenger_neu: Optional[str] = None


class MitziehenAlt(BaseModel):
    """Der Stand der Vorlage *vor* dem Speichern.

    Geht an den Dialog heraus und kommt zurueck, wenn dort der Stichtag
    verschoben wird: ein zweiter Durchlauf braucht dieselben alten Werte, sonst
    faellt die Handarbeits-Erkennung weg. Vertrauen kostet das nicht - welche
    Werte geschrieben werden, entscheidet allein die Vorlage, und jeder Termin
    wird gegen die frisch berechnete Reihe geprueft.
    """

    betrag: Optional[float] = None
    rhythmus: Optional[str] = None
    start_datum: Optional[str] = None
    end_datum: Optional[str] = None
    kategorie_id: Optional[int] = None
    konto_id: Optional[int] = None
    empfaenger: Optional[str] = None
    empfaenger_id: Optional[int] = None


class MitziehenPlan(BaseModel):
    stichtag: str
    # Mitziehbare Namen aus services/vorlagen_abgleich.FELDER.
    felder: list[str] = []
    aktiv_aus: bool = False
    alt: MitziehenAlt = MitziehenAlt()
    eintraege: list[MitziehenEintrag] = []


class MitziehenVorschau(BaseModel):
    stichtag: str
    alt: MitziehenAlt
    aktiv_aus: bool = False


class WiederkehrendPatchOut(BaseModel):
    """Antwort auf PATCH /wiederkehrend/{id}.

    Die Vorschau haengt bewusst an der Antwort des Speicherns und nicht an einem
    eigenen GET: nur hier sind die *alten* Vorlagenwerte noch bekannt, und ohne
    sie liesse sich nicht erkennen, welche geplante Buchung von Hand abweicht.
    """

    vorlage: WiederkehrendOut
    mitziehen: Optional[MitziehenPlan] = None


class MitziehenAuswahlEintrag(BaseModel):
    buchung_id: int
    # Der Termin, den diese Buchung bekommen soll. Wird gegen die frisch
    # berechnete Terminreihe geprueft - der Client kann einschraenken, aber
    # kein Datum erfinden.
    termin: Optional[str] = None


class MitziehenAuswahl(BaseModel):
    stichtag: str
    felder: list[str] = []
    aendern: list[MitziehenAuswahlEintrag] = []
    loeschen: list[int] = []
    neu: list[str] = []


# ── Verträge und laufende Verpflichtungen ───────────────────────────────────
VERTRAGSARTEN = (
    "versicherung", "energie", "telekom", "abo", "kredit", "miete", "abgabe", "sonstiges",
)


def _art_pruefen(v: Optional[str]) -> Optional[str]:
    if v is not None and v not in VERTRAGSARTEN:
        raise ValueError("art muss eine von " + ", ".join(VERTRAGSARTEN) + " sein")
    return v


class VertragBase(BaseModel):
    name: str
    # Feste Liste, siehe VERTRAGSARTEN. "abgabe" = öffentliche Abgabe:
    # Bescheid statt Kündigung, `vertragsnummer` ist das Kassenzeichen.
    art: str = "sonstiges"
    anbieter: Optional[str] = None
    vertragsnummer: Optional[str] = None
    kundennummer: Optional[str] = None
    kategorie_id: Optional[int] = None
    konto_id: Optional[int] = None
    empfaenger_id: Optional[int] = None
    # Kostenstelle: Versicherung, Steuer und Leasing gehoeren zu einem Fahrzeug,
    # Grundsteuer, Abfall oder Strom zu einem Gebaeude - nie zu beiden.
    fahrzeug_id: Optional[int] = None
    gebaeude_id: Optional[int] = None
    mandatsreferenz: Optional[str] = None
    beginn: Optional[str] = None
    laufzeit_bis: Optional[str] = None
    kuendigungsfrist: Optional[int] = None
    kuendigungsfrist_einheit: str = "monate"
    verlaengerung_monate: Optional[int] = None
    bescheid_vom: Optional[str] = None
    # Angaben je Art; welche Schluessel es gibt, sagt frontend/src/data/vertragsarten.js.
    zusatz: Optional[dict] = None
    notiz: Optional[str] = None
    aktiv: bool = True

    @field_validator("art")
    @classmethod
    def _art(cls, v: str) -> str:
        return _art_pruefen(v)

    @field_validator("kuendigungsfrist_einheit")
    @classmethod
    def _einheit(cls, v: str) -> str:
        if v not in ("tage", "wochen", "monate"):
            raise ValueError("kuendigungsfrist_einheit muss tage, wochen oder monate sein")
        return v

    @field_validator("mandatsreferenz")
    @classmethod
    def _referenz(cls, v: Optional[str]) -> Optional[str]:
        # Leerstring wuerde im UNIQUE-Index mit jedem anderen Leerstring kollidieren.
        return (v or "").strip() or None


class VertragCreate(VertragBase):
    pass


class VertragUpdate(BaseModel):
    name: Optional[str] = None
    art: Optional[str] = None
    anbieter: Optional[str] = None
    vertragsnummer: Optional[str] = None
    kundennummer: Optional[str] = None
    kategorie_id: Optional[int] = None
    konto_id: Optional[int] = None
    empfaenger_id: Optional[int] = None
    fahrzeug_id: Optional[int] = None
    gebaeude_id: Optional[int] = None
    mandatsreferenz: Optional[str] = None
    beginn: Optional[str] = None
    laufzeit_bis: Optional[str] = None
    kuendigungsfrist: Optional[int] = None
    kuendigungsfrist_einheit: Optional[str] = None
    verlaengerung_monate: Optional[int] = None
    bescheid_vom: Optional[str] = None
    zusatz: Optional[dict] = None
    gekuendigt_am: Optional[str] = None
    endet_am: Optional[str] = None
    notiz: Optional[str] = None
    aktiv: Optional[bool] = None

    @field_validator("art")
    @classmethod
    def _art(cls, v: Optional[str]) -> Optional[str]:
        return _art_pruefen(v)


class VertragOut(OrmBase, VertragBase):
    id: int
    gekuendigt_am: Optional[str] = None
    endet_am: Optional[str] = None

    # Alles ab hier ist gerechnet, nicht gespeichert - siehe models.Vertrag.
    # `status` ist 'laufend' oder 'gekuendigt', `kuendigen_bis` der naechste
    # Termin (None bei unbefristet oder schon gekuendigt).
    status: str = "laufend"
    kuendigen_bis: Optional[str] = None
    tage_bis_kuendigung: Optional[int] = None
    # Summe der Raten auf ein Jahr gerechnet, und was in den letzten zwoelf
    # Monaten tatsaechlich gebucht wurde.
    soll_jahr: float = 0.0
    ist_12monate: float = 0.0
    raten_anzahl: int = 0
    dokumente_anzahl: int = 0
    kategorie_name: Optional[str] = None
    konto_name: Optional[str] = None
    empfaenger_name: Optional[str] = None
    fahrzeug_name: Optional[str] = None
    gebaeude_name: Optional[str] = None
    # Nur nach dem Speichern: wie viele schon gebuchte Zahlungen ueber die
    # Kundennummer bzw. das Kassenzeichen gerade zugeordnet wurden.
    rueckwirkend_zugeordnet: int = 0


class VertragKandidat(BaseModel):
    """Ein Vertrag, der zu einer noch nicht zugeordneten Buchung passen koennte."""

    vertrag_id: int
    name: str
    anbieter: Optional[str] = None
    # Warum er in Frage kommt: 'mandatsreferenz' (eindeutig) oder
    # 'empfaenger' bzw. 'empfaenger_betrag' (Indiz, es wird gefragt).
    grund: str
    rate: Optional[float] = None
    rhythmus: Optional[str] = None
    gelernte_referenz: Optional[str] = None


class VertragVorschlag(BaseModel):
    """Die Zuordnungsfrage zu einer Buchung.

    `eindeutig` heisst: genau ein Kandidat und er wurde ueber die
    Mandatsreferenz gefunden - dann darf ohne Rueckfrage zugeordnet werden.
    `referenz_lernbar` ist falsch, wenn der Glaeubiger ein
    Zahlungsdienstleister ist (PayPal & Co.): dessen Referenz gehoert keinem
    einzelnen Vertrag und darf nie gelernt werden.
    """

    buchung_id: int
    datum: str
    betrag: float
    empfaenger: Optional[str] = None
    verwendungszweck: Optional[str] = None
    mandatsreferenz: Optional[str] = None
    konto_name: Optional[str] = None
    eindeutig: bool = False
    referenz_lernbar: bool = True
    referenz_sperrgrund: Optional[str] = None
    kandidaten: List[VertragKandidat] = []
    rueckwirkend_anzahl: int = 0


class VertragZuordnen(BaseModel):
    vertrag_id: Optional[int] = None
    referenz_merken: bool = False
    rueckwirkend: bool = False


# ── Gebäude & Verbrauchszahlen ──────────────────────────────────────────────
class GebaeudeBase(BaseModel):
    name: str
    strasse: Optional[str] = None
    plz: Optional[str] = None
    ort: Optional[str] = None
    notiz: Optional[str] = None
    aktiv: bool = True


class GebaeudeCreate(GebaeudeBase):
    pass


class GebaeudeUpdate(BaseModel):
    name: Optional[str] = None
    strasse: Optional[str] = None
    plz: Optional[str] = None
    ort: Optional[str] = None
    notiz: Optional[str] = None
    aktiv: Optional[bool] = None


class GebaeudeOut(OrmBase, GebaeudeBase):
    id: int
    # Nur in der Liste gefuellt: Grundlage fuer die Warnung im Loesch-Dialog.
    zaehler_anzahl: int = 0
    ablesungen_anzahl: int = 0


class ZaehlerBase(BaseModel):
    name: str
    seriennummer: Optional[str] = None
    art: str = "sonstige"
    einheit: str = "kWh"
    richtung: str = "bezug"
    sortierung: int = 0
    aktiv: bool = True
    notiz: Optional[str] = None
    uebergeordneter_zaehler_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    gueltig_ab: Optional[str] = None
    gueltig_bis: Optional[str] = None
    ersetzt_zaehler_id: Optional[int] = None
    # nur bei richtung='einspeisung': Bezugszaehler, mit dem die Kosten verrechnet werden
    gegenzaehler_id: Optional[int] = None


class ZaehlerCreate(ZaehlerBase):
    gebaeude_id: int


class ZaehlerUpdate(BaseModel):
    name: Optional[str] = None
    seriennummer: Optional[str] = None
    art: Optional[str] = None
    einheit: Optional[str] = None
    richtung: Optional[str] = None
    sortierung: Optional[int] = None
    aktiv: Optional[bool] = None
    notiz: Optional[str] = None
    uebergeordneter_zaehler_id: Optional[int] = None
    kategorie_id: Optional[int] = None
    gueltig_ab: Optional[str] = None
    gueltig_bis: Optional[str] = None
    ersetzt_zaehler_id: Optional[int] = None
    gegenzaehler_id: Optional[int] = None


class ZaehlerOut(OrmBase, ZaehlerBase):
    id: int
    gebaeude_id: int


class AblesungCreate(BaseModel):
    zaehler_id: int
    datum: str
    jahr: Optional[int] = None  # aus dem Datum vorbelegt, wenn nicht angegeben
    stand: float
    art: str = "jahr"
    notiz: Optional[str] = None


class AblesungUpdate(BaseModel):
    datum: Optional[str] = None
    jahr: Optional[int] = None
    stand: Optional[float] = None
    art: Optional[str] = None
    notiz: Optional[str] = None


class AblesungOut(OrmBase):
    id: int
    zaehler_id: int
    datum: str
    jahr: int
    stand: float
    art: str
    notiz: Optional[str] = None
    # Das Foto des Zählwerks, wenn eines hängt. Steht hier statt in einer
    # eigenen Abfrage, damit die Tabelle nicht je Zeile einen Aufruf braucht.
    foto_id: Optional[int] = None


class VerbrauchJahr(BaseModel):
    jahr: int
    stand: Optional[float] = None
    verbrauch: Optional[float] = None
    kosten: Optional[float] = None
    preis_je_einheit: Optional[float] = None
    zaehlerwechsel: bool = False


class VerbrauchReihe(BaseModel):
    """Eine Zählerreihe: der Zähler samt seiner Vorgänger als durchgehende Reihe."""

    zaehler_id: int
    name: str
    art: str
    einheit: str
    richtung: str
    kategorie_id: Optional[int] = None
    # Verrechnung Einspeisung <-> Bezug, schon ueber die Zaehlerketten aufgeloest:
    # am Einspeisezaehler die zaehler_id der Bezugsreihe, am Bezugszaehler die
    # Reihen, die in ihn einfliessen. Der Name steht fuers Badge daneben.
    gegenzaehler_id: Optional[int] = None
    verrechnet_mit: List[str] = []
    jahre: List[VerbrauchJahr] = []


class KostenPosten(BaseModel):
    kategorie_id: int
    kategorie: str
    betrag: float


class GebaeudeJahresuebersicht(BaseModel):
    gebaeude_id: int
    jahre: List[int] = []
    reihen: List[VerbrauchReihe] = []
    # Nebenkosten ohne Verbrauchsbezug, je Jahr
    sonstige_kosten: dict[int, List[KostenPosten]] = {}


class ErinnerungEintrag(BaseModel):
    text: str
    zusatz: str = ""
    ziel: str


class Erinnerung(BaseModel):
    """Eine Zeile der Dashboard-Erinnerungen.

    art:    technischer Schluessel, damit das Frontend Zeilen unterscheiden kann
    text:   die Meldung samt Anzahl, fertig formuliert
    zusatz: Begruendung in Kurzform
    ziel:   Route, auf der sich die Sache erledigen laesst
    """

    art: str
    text: str
    zusatz: str = ""
    anzahl: int
    ziel: str
    # Einzelne Posten, wo das Dashboard sie beim Namen nennt (Kontoauszüge).
    eintraege: List[ErinnerungEintrag] = []



class OffeneAblesungen(BaseModel):
    """Eine Zaehlerkette und die Jahre, fuer die ihr die Jahresablesung fehlt."""

    gebaeude_id: int
    gebaeude: str
    zaehler_id: int
    zaehler: str
    jahre: List[int]


class GebaeudeKostenkategorieOut(OrmBase):
    id: int
    gebaeude_id: int
    kategorie_id: int
    sortierung: int


# ── Fahrzeuge als Kostenstelle ──────────────────────────────────────────────
class FahrzeugBase(BaseModel):
    name: str
    kennzeichen: Optional[str] = None
    fahrgestellnummer: Optional[str] = None
    hersteller_modell: Optional[str] = None
    antrieb: str = "benzin"
    erstzulassung: Optional[str] = None
    konto_id: Optional[int] = None
    # Aus: kein Reiter, keine Mengen, kein Verbrauch. Niemand muss an der
    # Zapfsaeule den Kilometerstand abschreiben.
    tankungen_erfassen: bool = False
    notiz: Optional[str] = None
    aktiv: bool = True

    @field_validator("antrieb")
    @classmethod
    def _antrieb(cls, v: str) -> str:
        if v not in ("benzin", "diesel", "elektro", "hybrid", "plugin"):
            raise ValueError("antrieb muss benzin, diesel, elektro, hybrid oder plugin sein")
        return v

    @field_validator("fahrgestellnummer", "kennzeichen")
    @classmethod
    def _blank_zu_none(cls, v: Optional[str]) -> Optional[str]:
        return (v or "").strip() or None


class FahrzeugCreate(FahrzeugBase):
    # Anfangsstand: der erste gespeicherte Stand. Freiwillig - ohne ihn
    # beginnt die Historie mit der ersten Tankung oder Ablesung.
    stand_km: Optional[int] = None
    stand_datum: Optional[str] = None


class FahrzeugUpdate(BaseModel):
    name: Optional[str] = None
    kennzeichen: Optional[str] = None
    fahrgestellnummer: Optional[str] = None
    hersteller_modell: Optional[str] = None
    antrieb: Optional[str] = None
    erstzulassung: Optional[str] = None
    konto_id: Optional[int] = None
    tankungen_erfassen: Optional[bool] = None
    notiz: Optional[str] = None
    aktiv: Optional[bool] = None


class FahrzeugOut(OrmBase, FahrzeugBase):
    id: int

    # Alles ab hier ist gerechnet, nicht gespeichert - siehe models.Fahrzeug.
    stand_km: Optional[int] = None
    stand_datum: Optional[str] = None
    fahrleistung_jahr: Optional[int] = None
    kosten_jahr: float = 0.0
    je_km: Optional[float] = None
    verbrauch: Optional[float] = None
    verbrauch_einheit: Optional[str] = None
    naechster_termin: Optional[str] = None
    naechster_termin_name: Optional[str] = None
    konto_name: Optional[str] = None
    dokumente_anzahl: int = 0


class FahrzeugStandCreate(BaseModel):
    datum: str
    km: int
    jahr: Optional[int] = None
    art: str = "jahr"
    notiz: Optional[str] = None

    @field_validator("art")
    @classmethod
    def _art(cls, v: str) -> str:
        if v not in ("jahr", "zwischen"):
            raise ValueError("art muss jahr oder zwischen sein")
        return v


class FahrzeugStandOut(OrmBase):
    id: int
    fahrzeug_id: int
    datum: str
    jahr: int
    km: int
    art: str
    notiz: Optional[str] = None


class FahrzeugTankungCreate(BaseModel):
    datum: str
    km: int
    menge: float
    einheit: str = "liter"
    voll: bool = True
    betrag: Optional[float] = None
    buchung_id: Optional[int] = None
    notiz: Optional[str] = None

    @field_validator("einheit")
    @classmethod
    def _einheit(cls, v: str) -> str:
        if v not in ("liter", "kwh"):
            raise ValueError("einheit muss liter oder kwh sein")
        return v

    # Der Betrag einer Tankung ist, was sie gekostet hat. Aus einer Buchung
    # kommt er ohnehin als abs(), und ein Preis von -1,75 EUR je Liter ist
    # keine Aussage - deshalb hier derselbe Stand, egal woher der Wert kommt.
    @field_validator("betrag")
    @classmethod
    def _betrag(cls, v: Optional[float]) -> Optional[float]:
        return abs(v) if v is not None else None


class FahrzeugTankungUpdate(BaseModel):
    datum: Optional[str] = None
    km: Optional[int] = None
    menge: Optional[float] = None
    einheit: Optional[str] = None
    voll: Optional[bool] = None
    betrag: Optional[float] = None
    buchung_id: Optional[int] = None
    notiz: Optional[str] = None

    @field_validator("betrag")
    @classmethod
    def _betrag(cls, v: Optional[float]) -> Optional[float]:
        return abs(v) if v is not None else None


class FahrzeugTankungOut(OrmBase):
    id: int
    fahrzeug_id: int
    datum: str
    km: int
    menge: float
    einheit: str
    voll: bool
    betrag: Optional[float] = None
    buchung_id: Optional[int] = None
    notiz: Optional[str] = None

    # Gerechnet: gefahrene Kilometer als Differenz zum vorigen Stand und der
    # Verbrauch, den es nur zwischen zwei Volltankungen gibt.
    gefahren: Optional[int] = None
    verbrauch: Optional[float] = None
    preis_je_einheit: Optional[float] = None
    buchung_empfaenger: Optional[str] = None


class FahrzeugKostenkategorieOut(OrmBase):
    id: int
    fahrzeug_id: int
    kategorie_id: int
    sortierung: int
    kategorie_name: Optional[str] = None
    folgejahr_ab_monat: Optional[int] = None


class FahrzeugKostenkategorieUpdate(BaseModel):
    folgejahr_ab_monat: Optional[Literal[7, 8, 9, 10, 11, 12]] = None


class FahrzeugVerschoben(BaseModel):
    """Eine Buchung, die die Folgejahr-Regel in ein anderes Kostenjahr legt."""

    buchung_id: int
    datum: str
    betrag: float
    kategorie: Optional[str] = None
    jahr: int


class FahrzeugTerminCreate(BaseModel):
    name: str
    intervall_monate: Optional[int] = None
    intervall_km: Optional[int] = None
    notiz: Optional[str] = None
    aktiv: bool = True
    # Erstanlage: die letzte Durchfuehrung, aus der sich der erste Termin
    # ergibt. Wird als Erledigung gespeichert, nicht als Spalte.
    zuletzt_am: Optional[str] = None
    zuletzt_km: Optional[int] = None


class FahrzeugTerminUpdate(BaseModel):
    name: Optional[str] = None
    intervall_monate: Optional[int] = None
    intervall_km: Optional[int] = None
    notiz: Optional[str] = None
    aktiv: Optional[bool] = None


class FahrzeugErledigungCreate(BaseModel):
    datum: str
    km: Optional[int] = None
    buchung_id: Optional[int] = None
    notiz: Optional[str] = None


class FahrzeugErledigungOut(OrmBase):
    id: int
    termin_id: int
    datum: str
    km: Optional[int] = None
    buchung_id: Optional[int] = None
    notiz: Optional[str] = None
    termin_name: Optional[str] = None
    kosten: Optional[float] = None


class FahrzeugTerminOut(OrmBase):
    id: int
    fahrzeug_id: int
    name: str
    intervall_monate: Optional[int] = None
    intervall_km: Optional[int] = None
    notiz: Optional[str] = None
    aktiv: bool

    # Gerechnet: aus Intervall, letzter Durchfuehrung und Fahrleistung.
    zuletzt_am: Optional[str] = None
    zuletzt_km: Optional[int] = None
    faellig_am: Optional[str] = None
    faellig_km: Optional[int] = None
    rest_tage: Optional[int] = None
    rest_km: Optional[int] = None
    # Voraussichtlicher Monat, wenn nur ein Kilometer-Intervall gilt (YYYY-MM).
    prognose_monat: Optional[str] = None
    ueberfaellig: bool = False
    erledigungen: List[FahrzeugErledigungOut] = []


class FahrzeugJahresreihe(BaseModel):
    """Eine Zeile der Jahrestabelle: eine Kostenart ueber alle Jahre."""

    name: str
    kategorie_id: Optional[int] = None
    betraege: List[float] = []


class FahrzeugVertragZeile(BaseModel):
    vertrag_id: int
    name: str
    anbieter: Optional[str] = None
    soll_jahr: float = 0.0
    kuendigen_bis: Optional[str] = None
    status: str = "laufend"


class FahrzeugUebersicht(BaseModel):
    """Die Jahrestabelle des Fahrzeugs: Kosten, Fahrleistung, Kosten je Kilometer.

    Alles gerechnet. Die Jahre sind die Vereinigung aus Kosten- und
    Ablesejahren: eine Reparaturrechnung im Jahr ohne Stand ist eine echte
    Kostenposition und darf nicht daran scheitern.
    """

    jahre: List[int] = []
    kostenarten: List[FahrzeugJahresreihe] = []
    summe: List[float] = []
    fahrleistung: List[Optional[int]] = []
    je_km: List[Optional[float]] = []
    verbrauch: List[Optional[float]] = []
    verbrauch_einheit: Optional[str] = None
    vertraege: List[FahrzeugVertragZeile] = []
    # Abgleich Kraftstoff: Buchungen der Kategorien gegen die erfassten
    # Tankungen des laufenden Jahres.
    kraftstoff_buchungen: Optional[float] = None
    kraftstoff_tankungen: Optional[float] = None
    kraftstoff_offen_anzahl: int = 0
    # Buchungen, die die Folgejahr-Regel in ein anderes Kostenjahr legt.
    verschoben: List[FahrzeugVerschoben] = []
