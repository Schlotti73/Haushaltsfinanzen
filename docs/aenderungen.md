# Änderungen

Je Version ein Abschnitt. Dieser Text ist die Release-Beschreibung: `gh release
create --notes-file` lädt ihn hoch, und die Anwendung zeigt ihn unter
*Einstellungen › Allgemein › Programm-Update* an, sobald die Version verfügbar ist.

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

## v0.13.0 — 2026-12-29

**Neue Lizenz: EUPL 1.2.** Ab dieser Version steht die Anwendung unter der
Open-Source-Lizenz für die Europäische Union, ausschließlich in Version 1.2.
Nutzung, Änderung und Weitergabe bleiben erlaubt und kostenlos. Neu ist: Wer
eine geänderte Fassung weitergibt oder als Online-Dienst anbietet, stellt sie
wieder unter eine offene Lizenz und macht den Quelltext zugänglich. Für die Nutzung im
eigenen Haushalt ändert sich nichts. Die Versionen bis v0.12.5 stehen weiterhin
unter der MIT-Lizenz.

**Lizenztexte in der Anwendung.** *Einstellungen › Allgemein › Über diese
Anwendung* öffnet jetzt den Lizenztext und die Lizenzen der mitgelieferten
Fremdbestandteile, auch ohne Internet. Der Lizenztext liegt außerdem dem Windows-Paket
und dem Container-Image bei.

## v0.12.5 — 2026-12-27

**Python 3.13.** Die Anwendung läuft jetzt auf Python 3.13, das länger mit
Sicherheitskorrekturen versorgt wird als die bisherige Version. Neue
Windows-Installationen und das Container-Image verwenden es sofort. Bestehende
Windows-Installationen laufen nach diesem Update in der Regel noch mit Python 3.11
weiter und wechseln beim darauffolgenden Update von selbst.

## v0.12.4 — 2026-12-22

**Artikelpreise auch ohne Neuladen richtig.** War die Seite beim Update auf
v0.12.3 noch im Browser geöffnet, speicherte sie im Haushaltsbuch weiterhin 0 als
Einzelpreis. Das fängt jetzt der Server ab, und bereits so gespeicherte Artikel
zeigen wieder ihren Preis.

**Nach einem Update genügt normales Neuladen.** Der Browser fragt die Startseite
jetzt immer frisch ab, statt eine alte Fassung aus seinem Zwischenspeicher zu
zeigen.

## v0.12.3 — 2026-12-22

**Mehr Artikel vom Kassenzettel.** Die Texterkennung übersprang Zeilen, bei
denen hinter dem Preis mehr als ein einzelner Steuerbuchstabe steht, etwa
„14,99*B“ oder „2,49 AW“ bei Edeka. Sie werden jetzt übernommen, ebenso Mengen
wie „0,59 € x 2“. Artikel, in deren Namen zufällig „ust“ oder „bar“ vorkommt,
fallen nicht mehr weg.

**Hinweis bei abweichender Summe.** Unter den erkannten Artikeln steht jetzt, ob
ihre Summe zum Betrag des Belegs passt. So fällt auf, wenn ein Artikel fehlt oder
ein Preis falsch gelesen wurde.

**Preise bleiben erhalten.** Beim erneuten Öffnen eines Eintrags stand bei vielen
Artikeln 0 statt des Preises. Auch bestehende Einträge zeigen den Preis jetzt
wieder richtig. Ein in der Vorschau korrigierter Preis wird außerdem mitgespeichert.

## v0.12.2 — 2026-12-22

**Besser lesbare Knöpfe im dunklen Design.** Auf blauen und roten
Schaltflächen stand im dunklen Design dunkle Schrift, die sich vom Blau und
Rot schlecht abhob. Sie ist jetzt weiß, ebenso auf den blau markierten
Umschaltern, etwa bei der Monatsauswahl oder den Filtern. Im hellen Design
ändert sich nichts.

## v0.12.1 — 2026-12-22

**Artikelliste im Haushaltsbuch auf dem Handy.** Die Artikel eines Einkaufs
passten auf dem Handy nicht in eine Zeile und ragten über den Bildschirmrand.
Jetzt steht die Bezeichnung oben in voller Breite, Menge, Preis und Kategorie
darunter. Für Menge und Preis öffnet sich der Ziffernblock, und das Umsortieren
per Griff scrollt nicht mehr versehentlich die Seite. Dasselbe gilt für die
Liste der erkannten Artikel nach der Texterkennung. Am Computer bleibt alles
in einer Zeile.

## v0.12.0 — 2026-12-18

**Kassenzettel zuschneiden.** Nach dem Fotografieren eines Kassenzettels im
Haushaltsbuch schlägt die App vor, wo der Zettel im Bild liegt. Die vier Ecken
lassen sich mit einer Lupe auf die Kanten ziehen, das Ergebnis lässt sich
drehen, und ein schräg aufgenommener Zettel wird gerade gerückt. Gespeichert
und angezeigt wird dann nur noch der Zettel ohne Tischplatte. Das Originalfoto
bleibt erhalten: In der Großansicht lässt sich auf das Original umschalten, und
jeder Zuschnitt, auch bei älteren Fotos, kann später geändert oder
zurückgenommen werden. Die Texterkennung liest den bestätigten Zuschnitt und
stellt einen auf dem Kopf stehenden Zettel selbst richtig herum. Auf dunklem
oder grauem Untergrund findet sie den Zettel jetzt genauer als bisher.

## v0.11.1 — 2026-12-13

**Auswahlliste auf dem Handy mit Abstand zum Rand.** Die Liste, die sich auf
dem Handy von unten öffnet, reichte bis an den Bildschirmrand; bei runden
Display-Ecken wurden dort Text und Haken abgeschnitten. Sie steht jetzt
ringsum etwas vom Rand ab.

## v0.11.0 — 2026-12-13

**Menü in Gruppen, eigene Anordnung.** Das Seitenmenü ist geordnet nach
Überblick, Erfassen, Bereiche und Stammdaten; die Hilfe steht unten neben
„Abmelden“. Über den Stift unten im Menü lassen sich Einträge innerhalb ihrer
Gruppe und die Gruppen selbst verschieben – durch Ziehen oder mit Pfeilen –
und Einträge aus- und wieder einblenden. Die Anordnung gehört zum Benutzer und
gilt auf jedem Gerät; die bisher nur im Browser gespeicherten ausgeblendeten
Module werden beim ersten Laden übernommen. Der Abschnitt „Module in der
Navigation“ in den Einstellungen entfällt.

**Auswahlfelder auf dem Handy.** Statt der Auswahl des Betriebssystems –
bildschirmhohe Liste, riesige Zeilen – öffnen Auswahlfelder auf dem Handy eine
Liste von unten in der Optik der App. Konten sind überall nach Art gruppiert
(Girokonten, Sparkonten, Darlehen, Kredite, Depots, inaktive am Ende), auf dem
Rechner als Zwischenüberschriften im gewohnten Auswahlfeld. Listen ab zwölf
Einträgen bekommen ein Suchfeld.

## v0.10.0 — 2026-12-13

**Neu: Amazon-Bestellungen.** Auf dem Kontoauszug steht bei Amazon nur eine
Bestellnummer. Der neue Bereich *Amazon-Bestellungen* holt die Artikel aus
„Meine Bestellungen“ – per Lesezeichen, das die Bestellseite in die
Zwischenablage kopiert, oder per Screenshot mit Texterkennung – und hängt sie
über die Bestellnummer an die Abbuchung. Die Artikel erscheinen als eigene
Zeile unter der Buchung und werden in der Buchungssuche gefunden; die Notiz
bleibt unverändert. Teillieferungen und Rückerstattungen landen bei derselben
Bestellung, noch nicht abgebuchte Bestellungen ordnet der nächste
Kontoauszug-Import zu. Das Update liest die Bestellnummer aus allen schon
importierten Buchungen der Girokonten nach; Spar-, Darlehens- und Depotkonten
bleiben außen vor.

**Amazon-Teillieferungen: Artikel je Abbuchung.** Bucht Amazon eine Bestellung
in Teilen ab, trägt jede Abbuchung das Kennzeichen „Teil 1/2“. Welche Artikel
in welchem Teil stecken, legt man in der aufgeklappten Bestellung per Klick
fest; ohne Festlegung zeigt ein Teil die noch nicht zugewiesenen Artikel.
Erneutes Einlesen ergänzt Artikel nur und entfernt keinen, damit ein
abgeschnittener Screenshot nichts verliert. Bestellungen, die über ein Konto
außerhalb der App oder per Gutschein bezahlt wurden, lassen sich als „anders
bezahlt“ markieren und warten dann nicht mehr auf eine Abbuchung.

**Kontoauszug-Import: vertippte Beträge werden erkannt.** Eine von Hand
erfasste Buchung, deren Betrag um bis zu 1 € neben der Bankzeile liegt
(gleicher Empfänger, höchstens 3 Tage daneben), wird jetzt als Treffer mit dem
Hinweis „Betrag weicht ab“ vorgeschlagen und bekommt beim Import den
Bankbetrag. Bisher legte der Import die Zahlung in diesem Fall ein zweites Mal
an. Schon so entstandene Doppel bleiben stehen und sind von Hand zu löschen.

**Einstellungen in fünf Reitern.** Statt zwölf Karten untereinander zeigt die
Seite jetzt immer nur einen Bereich: *Allgemein* (Über diese Anwendung,
Programm-Update, Darstellung, Module), *Sicherheit* (Zwei-Faktor-Anmeldung),
*Dashboard* (Erinnerungen), *Import* (Abgleich, Muster, Regeln) und *Daten*
(Datenbanken, Backup). Auf dem Handy wird der Bereich aus einer Liste gewählt.
Der Reiter steht in der Adresse, etwa `/einstellungen/import`. Liegt ein Update
bereit, trägt „Allgemein" einen blauen Punkt.

**Verträge nach Art.** Jeder Vertrag hat jetzt eine Art – Versicherung,
Energie, Telekommunikation, Abo/Mitgliedschaft, Kredit/Leasing, Miete/Pacht,
Öffentliche Abgabe oder Sonstiges – und je Art eigene Angaben: Sparte und
SF-Klassen, Zählernummer, Arbeits- und Grundpreis, Kaltmiete und Kaution,
Hebesatz und Messbetrag. Bestehende Verträge stehen auf „Sonstiges“, bis du
sie umstellst. Liste und Kopf zeigen die Art, die Liste lässt sich danach
filtern.

**Öffentliche Abgaben.** Grundsteuer, Abfall oder Rundfunkbeitrag haben statt
Laufzeit und Kündigungsfrist einen Bescheid („Bescheid vom“, „gilt ab“), die
Vertragsnummer heißt Kassenzeichen. Ein neuer Bescheid wird am selben Eintrag
eingetragen, damit die Zahlungen der Vorjahre beisammenbleiben.

**Zuordnung über Kundennummer und Kassenzeichen.** Steht die Kundennummer eines
Vertrags – bei Abgaben das Kassenzeichen – im Verwendungszweck, ordnet der
Import die Zahlung ohne Rückfrage zu, sofern nur ein Vertrag die Nummer hat.
Das trennt mehrere Verträge beim selben Versorger und erfasst auch Gutschriften
ohne Lastschrift. Beim Eintragen der Nummer werden schon gebuchte Zahlungen
nachträglich zugeordnet, und neu importierte Zahlungen bekommen die Kategorie
des Vertrags.

**Verträge am Gebäude, Preisgarantie.** Ein Vertrag gehört zu einem Fahrzeug
oder einem Gebäude; das Gebäude hat dafür einen neuen Reiter „Verträge“. Endet
bei einem Energievertrag die Preisgarantie, erinnert das Dashboard daran –
mit Vorlauf und Schalter der Kündigungs-Erinnerung.

## v0.9.1 — 2026-12-12

**Haushaltsbuch: Einträge, die der Kontoauszug schon belegt, bleiben nicht
mehr „offen".** Ordnete man beim Kontoauszug-Import eine Zeile dem
Kassenzettel-Eintrag als vorhandene Buchung zu, bekam dieser zwar die
Bankdaten, blieb aber „HHB offen" – und ließ sich nicht mehr abgleichen, weil
es keine zweite Buchung dazu gab. Jetzt wird er dabei zur Bank-Buchung und ist
abgeglichen; Empfänger, Kategorie und Notiz aus den Import-Regeln füllen leere
Felder, die Buchung trägt das Bankdatum, der Eintrag behält das Kaufdatum. Die
Import-Meldung nennt, wie viele Einträge so abgeglichen wurden. Das Update
repariert bereits betroffene Einträge (Empfänger und Kategorie kommen dort aus
dem Geschäft, das Datum bleibt das Kaufdatum).

**Bedienung: Aktionen sind Schaltflächen, „aktiv" ist ein Schieber.**

- „Vorhandene Vorlage anhängen" und „Kündigung zurücknehmen" bei den
  Verträgen sowie „+ Zuordnung" bei Geschäften und Kassenzettel-Mustern sind
  Schaltflächen statt blauer Textlinks.
- Geschäfte und Konten schalten aktiv/inaktiv direkt in der Statusspalte per
  Schieber; die Schaltfläche „Deaktivieren" und das Augen-Symbol entfallen.
- Fahrzeuge: „aktiv", „Deaktivierte anzeigen" und „Tankungen erfassen" sind
  Schieber wie in den übrigen Modulen.

Hinweis zur Versionsnummer: Das Update enthält eine Datenreparatur. Ein
Rollback auf v0.9.0 legt deshalb auch die Datenbank auf den Stand vor dem
Update zurück.

## v0.9.0 — 2026-12-11

**Wiederkehrend: sehen, wo die nächste Zahlung fehlt.**

- Neue Spalte „Geplant bis": der Termin der letzten schon erzeugten Buchung.
  Rot nur, wenn für den nächsten fälligen Termin keine Buchung da ist – dann
  fehlt diese Zahlung in der Liquidität. Dazu der Filter „Nur mit Lücke".
- Der Empfänger kommt aus den Empfänger-Stammdaten, nicht mehr als freier
  Text; ein fehlender lässt sich direkt anlegen. Geplante und neu erzeugte
  Buchungen erben ihn. Beim Update werden bestehende Vorlagen einmal über den
  Namen verknüpft, wo genau ein Stammsatz passt; die übrigen zeigen „nur Text"
  und werden beim nächsten Bearbeiten ausgewählt.
- Neu und Bearbeiten öffnen einen Dialog. Nach dem Speichern folgt bei Bedarf
  der Mitziehen-Dialog – nie zwei übereinander.
- Auch inaktive Vorlagen stehen in der Liste (abgeblendet).
- Start- und Enddaten mit zweistelligem Jahr („0026") werden beim Update auf
  20xx gesetzt; das Formular nimmt nur noch Jahre ab 2000 an.

**Haushaltsbuch: doppelt gezählte Einkäufe bereinigt.** War ein Kassenzettel
erfasst und derselbe Einkauf später per Kontoauszug importiert, ohne dass beide
abgeglichen wurden, zählte er zweimal in Saldo und Statistik. Das Update gleicht
solche Paare jetzt selbst ab – aber nur, wenn Konto, Datum und Betrag genau
übereinstimmen und es keinen zweiten Kandidaten gibt. Der Eintrag hängt danach
an der Bank-Buchung, die doppelte Buchung entfällt; Positionen und Fotos
bleiben. Alles Unklare bleibt offen in der Abgleich-Ansicht.

**Kleinigkeiten, die im Alltag stören.**

- Statistik › Kategorien: alle Kategorien mit Anteil und Summenzeile; im Ring
  die neun größten, der Rest als „Sonstige". Die Jahresauswahl aller
  Auswertungen kommt aus den Daten (sie endete bisher fest bei 2026).
- Buchungsformular: „Erweiterte Daten" statt „Zweck". Verwendungszweck und
  Mandatsreferenz sind änderbar, IBAN, Umsatzart, Bankreferenz und Empfänger
  laut Bank nur lesbar, der Kontoauszug öffnet sich über seinen Namen.
- Dokumente (Verträge, Fahrzeuge, Gebäude, Zählerfotos, Kontoauszüge) öffnen
  überall in derselben Anzeige statt als Download; auf dem Handy öffnen PDFs
  in einem neuen Tab.
- Verträge: Stammdaten bearbeiten über den Stift.
- Einstellungen: „Über diese Anwendung" steht oben; Import-Regeln sind eine
  aufklappbare Liste wie die Muster.
- Ein echter Aufklapp-Pfeil (größere Trefferfläche) ersetzt überall das kleine
  Textzeichen ▸/▾.
- Doppelte „Hilfe dazu"-Links, die nur zum selben Abschnitt wie der ?-Knopf
  führten, sind weg.

**Tabellen auf dem Handy.** Listen werden zu Karten, jede Angabe mit ihrer
Spaltenüberschrift. Tabellen mit Monaten oder Jahren als Spalten scrollen
waagerecht, die erste Spalte bleibt stehen.

## v0.8.0 — 2026-12-11

**Die Hochrechnung rechnet jetzt, was sie zeigt.** Bisher begann sie beim
ersten Buchungsjahr, die Auswahl „6/12/18/24 Monate" wirkte gar nicht,
Vorlagen mit „zweimonatlich" fehlten nach dem ersten Termin, und schon
geplante (vielleicht angepasste) Buchungen wurden übergangen.

- Sie beginnt mit den letzten drei Monaten Ist, dann folgen der laufende Monat
  und so viele Monate, wie die Auswahl sagt.
- Je Monat drei Teile übereinander: gebucht, geplante Buchungen und – nur wo
  noch keine geplante Buchung steht – aus den Vorlagen hochgerechnet. Darunter
  eine Tabelle mit allen drei Teilen und dem Ergebnis.
- Transfers zählen nicht mit, überfällige geplante Buchungen auch nicht.

**Fahrzeug: Beiträge fürs Folgejahr.** Die KFZ-Versicherung wird im Herbst
fürs nächste Jahr bezahlt und fehlte deshalb in ihrem Jahr. Je Kostenart lässt
sich jetzt „Zahlungen ab Oktober" (Juli bis Dezember) einstellen; solche
Zahlungen zählen in der Kostenrechnung des Fahrzeugs zum Folgejahr. Die
Buchung selbst bleibt, wo sie ist. Unter der Tabelle stehen die verschobenen
Zahlungen mit „→ Jahr".

**Kontoauszüge nach Rhythmus.** Statt einer festen Zahl Tage für alle Konten
steht jetzt am Konto, wie oft der Auszug kommt: monatlich, alle zwei Monate,
quartalsweise, halbjährlich, jährlich oder keiner.

- Die Erinnerung auf dem Dashboard nennt die Konten beim Namen, mit dem Datum
  des letzten Auszugs. Ein Klick öffnet den Import mit dem Konto vorgewählt.
- Die Konten-Übersicht zeigt je Konto den Stand und ab wann der nächste Auszug
  fällig ist.
- In den Einstellungen gibt es dafür eine Karenz in Tagen (Standard 10), sie
  ersetzt „Tage ohne Import".
- Beim Update bekommen Konten mit Importen „monatlich", alle anderen
  „keiner". Konten, die ihren Auszug seltener bekommen, bitte umstellen – sonst
  mahnen sie zu früh.

## v0.7.0 — 2026-12-11

**Kartenkäufe aus dem Haushaltsbuch zählen nicht mehr doppelt.** Ein Einkauf
mit Karte stand bisher zweimal im Saldo und in der Statistik: einmal als
Platzhalter aus dem Haushaltsbuch, einmal als Buchung aus dem Kontoauszug. Der
Knopf „HH" in den Buchungen verknüpfte beide nur, statt den Platzhalter zu
ersetzen, und „als abgeglichen markieren" änderte nur den Status.

- Neuer Reiter **Haushaltsbuch → Abgleich**: jeder offene Eintrag neben der
  Bank-Buchung, die am besten passt. Eindeutige Paare sind vorausgewählt, ein
  Klick gleicht alle ab; der Platzhalter verschwindet dabei.
- Der Knopf „HH" in den Buchungen gleicht jetzt genauso ab, von beiden Seiten
  aus. Je Buchung gibt es nur noch ein HHB-Abzeichen.
- Beim Update werden Altfälle bereinigt: Einträge, die nur als abgeglichen
  markiert waren, stehen wieder auf „offen" und erscheinen im Abgleich.

**Löschen einer Buchung mit Haushaltsbuch-Eintrag.** Das Löschen schlug bisher
mit einem Fehler fehl, das Mehrfach-Löschen nahm den Eintrag dagegen
unbemerkt mit. Jetzt nennt die Rückfrage den Eintrag: Ein Platzhalter nimmt
ihn samt Fotos mit, eine Bank-Buchung gibt ihn frei – er bekommt wieder einen
Platzhalter und steht auf „offen".

**Transfers.** Der Transfer-Dialog zeigt die Gegenbuchung mit Konto, Datum und
Betrag und springt auf Wunsch dorthin; das Abzeichen nennt das Gegenkonto.
Wird eine Seite gelöscht, ist die andere danach kein Transfer mehr – bisher
blieb sie markiert und fiel aus der Statistik. Beim Update werden solche
Waisen bereinigt.

**Haushaltsbuch: Einträge-Liste.** Neuer Reiter *Haushaltsbuch → Einträge*
mit allen Einträgen, 50 je Seite. Die Suche findet auch Artikel („Milch“),
dazu Filter nach Geschäft, Kategorie, Bezahlart, Abgleich, Zeitraum und „nur
mit Foto“; oben stehen Anzahl und Summe. Auf dem Handy als Karten.

**Haushaltsbuch-Eintrag aus einer Buchung anlegen.** Für Einkäufe, die nie im
Haushaltsbuch erfasst wurden, legt „HH“ an der Bank-Buchung oder „Mehrfach
bearbeiten → Haushaltsbuch-Einträge anlegen“ den Eintrag nachträglich an –
direkt an der Bank-Buchung, ohne Platzhalter, Saldo und Statistik bleiben
gleich. Der neue Statusfilter „Einkauf ohne Haushaltsbuch-Eintrag“ findet die
Kandidaten.

**Geschäft ↔ Empfänger.** Die Seite *Geschäfte* schlägt für Geschäfte ohne
Empfänger-Link einen gleichnamigen Empfänger vor; übernehmen oder ablehnen,
abgelehnte kommen nicht wieder.

**„↓ Import" an allen Buchungen, die ein Kontoauszug belegt.** Bisher fehlte
das Abzeichen bei Buchungen, die schon vorher da waren und beim Import nur
bestätigt wurden, etwa geplante Buchungen aus einer Vorlage. Jetzt steht es
dort mit der Herkunft („↓ Import · aus Vorlage"); der Tooltip nennt den
Auszug.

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
