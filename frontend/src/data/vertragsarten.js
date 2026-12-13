// Die feste Liste der Vertragsarten und ihrer Zusatzfelder.
//
// Das Backend kennt nur die Schlüssel (VERTRAGSARTEN in backend/app/schemas.py)
// und speichert die Zusatzfelder als JSON in `vertraege.zusatz`. Welche Felder
// es je Art gibt, steht nur hier – ein neues Feld braucht so keine Migration.
// Gelesen wird im Backend nur `preisgarantie_bis` (Erinnerung auf dem Dashboard).
//
// `bezug` sagt, wozu ein Vertrag dieser Art gehören kann:
//   'wahl'     – Fahrzeug oder Gebäude (Versicherung, Öffentliche Abgabe)
//   'gebaeude' – nur Gebäude (Energie, Miete)
//   'fahrzeug' – nur Fahrzeug (Kredit / Leasing)
//   null       – weder noch
//
// Ein Feld mit `nurWenn` erscheint nur, wenn die Bedingung auf die übrigen
// Zusatzfelder zutrifft (SF-Klassen nur bei Sparte Kfz).

const SPARTEN = [
  'Kfz', 'Haftpflicht', 'Hausrat', 'Wohngebäude', 'Rechtsschutz', 'Leben/Rente',
  'Berufsunfähigkeit', 'Unfall', 'Kranken-Zusatz', 'Sonstige',
]
const MEDIEN = ['Strom', 'Gas', 'Wasser', 'Wärme', 'PV-Einspeisung']
const ABGABEARTEN = [
  'Grundsteuer', 'Abfall', 'Kfz-Steuer', 'Rundfunkbeitrag', 'Abwasser', 'Straßenreinigung', 'Sonstige',
]

const istKfz = (z) => z.sparte === 'Kfz'

export const VERTRAGSARTEN = [
  {
    id: 'versicherung', label: 'Versicherung', klasse: 'bg-blue-100 text-blue-800', bezug: 'wahl',
    unterart: (z) => z.sparte || null,
    felder: [
      { key: 'sparte', label: 'Sparte', typ: 'auswahl', optionen: SPARTEN },
      { key: 'selbstbeteiligung', label: 'Selbstbeteiligung', typ: 'betrag', einheit: '€' },
      { key: 'deckungssumme', label: 'Deckungssumme', typ: 'betrag', einheit: '€' },
      { key: 'sf_haftpflicht', label: 'SF-Klasse Haftpflicht', typ: 'text', nurWenn: istKfz },
      { key: 'sf_vollkasko', label: 'SF-Klasse Vollkasko', typ: 'text', nurWenn: istKfz },
      { key: 'jahresfahrleistung', label: 'Jahresfahrleistung', typ: 'zahl', einheit: 'km', nurWenn: istKfz },
      { key: 'kasko', label: 'Kasko-Umfang', typ: 'auswahl', optionen: ['keine', 'Teilkasko', 'Vollkasko'], nurWenn: istKfz },
    ],
  },
  {
    id: 'energie', label: 'Energie', klasse: 'bg-amber-100 text-amber-800', bezug: 'gebaeude',
    unterart: (z) => z.medium || null,
    felder: [
      { key: 'medium', label: 'Medium', typ: 'auswahl', optionen: MEDIEN },
      { key: 'zaehlernummer', label: 'Zählernummer', typ: 'text' },
      { key: 'malo_id', label: 'Marktlokations-ID', typ: 'text' },
      { key: 'arbeitspreis', label: 'Arbeitspreis', typ: 'zahl', einheit: 'ct/kWh' },
      { key: 'grundpreis', label: 'Grundpreis', typ: 'betrag', einheit: '€/Monat' },
      { key: 'preisgarantie_bis', label: 'Preisgarantie bis', typ: 'datum' },
    ],
  },
  {
    id: 'telekom', label: 'Telekommunikation', klasse: 'bg-violet-100 text-violet-800', bezug: null,
    unterart: (z) => z.tarif || null,
    felder: [
      { key: 'rufnummer', label: 'Rufnummer', typ: 'text' },
      { key: 'tarif', label: 'Tarif', typ: 'text' },
      { key: 'datenvolumen', label: 'Datenvolumen', typ: 'text' },
      { key: 'bandbreite', label: 'Bandbreite', typ: 'text' },
    ],
  },
  {
    id: 'abo', label: 'Abo / Mitgliedschaft', klasse: 'bg-pink-100 text-pink-800', bezug: null,
    unterart: () => null,
    felder: [
      { key: 'mitgliedsnummer', label: 'Mitgliedsnummer', typ: 'text' },
      { key: 'leistungsumfang', label: 'Leistungsumfang', typ: 'text' },
    ],
  },
  {
    id: 'kredit', label: 'Kredit / Leasing', klasse: 'bg-indigo-100 text-indigo-800', bezug: 'fahrzeug',
    unterart: () => null,
    felder: [
      { key: 'nettodarlehen', label: 'Nettodarlehen / Fahrzeugwert', typ: 'betrag', einheit: '€' },
      { key: 'sollzins', label: 'Sollzins', typ: 'zahl', einheit: '%' },
      { key: 'restwert', label: 'Restwert / Schlussrate', typ: 'betrag', einheit: '€' },
      { key: 'freikilometer', label: 'Freikilometer (Leasing)', typ: 'zahl', einheit: 'km' },
    ],
  },
  {
    id: 'miete', label: 'Miete / Pacht', klasse: 'bg-green-100 text-green-800', bezug: 'gebaeude',
    unterart: () => null,
    felder: [
      { key: 'kaltmiete', label: 'Kaltmiete', typ: 'betrag', einheit: '€' },
      { key: 'nk_vorauszahlung', label: 'Nebenkostenvorauszahlung', typ: 'betrag', einheit: '€' },
      { key: 'kaution', label: 'Kaution', typ: 'betrag', einheit: '€' },
      { key: 'wohnflaeche', label: 'Wohnfläche', typ: 'zahl', einheit: 'm²' },
    ],
  },
  {
    id: 'abgabe', label: 'Öffentliche Abgabe', klasse: 'bg-gray-200 text-gray-800', bezug: 'wahl',
    unterart: (z) => z.abgabeart || null,
    felder: [
      { key: 'abgabeart', label: 'Abgabeart', typ: 'auswahl', optionen: ABGABEARTEN },
      { key: 'hebesatz', label: 'Hebesatz', typ: 'zahl', einheit: '%' },
      { key: 'messbetrag', label: 'Messbetrag', typ: 'betrag', einheit: '€' },
      { key: 'behaelter', label: 'Behältergröße', typ: 'zahl', einheit: 'l', nurWenn: (z) => z.abgabeart === 'Abfall' },
    ],
  },
  {
    id: 'sonstiges', label: 'Sonstiges', klasse: 'bg-gray-100 text-gray-600', bezug: null,
    unterart: () => null,
    felder: [],
  },
]

const NACH_ID = Object.fromEntries(VERTRAGSARTEN.map((a) => [a.id, a]))

export function vertragsart(id) {
  return NACH_ID[id] || NACH_ID.sonstiges
}

/** Die Felder, die für diese Art und diese Werte gerade gelten. */
export function sichtbareFelder(artId, zusatz) {
  const z = zusatz || {}
  return vertragsart(artId).felder.filter((f) => !f.nurWenn || f.nurWenn(z))
}

/** Nur die Felder der Art, leere Werte weg – damit beim Wechsel der Art
 *  keine Reste der vorigen Art im JSON stehen bleiben. */
export function zusatzBereinigt(artId, zusatz) {
  const erg = {}
  for (const f of sichtbareFelder(artId, zusatz)) {
    const wert = (zusatz || {})[f.key]
    if (wert !== undefined && wert !== null && String(wert).trim() !== '') erg[f.key] = wert
  }
  return Object.keys(erg).length ? erg : null
}

/** Ein Zusatzwert zum Anzeigen, mit Einheit und deutschem Datum. */
export function zusatzText(feld, wert) {
  if (wert === undefined || wert === null || wert === '') return null
  if (feld.typ === 'datum') {
    const [j, m, t] = String(wert).slice(0, 10).split('-')
    return `${t}.${m}.${j}`
  }
  if (feld.typ === 'betrag') {
    const n = Number(wert)
    const zahl = Number.isNaN(n) ? wert : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return feld.einheit && feld.einheit !== '€' ? `${zahl} ${feld.einheit}` : `${zahl} €`
  }
  if (feld.typ === 'zahl') {
    const n = Number(wert)
    const zahl = Number.isNaN(n) ? wert : n.toLocaleString('de-DE')
    return feld.einheit ? `${zahl} ${feld.einheit}` : zahl
  }
  return String(wert)
}
