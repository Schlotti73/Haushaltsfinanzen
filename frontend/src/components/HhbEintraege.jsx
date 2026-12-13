import { useEffect, useState } from 'react'
import { haushaltsbuchApi } from '../api'
import KategorieSelect from './KategorieSelect'
import { PencilIcon } from './icons'
import Auswahl from './Auswahl'

// Eintragsliste des Haushaltsbuchs: Suche (auch in Artikelnamen), Filter,
// 50 je Seite. Die Filter bleiben beim Blättern und für die Sitzung stehen.
// Bearbeiten und Fotos laufen über die Seite (Formular und Galerie dort).

const FILTER_KEY = 'hhb_eintraege_filter'
const LEER = { suche: '', geschaeft_id: '', kategorie_id: '', bezahlart: '', abgleich_status: '', datum_von: '', datum_bis: '', nur_mit_foto: false }
const PRO_SEITE = 50

const STATUS = {
  verknuepft: { text: 'abgeglichen', cls: 'badge-green' },
  offen: { text: 'offen', cls: 'badge bg-orange-100 text-orange-800' },
  bar_ohne_konto: { text: 'bar', cls: 'badge-gray' },
}
const BEZAHLART = { karte: 'Karte', konto: 'Konto', bar: 'Bar' }

function eur(n) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n)
}

function geladenerFilter() {
  try { return { ...LEER, ...JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}') } } catch { return LEER }
}

export default function HhbEintraege({ geschaefte, kategorien, onBearbeiten, onFotos, neuLaden }) {
  const [filter, setFilter] = useState(geladenerFilter)
  const [suche, setSuche] = useState(filter.suche)
  const [seite, setSeite] = useState(1)
  const [daten, setDaten] = useState(null)
  const [filterAuf, setFilterAuf] = useState(false)

  useEffect(() => { sessionStorage.setItem(FILTER_KEY, JSON.stringify(filter)) }, [filter])

  // Suche verzögert übernehmen, sonst fragt jede Taste den Server
  useEffect(() => {
    if (suche === filter.suche) return
    const t = setTimeout(() => { setFilter(f => ({ ...f, suche })); setSeite(1) }, 300)
    return () => clearTimeout(t)
  }, [suche, filter.suche])

  useEffect(() => {
    const params = { seite, pro_seite: PRO_SEITE }
    for (const [k, v] of Object.entries(filter)) if (v !== '' && v !== false) params[k] = v
    haushaltsbuchApi.liste(params).then(r => setDaten(r.data))
  }, [filter, seite, neuLaden])

  const setF = (k, v) => { setFilter(f => ({ ...f, [k]: v })); setSeite(1) }
  const zuruecksetzen = () => { setFilter(LEER); setSuche(''); setSeite(1) }
  const aktiv = Object.entries(filter).filter(([k, v]) => k !== 'suche' && v !== '' && v !== false).length
  const seiten = daten ? Math.max(1, Math.ceil(daten.gesamt / PRO_SEITE)) : 1
  const von = (seite - 1) * PRO_SEITE + 1

  const auswahl = (id, label, wert, optionen) => (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <Auswahl id={id} titel={label} className="input" value={wert} onChange={e => setF(id.replace('hhb-f-', ''), e.target.value)}>
        <option value="">Alle</option>
        {optionen.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
      </Auswahl>
    </div>
  )

  const filterFelder = (
    <>
      {auswahl('hhb-f-geschaeft_id', 'Geschäft', filter.geschaeft_id, geschaefte.map(g => [String(g.id), g.name]))}
      <div>
        <label className="label">Kategorie</label>
        <KategorieSelect kategorien={kategorien} value={filter.kategorie_id}
          onChange={(id) => setF('kategorie_id', id ?? '')} placeholder="Alle" />
      </div>
      {auswahl('hhb-f-bezahlart', 'Bezahlart', filter.bezahlart, [['karte', 'Karte'], ['konto', 'Überweisung/Konto'], ['bar', 'Bar']])}
      {auswahl('hhb-f-abgleich_status', 'Abgleich', filter.abgleich_status, [['offen', 'offen'], ['verknuepft', 'abgeglichen'], ['bar_ohne_konto', 'bar (ohne Konto)']])}
      <div>
        <label className="label" htmlFor="hhb-f-von">Von</label>
        <input id="hhb-f-von" type="date" className="input" value={filter.datum_von} onChange={e => setF('datum_von', e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="hhb-f-bis">Bis</label>
        <input id="hhb-f-bis" type="date" className="input" value={filter.datum_bis} onChange={e => setF('datum_bis', e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-700 min-h-[44px] self-end">
        <input type="checkbox" className="haken" checked={filter.nur_mit_foto} onChange={e => setF('nur_mit_foto', e.target.checked)} />
        nur mit Foto
      </label>
      <div className="self-end">
        <button type="button" className="btn-secondary w-full justify-center" onClick={zuruecksetzen}>Filter zurücksetzen</button>
      </div>
    </>
  )

  const artikelText = (e) => (e.positionen ? `${e.positionen} Artikel` : 'keine Artikel')
  const Status = ({ s }) => { const x = STATUS[s] ?? { text: s, cls: 'badge-gray' }; return <span className={x.cls}>{x.text}</span> }
  const AusBuchung = () => (
    <span className="ml-1.5 rounded border border-gray-200 px-1 text-[11px] text-gray-500" title="Nachträglich aus einer Bank-Buchung angelegt">aus Buchung</span>
  )
  const Treffer = ({ e }) => (e.treffer ? <mark className="rounded bg-yellow-100 text-yellow-900 font-medium px-0.5">{e.treffer}</mark> : null)

  return (
    <div className="space-y-3">
      {/* Suche + Filter */}
      <div className="card p-3 space-y-3">
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="label" htmlFor="hhb-f-suche">Suche</label>
            <input id="hhb-f-suche" className="input" value={suche} onChange={e => setSuche(e.target.value)}
              placeholder="Geschäft, Notiz oder Artikel, z. B. Milch" />
          </div>
          <button type="button" className="btn-secondary self-end md:hidden min-h-[44px]" aria-expanded={filterAuf}
            onClick={() => setFilterAuf(a => !a)}>
            Filter{aktiv ? ` (${aktiv})` : ''}
          </button>
        </div>
        <div className={`${filterAuf ? 'grid' : 'hidden'} md:grid grid-cols-2 md:grid-cols-4 gap-3`}>
          {filterFelder}
        </div>
      </div>

      {daten && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold">
            {daten.gesamt === 1 ? '1 Eintrag' : `${daten.gesamt} Einträge`} · {eur(daten.summe)}{aktiv || filter.suche ? ' (gefiltert)' : ''}
          </p>
          {daten.gesamt > 0 && (
            <p className="text-xs text-gray-500">Zeigt {von}–{von + daten.items.length - 1} · {PRO_SEITE} je Seite · neueste zuerst</p>
          )}
        </div>
      )}

      {/* Tabelle ab md */}
      <div className="card p-0 overflow-x-auto hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b bg-gray-50 text-xs uppercase tracking-wide">
              <th className="px-3 py-2 font-medium">Datum</th>
              <th className="px-3 py-2 font-medium">Geschäft</th>
              <th className="px-3 py-2 font-medium">Artikel</th>
              <th className="px-3 py-2 font-medium">Bezahlt</th>
              <th className="px-3 py-2 font-medium text-right">Betrag</th>
              <th className="px-3 py-2 font-medium">Abgleich</th>
              <th className="px-3 py-2"><span className="sr-only">Aktionen</span></th>
            </tr>
          </thead>
          <tbody>
            {daten?.items.map(e => (
              <tr key={e.id} className="border-b border-gray-100 odd:bg-white even:bg-gray-50">
                <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{e.datum}</td>
                <td className="px-3 py-2 font-medium">{e.geschaeft ?? '–'}</td>
                <td className="px-3 py-2 text-gray-600">
                  {artikelText(e)}{e.treffer && <> · <Treffer e={e} /></>}
                  {e.herkunft === 'buchung' && <AusBuchung />}
                </td>
                <td className="px-3 py-2 text-gray-600">{BEZAHLART[e.bezahlart] ?? e.bezahlart}</td>
                <td className="px-3 py-2 text-right font-mono text-red-600 whitespace-nowrap">{eur(-e.betrag_gesamt)}</td>
                <td className="px-3 py-2"><Status s={e.abgleich_status} /></td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {e.fotos > 0 && <button type="button" className="btn-secondary btn-sm mr-1.5" onClick={() => onFotos(e.id)}>Fotos ({e.fotos})</button>}
                  <button type="button" className="btn-secondary btn-icon" title="Bearbeiten" aria-label="Bearbeiten" onClick={() => onBearbeiten(e.id)}><PencilIcon /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {daten && daten.gesamt === 0 && <p className="px-3 py-6 text-center text-sm text-gray-400">Keine Einträge zu diesen Filtern.</p>}
        {!daten && <p className="px-3 py-6 text-center text-sm text-gray-400">Lädt…</p>}
      </div>

      {/* Karten auf dem Handy */}
      <div className="md:hidden space-y-2">
        {daten?.items.map(e => (
          <div key={e.id} className="card p-3 space-y-1.5">
            <div className="flex justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold">{e.geschaeft ?? '–'}</span>
                <span className="ml-1.5"><Status s={e.abgleich_status} /></span>
                <div className="text-xs text-gray-500">{e.datum} · {BEZAHLART[e.bezahlart] ?? e.bezahlart} · {artikelText(e)}</div>
              </div>
              <span className="font-mono text-red-600 whitespace-nowrap">{eur(-e.betrag_gesamt)}</span>
            </div>
            {e.treffer && <div className="text-xs text-gray-600">Artikel: <Treffer e={e} /></div>}
            <div className="flex items-center justify-end gap-2">
              {e.herkunft === 'buchung' && <span className="mr-auto"><AusBuchung /></span>}
              {e.fotos > 0 && <button type="button" className="btn-secondary min-h-[44px]" onClick={() => onFotos(e.id)}>Fotos ({e.fotos})</button>}
              <button type="button" className="btn-secondary min-h-[44px] min-w-[44px] justify-center" aria-label="Bearbeiten" onClick={() => onBearbeiten(e.id)}><PencilIcon /></button>
            </div>
          </div>
        ))}
        {daten && daten.gesamt === 0 && <p className="py-6 text-center text-sm text-gray-400">Keine Einträge zu diesen Filtern.</p>}
      </div>

      {seiten > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button type="button" className="btn-secondary min-h-[44px]" disabled={seite === 1} onClick={() => setSeite(s => s - 1)}>‹ Zurück</button>
          <span className="text-sm text-gray-600">Seite {seite} von {seiten}</span>
          <button type="button" className="btn-secondary min-h-[44px]" disabled={seite === seiten} onClick={() => setSeite(s => s + 1)}>Weiter ›</button>
        </div>
      )}
    </div>
  )
}
