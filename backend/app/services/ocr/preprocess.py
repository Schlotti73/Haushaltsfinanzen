"""Bildverbesserung für Kassenzettel-OCR (Phasen 11 + 14) – klassische CV, keine KI.

Reale Belegfotos scheitern an Tesseract, weil der Bon klein, schräg, perspektivisch
verzerrt und schwach beleuchtet im Bild liegt. Diese Pipeline erzeugt mehrere
Verbesserungs-Varianten und wählt automatisch die mit dem besten OCR-Ergebnis
(„bis bestes OCR-Ergebnis da ist"):

1. Beleg-Segmentierung: heller Bon auf dunklem Grund → größter heller Blob →
   Viereck aus der konvexen Hülle (sonst rotiertes Rechteck) → perspektivische
   Entzerrung (warpPerspective). Hat der Benutzer den Zuschnitt bestätigt,
   ersetzen seine Ecken die Segmentierung (siehe services/zuschnitt.py).
2. Schräglauf-Korrektur (Deskew) per minAreaRect.
3. Binarisierungs-/Graustufen-Varianten + 0°/180°-Orientierung.
4. Jede Variante wird per Tesseract bewertet (erkannte Preiszeilen, dann
   mittlere Konfidenz); die beste gewinnt.

Phase 14 – erweiterte Varianten für das Ganzbild:
- CLAHE (Kontrastlimitierte adaptive Histogramm-Egalisierung): hebt Text bei
  ungleichmäßiger Beleuchtung hervor (z.B. Handy-Blitz nur auf einer Seite).
- Schatten-Entfernung: dividiert Bild durch dilated Hintergrundmodell → entfernt
  Beleuchtungsgradienten quer über den Bon.
- Unsharp Masking: verstärkt feine Kanten – hilft bei leicht unscharfen Fotos.
Die drei neuen Varianten werden nur auf das Ganzbild angewendet; der Warp-Pfad
(Perspektivkorrektur) nutzt weiterhin die Basis-Varianten.

Empirisch (siehe Tuning): Handyfoto 0 → 9 Preiszeilen, Scans unverändert gut.

Benötigt OpenCV (opencv-python-headless). Ist es nicht installiert oder lässt
sich das Bild nicht laden (z.B. PDF), wird über `cv2 is None` sauber auf die
einfache Direkt-OCR zurückgefallen.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import numpy as np
import pytesseract

# Setzt tesseract_cmd und TESSDATA_PREFIX - siehe dort, warum der
# Sprachdaten-Ordner nicht als --tessdata-dir mitgegeben wird.
from app.services.ocr.tess import KONFIGURATION
# Preiszeile als Qualitätsmaß: dasselbe Muster wie im Parser, sonst gewinnt eine
# Variante, deren Zeilen er verwirft.
from app.services.ocr.parser import PREIS as _PREIS

try:  # OpenCV ist optional – ohne es greift der Direkt-OCR-Fallback
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None  # type: ignore

# Auflösung, bei der Thermobelege am zuverlässigsten erkannt werden (Tuning-Ergebnis).
_ZIELBREITE = 1000


@dataclass
class OcrErgebnis:
    rohtext: str
    konfidenz: Optional[float]
    variante: str            # gewählte Verbesserungs-Variante (Diagnose)
    preiszeilen: int         # erkannte Preiszeilen in der Gewinner-Variante
    segmentiert: bool        # wurde ein Beleg aus dem Hintergrund freigestellt?
    # Gewann der freigestellte Beleg um 180° gedreht? Mit bestätigtem Zuschnitt
    # heißt das: der Zettel steht im Zuschnitt auf dem Kopf.
    gewendet: bool = False


def _tess_config(sprache: str) -> str:
    return KONFIGURATION


def _ocr(img: np.ndarray, sprache: str) -> tuple[str, float, int]:
    """Ein Tesseract-Lauf: liefert (Text, mittlere Konfidenz, Preiszeilen).

    Text wird aus `image_to_data` rekonstruiert – so genügt EIN Tesseract-Aufruf
    pro Variante (statt image_to_data + image_to_string)."""
    data = pytesseract.image_to_data(
        img, lang=sprache, config=_tess_config(sprache), output_type=pytesseract.Output.DICT
    )
    confs = [float(c) for c in data["conf"] if c not in ("", "-1") and float(c) >= 0]
    konfidenz = sum(confs) / len(confs) if confs else 0.0

    # Wörter zu Zeilen gruppieren (block/par/line), in Lesereihenfolge zusammensetzen.
    zeilen: dict[tuple, list[tuple[int, str]]] = {}
    for i, wort in enumerate(data["text"]):
        if not wort.strip():
            continue
        schluessel = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        zeilen.setdefault(schluessel, []).append((data["word_num"][i], wort))
    text = "\n".join(
        " ".join(w for _, w in sorted(woerter))
        for _, woerter in sorted(zeilen.items())
    )
    preiszeilen = sum(1 for ln in text.splitlines() if _PREIS.search(ln.strip()))
    return text, konfidenz, preiszeilen


# ── Geometrie: Beleg segmentieren & entzerren ─────────────────────────────────

def _order_pts(pts: np.ndarray) -> np.ndarray:
    rect = np.zeros((4, 2), dtype="float32")
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1)
    rect[0] = pts[np.argmin(s)]   # oben-links
    rect[2] = pts[np.argmax(s)]   # unten-rechts
    rect[1] = pts[np.argmin(d)]   # oben-rechts
    rect[3] = pts[np.argmax(d)]   # unten-links
    return rect


def _blob(bgr: np.ndarray):
    """Größter heller Blob als Kontur (in der verkleinerten Maske), oder None.

    Liefert (kontur, skala, randkontakt). randkontakt: der Blob stößt an drei
    Bildränder oder in eine Bildecke – meist der helle Tisch, nicht der Zettel.
    Ein langer Bon darf oben und unten aus dem Bild laufen, aber nicht
    zugleich seitlich."""
    h, w = bgr.shape[:2]
    skala = 1200.0 / max(h, w)
    klein = cv2.resize(bgr, (int(w * skala), int(h * skala)))
    grau = cv2.GaussianBlur(cv2.cvtColor(klein, cv2.COLOR_BGR2GRAY), (7, 7), 0)
    th = cv2.threshold(grau, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    th = cv2.morphologyEx(th, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    cnts, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return None
    c = max(cnts, key=cv2.contourArea)
    anteil = cv2.contourArea(c) / (klein.shape[0] * klein.shape[1])
    # Nur eingreifen, wenn der Beleg klar abgegrenzt ist (nicht winzig, nicht fast Vollbild).
    if anteil < 0.05 or anteil > 0.92:
        return None
    x, y, bw, bh = cv2.boundingRect(c)
    rand = 3
    links, oben = x <= rand, y <= rand
    rechts, unten = x + bw >= th.shape[1] - rand, y + bh >= th.shape[0] - rand
    randkontakt = links + oben + rechts + unten >= 3 or ((links or rechts) and (oben or unten))
    return c, skala, randkontakt


def _viereck(c, skala: float) -> Optional[np.ndarray]:
    """Vier echte Ecken aus der konvexen Hülle – oder None, wenn sie nicht sauber passen."""
    huelle = cv2.convexHull(c)
    umfang = cv2.arcLength(huelle, True)
    for eps in np.linspace(0.005, 0.08, 31):
        q = cv2.approxPolyDP(huelle, eps * umfang, True)
        if len(q) == 4:
            if cv2.isContourConvex(q) and cv2.contourArea(q) / cv2.contourArea(huelle) > 0.85:
                return _order_pts(q.reshape(4, 2).astype("float32") / skala)
            return None
        if len(q) < 4:
            return None
    return None


def _rechteck(c, skala: float) -> np.ndarray:
    return _order_pts(cv2.boxPoints(cv2.minAreaRect(c)) / skala)


def finde_ecken(bgr: np.ndarray) -> Optional[np.ndarray]:
    """Vorschlag für den Zuschneide-Dialog: 4 Eckpunkte in Bildpixeln, oder None.

    Die Ecken kommen aus der konvexen Hülle des Blobs (approxPolyDP), damit ein
    schräg von oben fotografierter Bon als echtes Viereck entzerrt wird. Gelingt
    das nicht sauber, bleibt es beim rotierten Rechteck (minAreaRect).

    None heißt „kein Zettel erkannt“ – lieber gar kein Vorschlag als ein
    falscher, den man im Dialog erst als falsch erkennen muss. Deshalb fällt
    hier jeder Blob mit Randkontakt weg. Gemessen an künstlich auf Untergründe
    gesetzten echten Bons: dunkler und grauer Grund 24 von 24 auf unter 3 %
    genau (minAreaRect allein: 18), heller und weißer Tisch fast immer None
    (vorher: schiefe Fehlvorschläge)."""
    b = _blob(bgr)
    if b is None or b[2]:
        return None
    c, skala, _ = b
    q = _viereck(c, skala)
    return q if q is not None else _rechteck(c, skala)


def _ocr_ausschnitte(bgr: np.ndarray) -> list[np.ndarray]:
    """Freigestellte Ausschnitte für die Texterkennung.

    Anders als der Vorschlag im Dialog bleibt hier auch ein unsicherer Blob
    (Randkontakt) drin: ein ungenauer Ausschnitt ist als zusätzliche Variante
    noch nützlich, und im Wettbewerb gewinnt ohnehin die beste. In diesem
    unsicheren Fall treten Viereck und Rechteck beide an – gemessen schneidet
    mal das eine, mal das andere den Zettel an (heller Tisch: Rechteck 22
    Preiszeilen, Viereck 3; echtes Foto mit Rand: Viereck 18, Rechteck 12)."""
    b = _blob(bgr)
    if b is None:
        return []
    c, skala, randkontakt = b
    q = _viereck(c, skala)
    if not randkontakt:
        return [q if q is not None else _rechteck(c, skala)]
    return [x for x in (q, _rechteck(c, skala)) if x is not None]


_DREHUNG = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE} if cv2 else {}


def entzerre(bgr: np.ndarray, ecken: np.ndarray, drehung: Optional[int] = None) -> np.ndarray:
    """Viereck → gerades Rechteck.

    drehung=None (automatisch): Ecken werden sortiert, ein quer liegendes
    Ergebnis wird hochkant gestellt – Kassenzettel sind hochkant.
    drehung=0/90/180/270 (bestätigter Zuschnitt): die Ecken gelten in der
    gegebenen Reihenfolge oben-links, oben-rechts, unten-rechts, unten-links,
    danach wird um `drehung` Grad im Uhrzeigersinn gedreht."""
    rect = _order_pts(ecken) if drehung is None else np.asarray(ecken, dtype="float32")
    tl, tr, br, bl = rect
    bw = int(max(np.linalg.norm(br - bl), np.linalg.norm(tr - tl)))
    bh = int(max(np.linalg.norm(tr - br), np.linalg.norm(tl - bl)))
    if bw < 10 or bh < 10:
        return bgr
    dst = np.array([[0, 0], [bw - 1, 0], [bw - 1, bh - 1], [0, bh - 1]], dtype="float32")
    out = cv2.warpPerspective(bgr, cv2.getPerspectiveTransform(rect, dst), (bw, bh))
    if drehung is None:
        return cv2.rotate(out, cv2.ROTATE_90_CLOCKWISE) if bh < bw else out
    return cv2.rotate(out, _DREHUNG[drehung]) if drehung in _DREHUNG else out


def _deskew(grau: np.ndarray) -> np.ndarray:
    """Feinen Schräglauf (±15°) per minAreaRect über alle Vordergrundpixel ausgleichen."""
    inv = cv2.bitwise_not(grau)
    th = cv2.threshold(inv, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    coords = np.column_stack(np.where(th > 0))
    if coords.shape[0] < 100:
        return grau
    winkel = cv2.minAreaRect(coords)[-1]
    winkel = -(90 + winkel) if winkel < -45 else -winkel
    if abs(winkel) < 0.2 or abs(winkel) > 15:
        return grau
    h, w = grau.shape
    M = cv2.getRotationMatrix2D((w // 2, h // 2), winkel, 1.0)
    return cv2.warpAffine(grau, M, (w, h), flags=cv2.INTER_CUBIC, borderValue=255)


def _skaliere(grau: np.ndarray, breite: int = _ZIELBREITE) -> np.ndarray:
    h, w = grau.shape[:2]
    if w == breite:
        return grau
    interp = cv2.INTER_AREA if w > breite else cv2.INTER_CUBIC
    return cv2.resize(grau, (breite, int(h * breite / w)), interpolation=interp)


def _adaptiv(grau: np.ndarray) -> np.ndarray:
    return cv2.adaptiveThreshold(
        grau, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15
    )


def _clahe(grau: np.ndarray) -> np.ndarray:
    """CLAHE: lokale Kontrastverstärkung, hilft bei ungleichmäßiger Beleuchtung."""
    return cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(grau)


def _schatten_entfernen(grau: np.ndarray) -> np.ndarray:
    """Beleuchtungsgradient entfernen: Bild ÷ dilated Hintergrundmodell (normiert auf 0-255)."""
    bg = cv2.dilate(grau, np.ones((21, 21), np.uint8))
    return cv2.divide(grau, bg, scale=255)


def _unscharf_maskieren(grau: np.ndarray) -> np.ndarray:
    """Unsharp masking (Schärfungsfaktor 1): hebt feine Textkanten bei leichter Unschärfe hervor."""
    verschwommen = cv2.GaussianBlur(grau, (0, 0), 3)
    return cv2.addWeighted(grau, 2.0, verschwommen, -1.0, 0)


def _basis_varianten(grau: np.ndarray) -> list[tuple[str, np.ndarray]]:
    """Zwei Basis-Varianten – werden für Warp-Pfad (Perspektivkorrektur) verwendet."""
    g = _skaliere(_deskew(grau))
    return [("gray", g), ("adaptiv", _adaptiv(g))]


def _alle_varianten(grau: np.ndarray) -> list[tuple[str, np.ndarray]]:
    """Fünf Varianten für das Ganzbild: Basis + CLAHE, Schatten-Entfernung, Schärfung."""
    g = _skaliere(_deskew(grau))
    clahe = _clahe(g)
    schatten = _schatten_entfernen(g)
    scharf = _unscharf_maskieren(g)
    return [
        ("gray", g),
        ("adaptiv", _adaptiv(g)),
        ("clahe_adaptiv", _adaptiv(clahe)),
        ("schatten_adaptiv", _adaptiv(schatten)),
        ("scharf_adaptiv", _adaptiv(scharf)),
    ]


def verbessere_und_lies(
    bildpfad: Path,
    sprache: str = "deu",
    speicher_pfad: Optional[Path] = None,
    ecken_rel: Optional[list] = None,
    drehung: int = 0,
) -> OcrErgebnis:
    """Bestes OCR-Ergebnis über mehrere Bildverbesserungs-Varianten ermitteln.

    Wählt die Variante mit den meisten Preiszeilen, bei Gleichstand höherer
    Konfidenz. Fällt ohne OpenCV / bei nicht ladbaren Bildern auf Direkt-OCR
    der unveränderten Datei zurück.

    speicher_pfad: wenn angegeben, wird die gewinnende Bild-Variante dort gespeichert
    (nützlich, um das entzerrte Bild zur Kontrolle anzuzeigen).

    ecken_rel/drehung: bestätigter Zuschnitt (Ecken relativ 0..1). Er ersetzt die
    automatische Segmentierung; die Ganzbild-Varianten treten weiter an, falls
    der Zuschnitt zu knapp sitzt."""
    if cv2 is None:
        return _direkt_ocr(bildpfad, sprache, grund="opencv-fehlt")
    bgr = cv2.imread(str(bildpfad))
    if bgr is None:
        return _direkt_ocr(bildpfad, sprache, grund="bild-nicht-ladbar")

    # Kandidaten: (preiszeilen, konf, variante, text, bild)
    kandidaten: list[tuple[int, float, str, str, np.ndarray]] = []

    def bewerte(name: str, img: np.ndarray) -> None:
        text, konf, npx = _ocr(img, sprache)
        kandidaten.append((npx, konf, name, text, img))

    # 1. Ganzbild – alle 5 Varianten inkl. CLAHE / Schatten / Schärfung
    grau = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    for name, img in _alle_varianten(grau):
        bewerte(f"ganz_{name}", img)

    # 2. Freigestellter Beleg (Handyfotos mit Hintergrund/Perspektive) – beide Orientierungen
    #    Nur Basis-Varianten: Beleuchtung ist nach Warp meist gleichmäßig genug.
    if ecken_rel is not None:
        h, w = bgr.shape[:2]
        box = np.array([[x * (w - 1), y * (h - 1)] for x, y in ecken_rel], dtype="float32")
        freigestellt = [entzerre(bgr, box, drehung)]
    else:
        freigestellt = [entzerre(bgr, b) for b in _ocr_ausschnitte(bgr)]
    for k, ausschnitt in enumerate(freigestellt):
        graub = cv2.cvtColor(ausschnitt, cv2.COLOR_BGR2GRAY)
        praefix = "warp" if k == 0 else f"warp{k + 1}"
        for name, img in _basis_varianten(graub):
            bewerte(f"{praefix}_{name}@0", img)
            bewerte(f"{praefix}_{name}@180", cv2.rotate(img, cv2.ROTATE_180))

    kandidaten.sort(key=lambda k: (k[0], k[1]), reverse=True)
    npx, konf, variante, text, bestes_bild = kandidaten[0]

    if speicher_pfad is not None:
        save_img = cv2.cvtColor(bestes_bild, cv2.COLOR_GRAY2BGR) if bestes_bild.ndim == 2 else bestes_bild
        cv2.imwrite(str(speicher_pfad), save_img)

    return OcrErgebnis(
        rohtext=text,
        konfidenz=round(konf, 1) if konf else None,
        variante=variante,
        preiszeilen=npx,
        segmentiert=bool(freigestellt),
        gewendet=variante.startswith("warp") and variante.endswith("@180"),
    )


def _direkt_ocr(bildpfad: Path, sprache: str, grund: str) -> OcrErgebnis:
    """Fallback ohne Bildverbesserung (unveränderte Datei direkt an Tesseract)."""
    text = pytesseract.image_to_string(str(bildpfad), lang=sprache, config=_tess_config(sprache))
    data = pytesseract.image_to_data(
        str(bildpfad), lang=sprache, config=_tess_config(sprache), output_type=pytesseract.Output.DICT
    )
    confs = [float(c) for c in data["conf"] if c not in ("", "-1") and float(c) >= 0]
    konf = sum(confs) / len(confs) if confs else None
    npx = sum(1 for ln in text.splitlines() if _PREIS.search(ln.strip()))
    return OcrErgebnis(
        rohtext=text, konfidenz=round(konf, 1) if konf else None,
        variante=f"direkt({grund})", preiszeilen=npx, segmentiert=False,
    )
