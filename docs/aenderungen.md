# Änderungen

Je Version ein Abschnitt. Dieser Text ist die Release-Beschreibung: `gh release
create --notes-file` lädt ihn hoch, und die Anwendung zeigt ihn unter
*Einstellungen → Programm-Update* an, sobald die Version verfügbar ist.

Er steht hier im Baum und nicht von Hand getippt im Release, weil sonst genau
der eine öffentliche Text des Projekts nie durch die Prüfung auf Personenbezug
liefe (`scripts\prod\veroeffentlichen.ps1` prüft den Baum, nicht das Release).
`create_prod_zip.ps1` schneidet beim Paketbau den Abschnitt der gebauten
Version heraus und nennt den Pfad der Datei, die `gh release create` erwartet.

Die Überschrift trägt die Versionsnummer, wie der Tag sie hat – `## v0.7.0 —
2026-11-30`. Steht die Nummer beim Schreiben noch nicht fest, bleibt
„unveröffentlicht" stehen – vor dem Paketbau muss sie dort stehen, sonst
findet das Skript den Abschnitt nicht.

Versionen bis v0.6.1 stehen als Releases im archivierten
[Paket-Repository](https://github.com/Schlotti73/Haushaltsfinanz-Releases/releases).

## v0.6.3 — 2026-11-29

**Ändert sich eine wiederkehrende Vorlage, ziehen die geplanten Buchungen mit.**
Bisher standen die schon generierten, noch nicht gebuchten Buchungen nach einer
Mieterhöhung weiter auf dem alten Betrag, und jede einzeln nachzuziehen war
Handarbeit. Nach dem Speichern einer Vorlage fragt jetzt ein Dialog, was
mitgezogen werden soll – er erscheint nur, wenn überhaupt Buchungen betroffen
sind.

- Ein Stichtag, vorbelegt mit heute und frei setzbar: eine Erhöhung ab März
  lässt den Februar unberührt, und überfällige geplante Buchungen, die noch auf
  ihren Kontoauszug warten, fallen von selbst heraus.
- Mitgezogen werden Betrag, Kategorie, Konto und Empfänger. Ändern sich
  Rhythmus, Start- oder Enddatum, werden die Termine neu gerechnet und der Reihe
  nach zugeordnet: überzählige Buchungen stehen als „wird gelöscht" in der
  Liste, fehlende als „wird neu angelegt", beide mit eigenem Haken. Weiter in
  die Zukunft generiert der Dialog nicht, das bleibt Sache der Liquiditätsseite.
- Eine Buchung, die vorher einzeln angepasst wurde, erkennt der Dialog an ihrer
  Abweichung und zeigt sie mit leerem Haken. Dasselbe gilt für eine Löschung, an
  der noch ein Beleg, eine Notiz oder eine Verknüpfung hängt – nichts davon
  verschwindet ungefragt.
- Eine Vorlage auf inaktiv zu setzen bietet an, die geplanten Buchungen ab dem
  Stichtag zu löschen. Sonst belastet eine gekündigte Rate Liquidität und
  Prognose weiter, obwohl von dort nichts mehr kommt.

**Einstellungen: eine Karte „Über diese Anwendung".** Ganz unten auf der Seite,
mit Name, laufender Version, Lizenz und einem Verweis auf den Quelltext.
Darunter steht ein Hinweis auf die Möglichkeit, die Arbeit an der App mit einer
Spende zu unterstützen – freiwillig und ohne Einfluss auf den Funktionsumfang.

**Dashboard: die Erinnerungen haben einen Knopf zum Zuklappen.** Zuklappen ging
auch vorher schon, nur sah man der Überschrift das nicht an. Jetzt sitzt ein
Pfeil-Knopf daneben, die Überschrift schaltet weiter dasselbe. Das gilt für den
Augenblick – beim nächsten Aufruf steht die Karte wieder offen, denn eine
Erinnerung, die zugeklappt bleibt, wäre ein stilles Abschalten.

Das Schema bleibt unverändert, ein Rollback ist verlustfrei.

## v0.6.2 — 2026-11-28

**Downloads liegen jetzt beim Quelltext.** Windows-Paket und Container-Image
hängen ab dieser Fassung am öffentlichen Repository
[Haushaltsfinanzen](https://github.com/Schlotti73/Haushaltsfinanzen): das ZIP
als Release, das Image als Paket daneben. Das bisherige Paket-Repository ist
archiviert, seine alten Releases bleiben erreichbar.

- Die Update-Prüfung fragt das neue Repository. Eine Installation, die noch die
  alte Herkunft gespeichert hat, wird beim Lesen umgeschrieben – es ist nichts
  umzustellen.
- Neu: eine [Download-Seite](https://schlotti73.github.io/Haushaltsfinanzen/download/)
  mit Voraussetzungen, Installation und Update für beide Wege.
- Das Container-Image entsteht ab jetzt aus dem veröffentlichten Quellstand,
  nicht mehr aus dem privaten Entwicklungs-Repository. Am Image selbst ändert
  sich dadurch nichts: der veröffentlichte Baum ist eine wortgleiche Kopie.

**Kontoauszug-Import: Jahre im Archiv zuklappbar.** Das Archiv eines Kontos
sammelt pro Jahr zwölf Auszüge und mehr. Die Jahreszahl steht jetzt groß über
ihrem Block, daneben ein Pfeil, der das Jahr zuklappt. Gemerkt werden die
zugeklappten Jahre, nicht die aufgeklappten – ein Jahr, das durch einen Import
dazukommt, steht also nicht von sich aus zu.

Das Schema bleibt unverändert, ein Rollback ist verlustfrei.
