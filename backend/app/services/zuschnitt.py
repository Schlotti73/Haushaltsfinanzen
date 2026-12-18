"""Zuschnitt von Belegfotos: nur der Zettel, ohne Tischplatte.

Ablauf (Hilfe: Haushaltsbuch, Abschnitt „Kassenzettel zuschneiden“):

1. Direkt nach der Aufnahme schickt der Browser eine verkleinerte Kopie an
   `vorschlag()`. Die Ecken kommen aus derselben Erkennung, die auch die
   Texterkennung nutzt (`ocr.preprocess.finde_ecken`). Findet sie keinen
   Zettel, gibt es einen eingerückten Rahmen über das ganze Foto.
2. Der Benutzer korrigiert und bestätigt; `vorschau_jpeg()` zeigt ihm das
   entzerrte Ergebnis.
3. Beim Hochladen (oder später aus der Galerie) wird der Zuschnitt am Beleg
   gespeichert und `erzeuge()` legt die abgeleitete Datei an. Das Original
   bleibt unverändert, damit sich ein falscher Zuschnitt immer reparieren lässt.

Die Ecken sind relativ (0..1) zum Bild. Der Browser schreibt das Foto vor dem
Hochladen selbst neu (EXIF-Drehung angewandt, verkleinert), deshalb meinen
Browser und Server mit denselben Anteilen dieselbe Stelle – auch wenn der
Server das Original beim Speichern noch einmal verkleinert.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import HTTPException

from app.config import settings

try:
    import cv2
    import numpy as np

    from app.services.ocr.preprocess import entzerre, finde_ecken
except ImportError:  # pragma: no cover
    cv2 = None  # type: ignore
    np = None  # type: ignore

# Kein Zettel erkannt: Rahmen so weit eingerückt, dass alle vier Griffe frei
# greifbar sind, ohne am Bildrand zu kleben.
_EINZUG = 0.06
_DREHUNGEN = (0, 90, 180, 270)
# Der Zuschnitt ist kleiner als das Original; dieselbe Kante wie beim Upload
# (routers/belege.BILD_MAX_KANTE) genügt für Anzeige und Zoom.
_MAX_KANTE = 2000
_QUALITAET = 85
_VORSCHAU_KANTE = 900


def verfuegbar() -> bool:
    return cv2 is not None


def _pruefe_verfuegbar() -> None:
    if cv2 is None:
        raise HTTPException(503, "Zuschneiden braucht OpenCV, das auf diesem Server fehlt")


def lies_bild(daten: bytes):
    _pruefe_verfuegbar()
    bild = cv2.imdecode(np.frombuffer(daten, dtype=np.uint8), cv2.IMREAD_COLOR)
    if bild is None:
        raise HTTPException(400, "Das Bild konnte nicht gelesen werden")
    return bild


def pruefe(zuschnitt) -> Optional[dict]:
    """Bringt einen Zuschnitt aus dem Browser in die gespeicherte Form, oder 400."""
    if zuschnitt is None:
        return None
    try:
        ecken = [[float(x), float(y)] for x, y in zuschnitt["ecken"]]
        drehung = int(zuschnitt.get("drehung", 0))
    except (KeyError, TypeError, ValueError):
        raise HTTPException(400, "Zuschnitt ungültig: vier Ecken [x, y] erwartet")
    if len(ecken) != 4 or not all(0 <= v <= 1 for p in ecken for v in p):
        raise HTTPException(400, "Zuschnitt ungültig: vier Ecken mit Werten zwischen 0 und 1 erwartet")
    if drehung not in _DREHUNGEN:
        raise HTTPException(400, "Zuschnitt ungültig: Drehung 0, 90, 180 oder 270")
    # Eine zu einem Strich oder Punkt zusammengeschobene Auswahl ergibt kein Bild.
    flaeche = 0.5 * abs(sum(
        ecken[i][0] * ecken[(i + 1) % 4][1] - ecken[(i + 1) % 4][0] * ecken[i][1] for i in range(4)
    ))
    if flaeche < 0.01:
        raise HTTPException(400, "Zuschnitt zu klein")
    return {
        "ecken": [[round(x, 4), round(y, 4)] for x, y in ecken],
        "drehung": drehung,
        "von_hand_gedreht": bool(zuschnitt.get("von_hand_gedreht", False)),
    }


def ecken_px(zuschnitt: dict, bild) -> "np.ndarray":
    h, w = bild.shape[:2]
    return np.array([[x * (w - 1), y * (h - 1)] for x, y in zuschnitt["ecken"]], dtype="float32")


def vorschlag(bild) -> dict:
    """Vorgeschlagene Ecken (relativ) für den Zuschneide-Dialog."""
    h, w = bild.shape[:2]
    gefunden = finde_ecken(bild)
    if gefunden is None:
        e = _EINZUG
        return {"ecken": [[e, e], [1 - e, e], [1 - e, 1 - e], [e, 1 - e]], "drehung": 0, "erkannt": False}
    tl, tr, br, bl = gefunden
    breite = max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl))
    hoehe = max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr))
    ecken = [[float(np.clip(x / (w - 1), 0, 1)), float(np.clip(y / (h - 1), 0, 1))] for x, y in gefunden]
    # Kassenzettel sind hochkant: ein quer liegender wird als Vorgabe aufgerichtet.
    return {"ecken": [[round(x, 4), round(y, 4)] for x, y in ecken], "drehung": 90 if breite > hoehe else 0, "erkannt": True}


def _ausschnitt(bild, zuschnitt: dict):
    return entzerre(bild, ecken_px(zuschnitt, bild), zuschnitt["drehung"])


def _verkleinert(bild, kante: int):
    h, w = bild.shape[:2]
    if max(h, w) <= kante:
        return bild
    s = kante / max(h, w)
    return cv2.resize(bild, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)


def vorschau_jpeg(bild, zuschnitt: dict) -> bytes:
    """Kleines entzerrtes Bild für den Dialog – nichts wird gespeichert."""
    ok, daten = cv2.imencode(
        ".jpg", _verkleinert(_ausschnitt(bild, zuschnitt), _VORSCHAU_KANTE), [cv2.IMWRITE_JPEG_QUALITY, 80]
    )
    if not ok:
        raise HTTPException(500, "Vorschau konnte nicht erzeugt werden")
    return daten.tobytes()


def datei(dateipfad: str) -> Path:
    """Pfad der abgeleiteten Datei neben dem Original (`<name>.zuschnitt.jpg`)."""
    original = settings.belege_dir / dateipfad
    return original.with_name(f"{original.stem}.zuschnitt.jpg")


def erzeuge(dateipfad: str, zuschnitt: Optional[dict]) -> None:
    """Legt die abgeleitete Datei an – oder entfernt sie, wenn zuschnitt None ist."""
    ziel = datei(dateipfad)
    if zuschnitt is None:
        ziel.unlink(missing_ok=True)
        return
    _pruefe_verfuegbar()
    bild = cv2.imread(str(settings.belege_dir / dateipfad), cv2.IMREAD_COLOR)
    if bild is None:
        raise HTTPException(400, "Zuschneiden geht nur bei Fotos (JPEG, PNG, WebP)")
    ok, daten = cv2.imencode(
        ".jpg", _verkleinert(_ausschnitt(bild, zuschnitt), _MAX_KANTE), [cv2.IMWRITE_JPEG_QUALITY, _QUALITAET]
    )
    if not ok:
        raise HTTPException(500, "Zuschnitt konnte nicht gespeichert werden")
    ziel.write_bytes(daten.tobytes())
