// Seitenmenue: feste Struktur und der Abgleich mit der eigenen Anordnung.
//
// Gespeichert wird pro Benutzer (benutzer.menue), und zwar nur, was der
// Benutzer verstellt hat: Reihenfolge der Gruppen, Reihenfolge der Eintraege
// je Gruppe, Reihenfolge im Admin-Block und die ausgeblendeten Eintraege.
// Kennung eines Eintrags ist sein Pfad - so passen auch die frueheren
// localStorage-Werte ("versteckte_module") ohne Umrechnung.
//
// Fest sind: Dashboard (oben, nie ausblendbar), der Admin-Block (am Ende,
// sortierbar, nicht ausblendbar) und die Hilfe (im Fussbereich). Ein Eintrag
// wandert nie in eine andere Gruppe.

export const DASHBOARD = { to: '/', label: 'Dashboard', end: true }
export const HILFE = { to: '/hilfe', label: 'Hilfe' }

export const GRUPPEN = [
  { id: 'ueberblick', label: 'Überblick', eintraege: [
    { to: '/liquiditaet', label: 'Liquidität' },
    { to: '/statistik', label: 'Statistik' },
  ] },
  { id: 'erfassen', label: 'Erfassen', eintraege: [
    { to: '/buchungen', label: 'Buchungen' },
    { to: '/haushaltsbuch', label: 'Haushaltsbuch' },
    { to: '/import', label: 'Kontoauszug-Import' },
    { to: '/amazon-bestellungen', label: 'Amazon-Bestellungen' },
    { to: '/wiederkehrend', label: 'Wiederkehrend' },
  ] },
  { id: 'bereiche', label: 'Bereiche', eintraege: [
    { to: '/vertraege', label: 'Verträge' },
    { to: '/projekte', label: 'Projekte' },
    { to: '/gebaeude', label: 'Gebäude' },
    { to: '/fahrzeuge', label: 'Fahrzeuge' },
  ] },
  { id: 'stammdaten', label: 'Stammdaten', eintraege: [
    { to: '/konten', label: 'Konten' },
    { to: '/kategorien', label: 'Kategorien' },
    { to: '/geschaefte', label: 'Geschäfte' },
    { to: '/empfaenger', label: 'Empfänger' },
  ] },
]

export const ADMIN = [
  { to: '/benutzer', label: 'Benutzer' },
  { to: '/einstellungen', label: 'Einstellungen' },
]

// Alle Seiten flach, fuer den Fenstertitel
export const ALLE_EINTRAEGE = [
  DASHBOARD, ...GRUPPEN.flatMap(g => g.eintraege), ADMIN[0], ADMIN[1], HILFE,
]

const EINTRAG = Object.fromEntries(ALLE_EINTRAEGE.map(e => [e.to, e]))
const AUSBLENDBAR = new Set(GRUPPEN.flatMap(g => g.eintraege.map(e => e.to)))

export function standardAnordnung() {
  return {
    gruppen: GRUPPEN.map(g => g.id),
    eintraege: Object.fromEntries(GRUPPEN.map(g => [g.id, g.eintraege.map(e => e.to)])),
    admin: ADMIN.map(e => e.to),
    versteckt: [],
  }
}

// Gespeicherte Reihenfolge, bereinigt: Unbekanntes faellt raus, was in der
// Standard-Liste neu ist, kommt ans Ende.
function reihenfolge(gespeichert, standard) {
  const bekannt = new Set(standard)
  const liste = Array.isArray(gespeichert)
    ? gespeichert.filter((x, i) => bekannt.has(x) && gespeichert.indexOf(x) === i)
    : []
  return [...liste, ...standard.filter(x => !liste.includes(x))]
}

// Macht aus dem, was in der Datenbank steht (oder null), eine vollstaendige
// Anordnung, die zur aktuellen Struktur passt.
export function abgleichen(gespeichert) {
  const std = standardAnordnung()
  const m = gespeichert && typeof gespeichert === 'object' ? gespeichert : {}
  return {
    gruppen: reihenfolge(m.gruppen, std.gruppen),
    eintraege: Object.fromEntries(std.gruppen.map(g => [g, reihenfolge(m.eintraege?.[g], std.eintraege[g])])),
    admin: reihenfolge(m.admin, std.admin),
    versteckt: Array.isArray(m.versteckt) ? m.versteckt.filter(x => AUSBLENDBAR.has(x)) : [],
  }
}

export const eintrag = (to) => EINTRAG[to]
export const ausblendbar = (to) => AUSBLENDBAR.has(to)
export const gruppenLabel = (id) => GRUPPEN.find(g => g.id === id)?.label ?? id

// Ein Element in einer Liste um eine Stelle verschieben
export function tauschen(liste, index, richtung) {
  const ziel = index + richtung
  if (ziel < 0 || ziel >= liste.length) return liste
  const neu = liste.slice()
  ;[neu[index], neu[ziel]] = [neu[ziel], neu[index]]
  return neu
}

// Beim Ziehen: `id` an die Stelle von `ziel` setzen
export function verschieben(liste, id, ziel) {
  if (id === ziel) return liste
  const nachVorn = liste.indexOf(id) > liste.indexOf(ziel)
  const neu = liste.filter(x => x !== id)
  const i = neu.indexOf(ziel)
  neu.splice(nachVorn ? i : i + 1, 0, id)
  return neu
}
