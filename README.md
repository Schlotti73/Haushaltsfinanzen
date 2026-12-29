# Haushaltsfinanz-App

Finanzverwaltung für den eigenen Haushalt als Web-App (FastAPI + SQLite +
React/PWA), betrieben auf dem eigenen Rechner. Was in welcher Reihenfolge
gebaut wurde, steht im [Phasenplan](docs/phasenplan.md).

### ▶ [Rundgang durch die App](https://schlotti73.github.io/Haushaltsfinanzen/demo/)

Alle Bereiche mit Screenshots und Erklärung, ohne etwas zu installieren.

## Die App auf einen Blick

Kontoauszüge als PDF einlesen, Kassenzettel fotografieren und auf Kategorien aufteilen,
Darlehen hochrechnen, Nebenkosten je Zähler abrechnen, Liquidität vorausschauen.

| Dashboard | Statistik | Darlehen |
|---|---|---|
| ![Dashboard](docs/demo/bilder/dashboard.jpg) | ![Statistik](docs/demo/bilder/statistik.jpg) | ![Darlehen](docs/demo/bilder/darlehen.jpg) |

Alle gezeigten Zahlen und Namen sind erfunden. Die ausführliche Vorstellung aller
Bereiche steht im [Rundgang](https://schlotti73.github.io/Haushaltsfinanzen/demo/)
(im Repository: [`docs/demo/index.html`](docs/demo/index.html)).
Den Datensatz dahinter erzeugt `scripts/seed_demo.py` reproduzierbar neu, ohne eine Zeile
echter Daten; die verwendeten Platzhalter-Namen stehen in
[`docs/beispieldaten.md`](docs/beispieldaten.md).

## Installation

Jede Version gibt es auf zwei Wegen, unter derselben Nummer. Voraussetzungen,
Schritte und Update stehen auf der
[Download-Seite](https://schlotti73.github.io/Haushaltsfinanzen/download/).

**Windows** – ZIP aus dem
[neuesten Release](https://github.com/Schlotti73/Haushaltsfinanzen/releases/latest)
laden, freigeben, entpacken, `setup.cmd` als Administrator starten.

**Docker**

```bash
docker pull ghcr.io/schlotti73/haushaltsfinanz:latest
```

Vorlagen für `compose.yaml` und `.env` liegen unter [`docker/`](docker/); der
Betrieb im Container steht in [`docs/docker.md`](docs/docker.md), der auf
Windows in [`docs/betrieb.md`](docs/betrieb.md).

## Projektstruktur

```
db/schema.sql              SQLite-Schema (finales Datenmodell)
config-vorlagen/           Saat-Daten aus dem Repo (Kategorie-Baum, Mapping)
config/                    Einstellungen des Rechners (Port, DB-Pfad, Backup)
scripts/init_db.py         Erzeugt finanzen.db + Stammdaten
docs/                      Konzept-Dokumente (Datenmodell, Mapping, wiederkehrende Buchungen)
finanzen.db                generierte Datenbank (nicht im Git)
```

## Datenbank anlegen

```powershell
python scripts/init_db.py            # legt finanzen.db an
python scripts/init_db.py --force    # neu erzeugen (überschreibt)
```

## Status

Im täglichen Einsatz; die laufende Fassung nennt das
[neueste Release](https://github.com/Schlotti73/Haushaltsfinanzen/releases/latest).
Die 15 Phasen des
[Phasenplans](docs/phasenplan.md) sind abgeschlossen; was dabei entstanden ist:

| Bereich | Stand |
|---|---|
| Buchungen, Kategorien (3 Ebenen), Empfänger, Konten | fertig |
| Kontoauszug-Import als PDF (Postbank, ING, Sparkasse) mit Dublettenschutz | fertig |
| Zweistufige Import-Regeln | fertig |
| Amazon-Bestellungen: Artikel per Lesezeichen oder Screenshot an die Abbuchung | fertig |
| Haushaltsbuch: Belegfotos, Texterkennung, Aufteilung auf Kategorien | fertig |
| Wiederkehrende Buchungen und Liquiditätsvorschau | fertig |
| Statistik, Dashboard, Geschäfte und Artikel-Kategorien | fertig |
| Darlehen mit Annuität, Sondertilgung und Hochrechnung | fertig |
| Projekte mit Plan-Ist-Vergleich | fertig |
| Gebäude: Zähler, Zählerstände, Nebenkosten je Einheit | fertig |
| Mehrere Datenbanken, Backup, Windows-Dienst, Docker-Image, Update-Prüfung | fertig |
| Anmeldung mit zweitem Faktor außerhalb des Heimnetzes | fertig |
| Hilfe zu allen Bereichen, im Rahmen über den `?`-Knopf erreichbar | fertig |

Noch offen aus Phase 5: der Abgleich geplanter gegen tatsächlich gebuchte Beträge
(Status „geplant" → „gebucht") und die Aufteilung einer Buchung – nicht nur eines
Belegs – auf mehrere Kategorien. Ein Live-Abruf von Artikeldaten aus Online-Shops
wurde verworfen: für private Käufe gibt es keine Schnittstelle, und Scraping
scheitert an AGB und Zwei-Faktor-Anmeldung.

## Lizenz

[EUPL 1.2](LICENSE) (`EUPL-1.2`, ausschließlich diese Version) – Nutzung, Änderung und
Weitergabe sind erlaubt. Wer eine geänderte Fassung weitergibt oder als Online-Dienst
anbietet, stellt sie wieder unter eine offene Lizenz und macht den Quelltext zugänglich.
Die Software kommt ohne Gewährleistung.

Das gilt ab v0.13.0; die Versionen bis v0.12.5 stehen weiterhin unter der MIT-Lizenz.
Mitgelieferte Fremdbestandteile behalten ihre eigenen Lizenzen. Ihre Texte stehen in der
App unter *Einstellungen › Allgemein › Über diese Anwendung*; die Python-Pakete bringen
sie selbst mit.

## Unterstützen

Die App ist kostenlos und bleibt es. Wer die Arbeit daran unterstützen möchte,
kann das freiwillig per
[PayPal-Spende](https://www.paypal.com/donate/?hosted_button_id=LEUUMF69P98JN)
tun – ohne Einfluss auf den Funktionsumfang. Derselbe Hinweis steht in der App
unter *Einstellungen → Allgemein → Über diese Anwendung*.
