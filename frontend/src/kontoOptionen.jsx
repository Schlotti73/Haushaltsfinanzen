// Konten als <optgroup> nach Kontoart, fuer <Auswahl> (und jedes <select>).
//
// Reihenfolge wie auf dem Dashboard: Girokonten, Sparkonten, Darlehen,
// Kredite, Depots; innerhalb einer Gruppe in der Reihenfolge, in der die
// Schnittstelle die Konten liefert (nach Name, wie auf dem Dashboard).
// Inaktive stehen in einer eigenen Gruppe am Ende - in Filtern sind das alle
// inaktiven, in Formularen (vorher durch auswaehlbareKonten) nur das gerade
// gewaehlte. Leere Gruppen entfallen.
//
// Bewusst eine Funktion und keine Komponente: <Auswahl> liest seine Kinder
// als <option>/<optgroup>, eine Zwischen-Komponente saehe es nicht.

const ARTEN = [
  ['giro', 'Girokonten'],
  ['spar', 'Sparkonten'],
  ['darlehen', 'Darlehen'],
  ['kredit', 'Kredite'],
  ['depot', 'Depots'],
]

export function kontoOptionen(konten, beschriftung = (k) => k.name) {
  const aktiv = konten.filter(k => k.aktiv !== false)
  const gruppen = ARTEN.map(([typ, titel]) => [titel, aktiv.filter(k => k.typ === typ)])
  const bekannt = new Set(ARTEN.map(([typ]) => typ))
  gruppen.push(['Weitere', aktiv.filter(k => !bekannt.has(k.typ))])
  gruppen.push(['Inaktiv', konten.filter(k => k.aktiv === false)])
  return gruppen
    .filter(([, liste]) => liste.length)
    .map(([titel, liste]) => (
      <optgroup key={titel} label={titel}>
        {liste.map(k => <option key={k.id} value={k.id}>{beschriftung(k)}</option>)}
      </optgroup>
    ))
}
