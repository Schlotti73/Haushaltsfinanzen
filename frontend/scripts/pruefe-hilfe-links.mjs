// Prüft: Ein Hilfe-Link in einer Seite darf nicht zum selben Abschnitt führen
// wie der ?-Knopf dieser Seite (HILFE_ROUTE_ANKER). Sonst stehen zwei Wege zur
// selben Stelle nebeneinander, und der Link verspricht mehr, als er hält.
// Aufruf: npm test (im Ordner frontend).
import { readFileSync, readdirSync } from 'node:fs'
import { join, basename } from 'node:path'

const src = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const lies = (p) => readFileSync(join(src, p), 'utf8')

// Route -> Anker aus hilfeInhalte.jsx (JSX lässt sich in node nicht importieren).
const inhalte = lies('data/hilfeInhalte.jsx')
const block = inhalte.slice(inhalte.indexOf('HILFE_ROUTE_ANKER'))
const routeAnker = {}
for (const m of block.slice(0, block.indexOf('}')).matchAll(/'([^']+)':\s*'([^']+)'/g)) routeAnker[m[1]] = m[2]

// Seite -> Route aus App.jsx.
const app = lies('App.jsx')
const seiteRoute = {}
for (const m of app.matchAll(/<Route\s+(?:path="([^"]+)"|index)\s+element=\{<(\w+)/g)) {
  seiteRoute[m[2]] = m[1] ? '/' + m[1] : '/'
}

const dateien = [
  ...readdirSync(join(src, 'pages')).map(f => 'pages/' + f),
  ...readdirSync(join(src, 'components')).map(f => 'components/' + f),
].filter(f => f.endsWith('.jsx'))
const texte = Object.fromEntries(dateien.map(f => [f, lies(f)]))

// Auf welchen Routen erscheint eine Datei? Seiten direkt, Komponenten über
// die Seiten (und Komponenten), die sie importieren.
function routenVon(datei, gesehen = new Set()) {
  if (gesehen.has(datei)) return []
  gesehen.add(datei)
  const name = basename(datei, '.jsx')
  if (datei.startsWith('pages/') && seiteRoute[name]) return [seiteRoute[name]]
  const re = new RegExp(`import\\s+(?:\\{[^}]*\\b${name}\\b[^}]*\\}|${name})\\s+from\\s+'[./]+(?:components/)?${name}'`)
  return dateien.filter(f => f !== datei && re.test(texte[f])).flatMap(f => routenVon(f, gesehen))
}

const fehler = []
for (const f of dateien) {
  const anker = [...texte[f].matchAll(/openHilfe\('([^']+)'\)/g)].map(m => m[1])
  if (!anker.length) continue
  const routen = routenVon(f)
  for (const a of anker) {
    for (const r of routen) {
      if (routeAnker[r] === a) fehler.push(`${f}: Link auf „${a}“ doppelt zum ?-Knopf von ${r}`)
    }
  }
}

if (Object.keys(routeAnker).length < 10 || Object.keys(seiteRoute).length < 10) {
  console.error('Prüfung kaputt: Routen oder Anker nicht gefunden')
  process.exit(2)
}
if (fehler.length) {
  console.error(fehler.join('\n'))
  process.exit(1)
}
console.log(`Hilfe-Links: ${dateien.length} Dateien geprüft, keine doppelten.`)
