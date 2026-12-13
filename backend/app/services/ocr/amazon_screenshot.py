"""Bestellungen aus einem Screenshot von „Meine Bestellungen“ (Amazon, Desktop).

Rückfallweg zum Lesezeichen, das die Seite direkt ausliest. Tesseract liest
die Seite spaltenweise: Bestellnummern (rechts im Kopf) landen im Rohtext
weit weg von ihren Artikeln (links). Deshalb wird nach Position zugeordnet:

- Jede Zeile mit „BESTELLNR.“ beginnt eine Bestellung; alles bis zur nächsten
  gehört dazu.
- Die Hauptspalte reicht vom linken Rand der „BESTELLUNG AUFGEGEBEN“-Köpfe
  bis zum rechten Rand der Bestellnummern. Die Empfehlungen in der rechten
  Seitenleiste fallen damit weg.
- Artikelnamen sind Links und damit blau. Sie stehen rechts neben dem
  Vorschaubild und links der Knopfspalte; beides wird relativ zur
  Kartenbreite bestimmt, damit Fensterbreite und Zoom keine Rolle spielen.
"""

from __future__ import annotations

import re
from collections import defaultdict
from io import BytesIO

import pytesseract
from PIL import Image

# Setzt Programm- und Sprachdatenpfad (siehe dort)
from app.services.ocr import tess  # noqa: F401

SKALIERUNG = 2
_DATUM = re.compile(r"(\d{1,2}\.\s+[A-Za-zÄÖÜäöü]+\s+20\d\d)")
_BETRAG = re.compile(r"\b(\d{1,3}(?:\.\d{3})*,\d\d)\s*€")
_NR = re.compile(r"([0-9DO]{3})\s?-?\s?(\d{7})\s?-?\s?(\d{7})")
_STATUS = re.compile(
    r"^(Zugestellt|Storniert|Erstattet|Rücksendung|Unterwegs|Zustellung|Geliefert"
    r"|Versandt|Verschickt|Lieferung|Ersetzt|Rückerstattung)"
)

# Lagen relativ zur Kartenbreite (gemessen an der Desktop-Ansicht 2026):
# Vorschaubild bis ~16 %, Artikeltitel ab ~18 %, Knopfspalte ab ~72 %.
TITEL_AB = 0.165
TITEL_BEGINN_BIS = 0.26
KNOPF_AB = 0.70
KOPF_HOEHE = 0.05


class KeineBestellungen(ValueError):
    """Auf dem Bild steht keine Bestellnummer."""


def _zeilen(bild: Image.Image) -> list[dict]:
    grau = bild.convert("L").resize(
        (bild.width * SKALIERUNG, bild.height * SKALIERUNG), Image.LANCZOS
    )
    d = pytesseract.image_to_data(
        grau, lang="deu", config="--psm 3", output_type=pytesseract.Output.DICT
    )
    gruppen: dict[tuple, list] = defaultdict(list)
    for i, wort in enumerate(d["text"]):
        if not wort.strip():
            continue
        schluessel = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
        gruppen[schluessel].append((
            d["left"][i] // SKALIERUNG,
            d["top"][i] // SKALIERUNG,
            (d["left"][i] + d["width"][i]) // SKALIERUNG,
            (d["top"][i] + d["height"][i]) // SKALIERUNG,
            wort,
        ))
    zeilen = []
    for woerter in gruppen.values():
        woerter.sort(key=lambda w: w[0])
        zeilen.append({
            "x0": min(w[0] for w in woerter), "y0": min(w[1] for w in woerter),
            "x1": max(w[2] for w in woerter), "y1": max(w[3] for w in woerter),
            "text": " ".join(w[4] for w in woerter),
            "woerter": woerter,
        })
    return zeilen


def _teilzeile(zeile: dict, ab_x: int) -> dict | None:
    """Die Zeile ohne Wörter links von ab_x (Bildreste vom Vorschaubild)."""
    rest = [w for w in zeile["woerter"] if w[0] >= ab_x]
    if not rest:
        return None
    return {
        "x0": min(w[0] for w in rest), "y0": min(w[1] for w in rest),
        "x1": max(w[2] for w in rest), "y1": max(w[3] for w in rest),
        "text": " ".join(w[4] for w in rest),
    }


def _ist_blau(bild: Image.Image, z: dict) -> bool:
    ausschnitt = bild.crop((z["x0"], z["y0"], z["x1"], z["y1"]))
    pixel = getattr(ausschnitt, "get_flattened_data", ausschnitt.getdata)()
    dunkel = [p for p in pixel if sum(p[:3]) < 500]
    if not dunkel:
        return False
    blau = sum(1 for p in dunkel if p[2] - p[0] > 60)
    return blau / len(dunkel) > 0.5


def _nummer(text: str) -> str | None:
    # „D01“ liest Tesseract gern als „DO1“: O zu 0, dann passt das Muster.
    m = _NR.search(text.upper().replace("O", "0"))
    if not m:
        return None
    vorne = "D01" if m.group(1).startswith("D") else m.group(1)
    if not (vorne == "D01" or vorne.isdigit()):
        return None
    return f"{vorne}-{m.group(2)}-{m.group(3)}"


def lies_bestellungen(bild_bytes: bytes) -> list[dict]:
    """Bestellungen eines Screenshots: nr, datum, summe, status, artikel (Titel)."""
    try:
        bild = Image.open(BytesIO(bild_bytes)).convert("RGB")
    except Exception as exc:  # noqa: BLE001 - PIL wirft je nach Format Verschiedenes
        raise ValueError("Die Datei ist kein lesbares Bild.") from exc
    zeilen = _zeilen(bild)

    koepfe = []
    for z in zeilen:
        if "BESTELLNR" in z["text"].upper():
            nr = _nummer(z["text"])
            if nr:
                koepfe.append({"y": z["y0"], "x1": z["x1"], "nr": nr})
    if not koepfe:
        raise KeineBestellungen(
            "Auf dem Bild wurde keine Bestellnummer gefunden. Nötig ist die "
            "Desktop-Ansicht von „Meine Bestellungen“."
        )
    linke_raender = [z["x0"] for z in zeilen if "BESTELLUNG" in z["text"].upper()
                     and "BESTELLNR" not in z["text"].upper()]
    rechts = max(k["x1"] for k in koepfe) + 10
    links = (min(linke_raender) if linke_raender else 0) - 10
    breite = max(rechts - links, 1)
    titel_ab = links + TITEL_AB * breite
    titel_beginn_bis = links + TITEL_BEGINN_BIS * breite
    knopf_ab = links + KNOPF_AB * breite
    kopf = KOPF_HOEHE * breite

    haupt = []
    for z in zeilen:
        if z["x0"] < links or z["x1"] > rechts:
            continue
        haupt.append(z)
        if z["x0"] < titel_ab:
            teil = _teilzeile(z, titel_ab)
            if teil:
                haupt.append(teil)

    koepfe.sort(key=lambda k: k["y"])
    ergebnis = []
    for i, k in enumerate(koepfe):
        y_bis = koepfe[i + 1]["y"] - kopf / 2 if i + 1 < len(koepfe) else float("inf")
        block = sorted(
            (z for z in haupt if k["y"] - kopf / 2 <= z["y0"] < y_bis),
            key=lambda z: (z["y0"], z["x0"]),
        )
        datum = summe = None
        status: list[str] = []
        titel: list[dict] = []
        for z in block:
            t = z["text"].strip(" |")
            if datum is None and z["y0"] < k["y"] + kopf:
                m = _DATUM.search(t)
                if m:
                    datum = m.group(1)
                    rest = t[m.end():]
                    mb = _BETRAG.search(rest)
                    if mb:
                        summe = mb.group(1)
                    elif "Guthaben" in rest:
                        summe = rest.split("Guthaben")[0].strip() + " Guthaben"
            if summe is None and z["y0"] < k["y"] + kopf:
                mb = _BETRAG.search(t)
                if mb:
                    summe = mb.group(1)
                elif "Guthaben" in t:
                    summe = t
            if _STATUS.match(t) and z["x1"] < knopf_ab and t not in status:
                status.append(t)
            if (
                titel_ab <= z["x0"] <= titel_beginn_bis
                and z["x1"] <= knopf_ab + 0.02 * breite
                and z["y0"] > k["y"] + kopf
                and not t.rstrip(" v").endswith("?")
                and _ist_blau(bild, z)
            ):
                zeilenhoehe = z["y1"] - z["y0"]
                if titel and z["y0"] - titel[-1]["y1"] < max(zeilenhoehe, 8):
                    titel[-1]["text"] += " " + t
                    titel[-1]["y1"] = z["y1"]
                else:
                    titel.append({"text": t, "y1": z["y1"]})
        ergebnis.append({
            "nr": k["nr"],
            "datum": datum,
            "summe": summe,
            "status": status,
            "artikel": [t["text"] for t in titel],
        })
    return ergebnis
