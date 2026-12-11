import { useEffect, useMemo, useState } from 'react'
import { haushaltsbuchApi } from '../api'

// Abgleich-Ansicht des Haushaltsbuchs: jeder offene Eintrag neben seiner
// besten Bank-Buchung. Solange beide bestehen, zaehlt der Einkauf doppelt -
// Abgleichen haengt den Eintrag an die Bank-Buchung und loescht den
// Platzhalter (backend/app/services/hhb_deckung.py). Die Passung kommt vom
// Server (services/hhb_match.py: abgleich_liste); vorausgewaehlt werden nur
// eindeutige Paare, alles andere hakt man bewusst selbst an.

const PASSUNG = {
  eindeutig: { text: 'eindeutig', cls: 'bg-green-100 text-green-800' },
  mehrdeutig: { text: 'mehrdeutig', cls: 'bg-amber-100 text-amber-800' },
  name_abweichend: { text: 'Geschäft unklar', cls: 'bg-amber-100 text-amber-800' },
  betrag_abweichend: { text: 'Betrag abweichend', cls: 'bg-amber-100 text-amber-800' },
  kein_treffer: { text: 'kein Treffer', cls: 'bg-gray-100 text-gray-600' },
}

function fmt(n) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n)
}

function abstandText(t) {
  if (t == null) return ''
  if (t === 0) return 'am selben Tag'
  if (t < 0) return `${-t} Tag${t === -1 ? '' : 'e'} vorher`
  return `${t} Tag${t === 1 ? '' : 'e'} später`
}

export default function HhbAbgleich({ konten, onGeaendert }) {
  const [zeilen, setZeilen] = useState(null)
  const [an, setAn] = useState(new Set())
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState(null)

  const kontoName = (id) => konten.find(k => k.id === id)?.name ?? '–'

  const laden = async () => {
    const r = await haushaltsbuchApi.abgleich()
    setZeilen(r.data)
    setAn(new Set(r.data.filter(z => z.passung === 'eindeutig').map(z => z.eintrag_id)))
  }
  useEffect(() => { laden() }, [])

  const eindeutige = useMemo(() => (zeilen || []).filter(z => z.passung === 'eindeutig'), [zeilen])
  const mitTreffer = (zeilen || []).filter(z => z.buchung_id)
  const gewaehlt = mitTreffer.filter(z => an.has(z.eintrag_id))
  const alleEindeutigAn = eindeutige.length > 0 && eindeutige.every(z => an.has(z.eintrag_id))

  const umschalten = (id) => setAn(prev => {
    const neu = new Set(prev)
    neu.has(id) ? neu.delete(id) : neu.add(id)
    return neu
  })
  const alleUmschalten = () => setAn(prev => {
    const neu = new Set(prev)
    eindeutige.forEach(z => (alleEindeutigAn ? neu.delete(z.eintrag_id) : neu.add(z.eintrag_id)))
    return neu
  })

  const abgleichen = async () => {
    if (!gewaehlt.length) return
    setLaeuft(true)
    try {
      const r = await haushaltsbuchApi.abgleichAusfuehren(
        gewaehlt.map(z => ({ eintrag_id: z.eintrag_id, buchung_id: z.buchung_id })),
      )
      const { abgeglichen, fehler } = r.data
      setMeldung({
        ok: fehler.length === 0,
        text: `${abgeglichen} ${abgeglichen === 1 ? 'Eintrag' : 'Einträge'} abgeglichen – diese Einkäufe zählen jetzt nur noch einmal.`
          + (fehler.length ? ` Übersprungen: ${fehler.join('; ')}` : ''),
      })
      await laden()
      onGeaendert?.()
    } finally {
      setLaeuft(false)
    }
  }

  if (zeilen === null) return <p className="text-gray-400">Lädt…</p>

  const doppelt = mitTreffer.length
  return (
    <div className="space-y-4">
      {zeilen.length === 0 ? (
        <div className="card p-6 text-center text-gray-500">
          Alles abgeglichen – kein Einkauf wartet auf seine Bank-Buchung.
        </div>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-900">
            {zeilen.length} {zeilen.length === 1 ? 'Eintrag steht' : 'Einträge stehen'} noch auf {zeilen.length === 1 ? 'seinem' : 'ihrem'} Platzhalter
            {doppelt > 0 && ` – ${doppelt} davon ${doppelt === 1 ? 'hat' : 'haben'} schon eine passende Bank-Buchung`}.
          </p>
          <p className="mt-1 text-xs text-amber-900">
            Solange beide bestehen, zählt der Einkauf doppelt im Saldo und in der Statistik.
            Abgleichen hängt den Eintrag an die Bank-Buchung und löscht den Platzhalter.
          </p>
        </div>
      )}

      {meldung && (
        <div className={`rounded px-4 py-3 text-sm border ${meldung.ok ? 'bg-green-50 text-green-800 border-green-200' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>
          {meldung.text}
        </div>
      )}

      {zeilen.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" className="haken" checked={alleEindeutigAn} onChange={alleUmschalten} disabled={!eindeutige.length} />
              Alle mit eindeutigem Treffer auswählen ({eindeutige.length})
            </label>
            <button type="button" className="btn-primary" disabled={!gewaehlt.length || laeuft} onClick={abgleichen}>
              {laeuft ? 'Gleicht ab…' : `Ausgewählte abgleichen (${gewaehlt.length})`}
            </button>
          </div>

          <div className="card p-0 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2 w-10"><span className="sr-only">Auswahl</span></th>
                  <th className="px-3 py-2 text-left">Haushaltsbuch-Eintrag</th>
                  <th className="px-1 py-2 w-6" aria-hidden="true"></th>
                  <th className="px-3 py-2 text-left">Bester Treffer auf dem Konto</th>
                  <th className="px-3 py-2 text-left w-36">Passung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {zeilen.map(z => {
                  const p = PASSUNG[z.passung] ?? PASSUNG.kein_treffer
                  const markiert = z.buchung_id && an.has(z.eintrag_id)
                  return (
                    <tr key={z.eintrag_id} className={markiert ? 'bg-blue-50' : 'odd:bg-white even:bg-gray-50'}>
                      <td className="px-3 py-2">
                        {z.buchung_id && (
                          <input type="checkbox" className="haken" checked={!!markiert}
                            onChange={() => umschalten(z.eintrag_id)}
                            aria-label={`${z.geschaeft || 'Eintrag'} vom ${z.datum} abgleichen`} />
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{z.geschaeft || '–'} <span className="font-normal text-gray-500">· {z.datum}</span></div>
                        <div className="text-xs text-gray-500">
                          {fmt(z.betrag)} {z.bezahlart} · {z.positionen} Positionen{z.fotos ? ` · ${z.fotos} Foto${z.fotos === 1 ? '' : 's'}` : ''}
                        </div>
                      </td>
                      <td className="px-1 py-2 text-gray-400 text-center" aria-hidden="true">→</td>
                      <td className="px-3 py-2">
                        {z.buchung_id ? (
                          <>
                            <div className="font-mono text-xs">
                              {z.buchung_datum} {z.buchung_empfaenger || '–'}{' '}
                              <span className="text-red-600 font-semibold whitespace-nowrap">{fmt(z.buchung_betrag)}</span>
                            </div>
                            <div className="text-xs text-gray-500">
                              {kontoName(z.buchung_konto_id)} · {abstandText(z.abstand_tage)}
                              {z.passung === 'mehrdeutig' && z.anzahl > 1 ? ` · ${z.anzahl} Kandidaten` : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-gray-500">Kein Treffer – bleibt offen bis zum nächsten Import</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`badge ${p.cls}`}>{p.text}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-gray-500">
            „Eindeutig“ heißt: gleicher Betrag, Bank-Buchung 1 Tag vor bis 6 Tage nach dem Einkauf, das Geschäft
            passt zum Empfänger, und es gibt nur diesen einen Kandidaten. Alles andere bitte einzeln prüfen und anhaken.
          </p>
        </>
      )}
    </div>
  )
}
