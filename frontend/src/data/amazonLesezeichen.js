// Lesezeichen für „Meine Bestellungen“ bei Amazon.
//
// Läuft auf amazon.de, nicht in dieser App: es liest die angezeigte Seite und
// legt die Bestellungen als JSON in die Zwischenablage. In der App fügt man sie
// mit Strg+V ein. Es sendet nichts ins Internet und braucht keine Verbindung
// zur App.
//
// Absichtlich als Zeichenkette und in altem JavaScript (var, function): der
// Code wird nicht von Vite übersetzt, sondern 1:1 in die Lesezeichen-URL
// geschrieben und muss für sich allein lauffähig sein.
//
// So findet es die Bestellungen, ohne sich auf Amazons CSS-Klassen zu
// verlassen:
// - Ausgangspunkt ist jedes kleinste Element, dessen Text „Bestellnr.“ und genau
//   eine Bestellnummer enthält (der Kopf einer Bestellkarte).
// - Von dort geht es nach oben, solange der Text nur diese eine Nummer
//   enthält: das ist die ganze Karte samt Lieferungen.
// - Datum und Summe stehen im Kartentext unter „Bestellung aufgegeben“ und
//   „Summe“, der Lieferstatus als eigene Zeile („Zugestellt: …“).
// - Artikel sind die Links der Karte auf eine Produktseite (/dp/, /gp/product/)
//   mit Text; Bild-Links haben keinen Text und fallen weg.

export const LESEZEICHEN_FORMAT = 'haushaltsfinanzen-amazon'

const QUELLE = String.raw`(function(){
var NR=/(\d{3}|D01)-\d{7}-\d{7}/g;
function nrs(t){var m=(t||'').match(NR)||[],u=[];for(var i=0;i<m.length;i++){if(u.indexOf(m[i])<0)u.push(m[i])}return u}
var alle=[].slice.call(document.querySelectorAll('span,div,bdi,li,p,a'));
var koepfe=alle.filter(function(e){var t=e.textContent||'';return t.length<300&&/bestellnr/i.test(t)&&nrs(t).length===1});
koepfe=koepfe.filter(function(e){return !koepfe.some(function(o){return o!==e&&e.contains(o)})});
var aus=[],gesehen={};
koepfe.forEach(function(e){
var nr=nrs(e.textContent)[0];if(gesehen[nr])return;gesehen[nr]=1;
var k=e;while(k.parentElement&&k.parentElement!==document.body&&nrs(k.parentElement.textContent).length<=1){k=k.parentElement}
var zeilen=(k.innerText||'').split('\n').map(function(z){return z.replace(/\s+/g,' ').trim()}).filter(Boolean);
var datum=null,summe=null,status=[];
for(var i=0;i<zeilen.length;i++){var z=zeilen[i];
if(!datum&&/bestellung aufgegeben/i.test(z)){var r=z.replace(/bestellung aufgegeben/i,'').trim()||zeilen[i+1]||'';var m=r.match(/\d{1,2}\.\s*[^\s\d]+\s+\d{4}/);if(m)datum=m[0]}
if(summe===null&&/^summe:?$/i.test(z)){summe=zeilen[i+1]||null}else if(summe===null&&/^summe:?\s/i.test(z)){summe=z.replace(/^summe:?\s*/i,'')}
if(z.length<90&&!/^Lieferung verfolgen$/i.test(z)&&/^(Zugestellt|Storniert|Erstattet|Rücksendung|Rückerstattung|Unterwegs|Zustellung|Geliefert|Versandt|Verschickt|Lieferung|Ersetzt|Bestellt|Wird)/.test(z)&&status.indexOf(z)<0)status.push(z)}
var artikel=[];
[].slice.call(k.querySelectorAll('a[href]')).forEach(function(a){
var h=a.getAttribute('href')||'',t=(a.innerText||a.textContent||'').replace(/\s+/g,' ').trim();
if(t.length<3||!/\/(dp|gp\/product|gp\/video\/detail|gp\/aw\/d)\//.test(h))return;
if(/^(Nochmals kaufen|Artikel erneut kaufen|Erneut kaufen|Ansehen|Jetzt ansehen|Anhören|Jetzt lesen|Lesen)$/i.test(t))return;
if(artikel.indexOf(t)<0)artikel.push(t)});
aus.push({nr:nr,datum:datum,summe:summe,status:status,artikel:artikel})});
if(!aus.length){alert('Haushaltsfinanzen: Auf dieser Seite wurden keine Bestellungen gefunden. Bitte „Meine Bestellungen“ in der Desktop-Ansicht öffnen – oder Screenshots verwenden.');return}
var daten=JSON.stringify({format:'haushaltsfinanzen-amazon',version:1,bestellungen:aus});
var fertig=function(){alert('Haushaltsfinanzen: '+aus.length+' Bestellungen kopiert. Jetzt in Haushaltsfinanzen unter Amazon-Bestellungen mit Strg+V einfügen.')};
var notfall=function(){window.prompt('Haushaltsfinanzen: Bitte mit Strg+C kopieren und in der App einfügen.',daten)};
if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(daten).then(fertig,notfall)}else{notfall()}
})()`

export const LESEZEICHEN_QUELLE = QUELLE

// Lesezeichen-URL. React 19 blockiert javascript:-URLs in href; die Seite setzt
// das Attribut deshalb selbst per ref (siehe pages/Amazon.jsx).
export const LESEZEICHEN_URL = 'javascript:' + encodeURIComponent(QUELLE.replace(/\n/g, ''))
