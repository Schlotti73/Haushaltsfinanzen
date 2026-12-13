import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { amazonApi, buchungenApi, kategorienApi } from '../api'
import KategorieSelect from '../components/KategorieSelect'
import Modal from '../components/Modal'
import { useConfirm } from '../components/useConfirm'
import { LESEZEICHEN_FORMAT, LESEZEICHEN_URL } from '../data/amazonLesezeichen'

// Amazon-Bestellungen: Bestellungen aus „Meine Bestellungen“ einlesen und über
// die Bestellnummer mit den Abbuchungen verbinden. Die Artikel erscheinen dann
// unter der Buchung; die Notiz bleibt unberührt. Regeln: services/amazon.py.

const euro = (x) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(x)
const datum = (iso) => (iso ? iso.split('-').reverse().join('.') : '–')
const fehlerText = (e, vorgabe) => e?.response?.data?.detail || vorgabe
const bestellungen = (n) => `${n} ${n === 1 ? 'Bestellung' : 'Bestellungen'}`

const ART = {
  zugeordnet: { text: 'zugeordnet', cls: 'badge-green' },
  teil: { text: 'Teillieferung', cls: 'badge-blue' },
  wartet: { text: 'wartet auf Abbuchung', cls: 'badge bg-amber-100 text-amber-800' },
  ohne: { text: 'ohne Abbuchung', cls: 'badge-gray' },
}

function ArtBadge({ z }) {
  const a = ART[z.art] ?? ART.ohne
  let text = a.text
  if (z.art === 'teil') text = `${z.abbuchungen} Abbuchungen`
  if (z.art === 'ohne' && z.anders_bezahlt) text = 'anders bezahlt'
  return <span className={a.cls}>{text}</span>
}

function SummenHinweis({ z }) {
  if (z.summe_passt == null || z.art === 'zugeordnet' && z.summe_passt) return null
  return z.summe_passt
    ? <span className="text-xs text-green-700">Summe passt</span>
    : <span className="text-xs text-amber-700">Summe weicht ab</span>
}

// Für die Anzeige „ohne Abbuchung“: warum keine kommt.
function ohneGrund(b) {
  if (b.anders_bezahlt) return 'von Hand als anders bezahlt markiert (Konto außerhalb der App, Gutschein)'
  if ((b.status || []).some((s) => s.toLowerCase().startsWith('storniert'))) return 'storniert, nicht berechnet'
  if (b.summe_text) return `bezahlt mit ${b.summe_text}`
  return 'keine Summe in Euro'
}

// Die Vorschau zurück in die Eingabeform (für erneute Vorschau und Übernehmen)
const roh = (b) => ({
  nr: b.nr, datum: b.datum, summe: b.summe, summe_text: b.summe_text, status: b.status, artikel: b.artikel,
})

// ── Reiter Einlesen ─────────────────────────────────────────────────────────

function Lesezeichen() {
  const ref = useRef(null)
  // React 19 lässt javascript:-URLs nicht als href zu; das Attribut wird
  // deshalb direkt gesetzt. Ein Klick hier in der App soll nichts auslösen.
  useEffect(() => { ref.current?.setAttribute('href', LESEZEICHEN_URL) }, [])
  return (
    <a ref={ref} draggable="true" onClick={(e) => e.preventDefault()}
      title="In die Lesezeichenleiste ziehen"
      className="inline-flex min-h-[36px] items-center gap-1.5 self-start rounded-full bg-gray-900 px-3 py-1.5 text-sm font-medium text-white cursor-grab">
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
      </svg>
      Amazon → Haushaltsfinanzen
    </a>
  )
}

function Einlesen({ onUebernommen }) {
  const [weg, setWeg] = useState('lesezeichen')
  const [zeilen, setZeilen] = useState([])
  const [quelle, setQuelle] = useState(null)
  const [info, setInfo] = useState(null)
  const [laden, setLaden] = useState(false)
  const [fehler, setFehler] = useState(null)
  const [erfolg, setErfolg] = useState(null)
  const dateiRef = useRef(null)

  const zeigeVorschau = useCallback(async (neu, neueQuelle, neueInfo) => {
    setLaden(true); setFehler(null); setErfolg(null)
    try {
      // Mehrfach einfügen (weitere Seiten/Bilder) sammelt; die Vorschau führt
      // gleiche Bestellnummern zusammen.
      const r = await amazonApi.vorschau([...zeilen.map(roh), ...neu])
      setZeilen(r.data.bestellungen)
      setQuelle((q) => (q && q !== neueQuelle ? 'gemischt' : neueQuelle))
      setInfo(neueInfo)
    } catch (e) {
      setFehler(fehlerText(e, 'Die Bestellungen ließen sich nicht lesen.'))
    } finally { setLaden(false) }
  }, [zeilen])

  const bilderLesen = useCallback(async (dateien) => {
    if (!dateien.length) return
    setLaden(true); setFehler(null); setErfolg(null)
    try {
      const r = await amazonApi.screenshot(dateien)
      const d = r.data
      await zeigeVorschau(d.bestellungen.map(roh), 'screenshot',
        `${bestellungen(d.bestellungen.length)} auf ${dateien.length} ${dateien.length === 1 ? 'Bild' : 'Bildern'} erkannt`
        + (d.doppelt ? `, ${d.doppelt} doppelt` : '') + ` · Texterkennung ${String(d.sekunden).replace('.', ',')} s`
        + (d.hinweise?.length ? ` · ${d.hinweise.join(' ')}` : ''))
    } catch (e) {
      setFehler(fehlerText(e, 'Auf dem Bild wurden keine Bestellungen erkannt.'))
      setLaden(false)
    }
  }, [zeigeVorschau])

  const textLesen = useCallback((text) => {
    let daten
    try { daten = JSON.parse(text) } catch { daten = null }
    if (!daten || daten.format !== LESEZEICHEN_FORMAT || !Array.isArray(daten.bestellungen)) {
      setFehler('In der Zwischenablage stehen keine Bestellungen. Erst bei Amazon das Lesezeichen anklicken, dann hier einfügen.')
      return
    }
    zeigeVorschau(daten.bestellungen, 'lesezeichen',
      `${bestellungen(daten.bestellungen.length)} aus der Zwischenablage · direkt aus der Amazon-Seite, ohne Texterkennung`)
  }, [zeigeVorschau])

  // Strg+V auf der ganzen Seite, solange dieser Reiter offen ist - außer in
  // Eingabefeldern, dort bleibt Einfügen normales Einfügen.
  useEffect(() => {
    const handler = (e) => {
      const ziel = e.target
      if (ziel?.closest?.('input, textarea, [contenteditable="true"]')) return
      const items = [...(e.clipboardData?.items || [])]
      const bilder = items.filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean)
      if (bilder.length) { e.preventDefault(); bilderLesen(bilder); return }
      const text = e.clipboardData?.getData('text/plain')
      if (text) { e.preventDefault(); textLesen(text) }
    }
    document.addEventListener('paste', handler)
    return () => document.removeEventListener('paste', handler)
  }, [bilderLesen, textLesen])

  const uebernehmen = async () => {
    setLaden(true); setFehler(null)
    try {
      const r = await amazonApi.uebernehmen(zeilen.map(roh), quelle === 'screenshot' ? 'screenshot' : 'lesezeichen')
      const d = r.data
      setErfolg(`Übernommen: ${d.neu} neu, ${d.aktualisiert} aktualisiert. ${d.buchungen_mit_artikeln} Buchungen tragen jetzt ihre Artikel.`)
      setZeilen([]); setInfo(null); setQuelle(null)
      onUebernommen?.()
    } catch (e) {
      setFehler(fehlerText(e, 'Übernehmen ist fehlgeschlagen.'))
    } finally { setLaden(false) }
  }

  const verwerfen = () => { setZeilen([]); setInfo(null); setQuelle(null); setFehler(null) }
  const anzahl = (art) => zeilen.filter((z) => (art === 'zugeordnet' ? ['zugeordnet', 'teil'].includes(z.art) : z.art === art)).length

  return (
    <div className="space-y-4">
      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-gray-900">Bestellungen holen</h2>
          <div role="group" aria-label="Weg" className="flex overflow-hidden rounded border border-gray-300">
            {[['lesezeichen', 'Lesezeichen (empfohlen)'], ['screenshot', 'Screenshots']].map(([id, text]) => (
              <button key={id} type="button" aria-pressed={weg === id} onClick={() => setWeg(id)}
                className={`min-h-[36px] px-3 text-sm ${weg === id ? 'bg-blue-50 font-semibold text-blue-700' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>
                {text}
              </button>
            ))}
          </div>
        </div>

        {weg === 'lesezeichen' ? (
          <div className="grid gap-3 text-sm text-gray-700 md:grid-cols-3">
            <div className="flex flex-col gap-2 rounded border border-gray-200 p-3">
              <div className="font-semibold text-gray-900">1 · Einmalig einrichten</div>
              <div>Diesen Knopf in die Lesezeichenleiste des Browsers ziehen:</div>
              <Lesezeichen />
              <div className="text-xs text-gray-500">Nur am PC (Edge, Chrome, Firefox). Leiste nicht sichtbar: Strg+Umschalt+B.</div>
            </div>
            <div className="flex flex-col gap-2 rounded border border-gray-200 p-3">
              <div className="font-semibold text-gray-900">2 · Bei Amazon klicken</div>
              <div>amazon.de → <b>Meine Bestellungen</b> öffnen, Zeitraum wählen und das Lesezeichen anklicken. Es legt Bestellnummer, Datum, Summe, Status und Artikel der angezeigten Seite in die Zwischenablage.</div>
              <div className="text-xs text-gray-500">Weitere Seiten: blättern, erneut klicken, hier erneut einfügen – die Liste sammelt.</div>
            </div>
            <div className="flex flex-col gap-2 rounded border border-gray-200 p-3">
              <div className="font-semibold text-gray-900">3 · Hier einfügen</div>
              <div>Zurück auf diese Seite und <b>Strg+V</b> drücken.</div>
              <div className="text-xs text-gray-500">Das Lesezeichen sendet nichts ins Internet. Findet es nach einer Änderung bei Amazon nichts, meldet es das – dann Screenshots nutzen.</div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3 text-sm text-gray-600">
            <p className="max-w-2xl">
              amazon.de → <b>Meine Bestellungen</b> in der Desktop-Ansicht. Mit Win+Umschalt+S ausschneiden und hier mit <b>Strg+V</b> einfügen – mehrere Bilder nacheinander. Die Bilder werden nur gelesen, nicht gespeichert.
            </p>
            <button type="button" className="btn-secondary" onClick={() => dateiRef.current?.click()}>Bilder wählen…</button>
            <input ref={dateiRef} type="file" accept="image/*" multiple className="hidden"
              onChange={(e) => { bilderLesen([...e.target.files]); e.target.value = '' }} />
          </div>
        )}

        {laden ? (
          <div className="rounded-lg border-2 border-dashed border-blue-300 bg-blue-50 p-6 text-center text-sm text-blue-800">
            {weg === 'screenshot' ? 'Texterkennung läuft …' : 'Bestellungen werden gelesen …'}
          </div>
        ) : zeilen.length === 0 ? (
          <div className="rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">
            {weg === 'lesezeichen'
              ? 'Nach dem Klick auf das Lesezeichen hier Strg+V drücken.'
              : 'Screenshot hier mit Strg+V einfügen oder über „Bilder wählen…“.'}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
            <span><b>{bestellungen(zeilen.length)}</b> · {info}</span>
            <span className="ml-auto text-xs text-green-800">Weitere Seiten oder Bilder einfach dazu einfügen.</span>
          </div>
        )}
        {fehler && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{fehler}</div>}
        {erfolg && <div className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900" role="status">{erfolg}</div>}
      </section>

      {zeilen.length > 0 && (
        <section className="card p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
            <div className="flex flex-wrap gap-2">
              <span className="badge-green">{anzahl('zugeordnet')} zugeordnet</span>
              <span className="badge bg-amber-100 text-amber-800">{anzahl('wartet')} wartet auf Abbuchung</span>
              <span className="badge-gray">{anzahl('ohne')} ohne Abbuchung</span>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary" onClick={verwerfen} disabled={laden}>Verwerfen</button>
              <button type="button" className="btn-primary" onClick={uebernehmen} disabled={laden}>
                {bestellungen(zeilen.length)} übernehmen
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="tabelle-mobil w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b bg-gray-50 text-xs uppercase tracking-wide">
                  <th className="px-3 py-2 font-medium">Bestellt</th>
                  <th className="px-3 py-2 font-medium">Bestellnr.</th>
                  <th className="px-3 py-2 text-right font-medium">Summe</th>
                  <th className="px-3 py-2 font-medium">Artikel (gekürzt)</th>
                  <th className="px-3 py-2 font-medium">Zuordnung</th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map((z) => (
                  <tr key={z.nr} className="border-b align-top odd:bg-white even:bg-gray-50">
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{datum(z.datum)}</td>
                    <td className="px-3 py-2 font-mono text-xs text-gray-600 whitespace-nowrap">{z.nr}</td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{z.summe != null ? euro(z.summe) : (z.summe_text || '–')}</td>
                    <td className="px-3 py-2">
                      {z.kurznamen.length ? z.kurznamen.map((k, i) => <div key={i} title={z.artikel[i]}>{k}</div>)
                        : <span className="text-gray-400">keine Artikel erkannt</span>}
                      {z.status.length > 0 && <div className="text-xs text-gray-500">{z.status.join(' · ')}</div>}
                      {z.bekannt && <div className="text-xs text-gray-500">schon eingelesen – wird aufgefrischt</div>}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col items-start gap-1">
                        <ArtBadge z={z} />
                        {z.buchungen.map((b) => (
                          <span key={b.id} className="text-xs tabular-nums text-gray-700">{datum(b.datum)} {euro(b.betrag)}</span>
                        ))}
                        {z.art === 'wartet' && <span className="text-xs text-gray-500">wird beim nächsten Import zugeordnet</span>}
                        {z.art === 'ohne' && <span className="text-xs text-gray-500">{ohneGrund(z)}</span>}
                        <SummenHinweis z={z} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-gray-50 px-4 py-2 text-xs text-gray-500">
            Die Notiz der Buchung bleibt unverändert. Die Artikel erscheinen unter der Buchung; offene Bestellungen ordnet der nächste Kontoauszug-Import zu.
          </div>
        </section>
      )}
    </div>
  )
}

// ── Reiter Bestellungen ─────────────────────────────────────────────────────

function KandidatenDialog({ bestellung, onClose, onZugeordnet }) {
  const [liste, setListe] = useState(null)
  const [fehler, setFehler] = useState(null)
  useEffect(() => {
    amazonApi.kandidaten(bestellung.id).then((r) => setListe(r.data)).catch((e) => setFehler(fehlerText(e, 'Laden fehlgeschlagen')))
  }, [bestellung.id])
  const waehle = async (b) => {
    try { await amazonApi.zuordnen(bestellung.id, b.id); onZugeordnet() } catch (e) { setFehler(fehlerText(e, 'Zuordnen fehlgeschlagen')) }
  }
  return (
    <Modal onClose={onClose} title={`Buchung zuordnen – ${bestellung.nr}`} maxWidth="max-w-lg">
      <p className="mb-3 text-sm text-gray-600">
        Amazon-Abbuchungen ohne Bestellnummer im Bankrohtext, zwei Tage vor bis 45 Tage nach der Bestellung
        {bestellung.summe != null && <> · Bestellsumme {euro(bestellung.summe)}</>}.
      </p>
      {fehler && <div className="mb-2 text-sm text-red-700" role="alert">{fehler}</div>}
      {liste === null ? <div className="text-sm text-gray-500">Lädt …</div>
        : liste.length === 0 ? <div className="text-sm text-gray-500">Keine passende Buchung gefunden.</div>
        : (
          <ul className="divide-y divide-gray-200 rounded border border-gray-200">
            {liste.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => waehle(b)}
                  className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50">
                  <span className="w-24 tabular-nums text-gray-600">{datum(b.datum)}</span>
                  <span className="flex-1 truncate">{b.empfaenger}{b.notiz ? ` · ${b.notiz}` : ''}</span>
                  <span className="tabular-nums text-red-600">{euro(b.betrag)}</span>
                  {b.betrag_passt && <span className="badge-green">Betrag passt</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
    </Modal>
  )
}

function BestellungDetails({ b, kategorien, neuLaden, confirm }) {
  const [dialog, setDialog] = useState(false)
  const [fehler, setFehler] = useState(null)
  const melde = (e, t) => setFehler(fehlerText(e, t))

  const kurznameSpeichern = async (a, wert) => {
    if (wert.trim() === a.kurzname) return
    try { await amazonApi.artikelAendern(a.id, wert); neuLaden() } catch (e) { melde(e, 'Speichern fehlgeschlagen') }
  }
  const kategorieSetzen = async (buchung, kategorieId) => {
    try { await buchungenApi.update(buchung.id, { kategorie_id: kategorieId }); neuLaden() } catch (e) { melde(e, 'Speichern fehlgeschlagen') }
  }
  // Teillieferung: Artikel dieser Abbuchung an- oder abwählen
  const artikelUmschalten = async (buchung, artikelId) => {
    const ids = buchung.artikel_ids.includes(artikelId)
      ? buchung.artikel_ids.filter((x) => x !== artikelId)
      : [...buchung.artikel_ids, artikelId]
    try { await amazonApi.artikelZuweisen(buchung.id, ids); neuLaden() } catch (e) { melde(e, 'Zuweisen fehlgeschlagen') }
  }
  const zugewiesenAnderswo = (artikelId, buchungId) =>
    b.buchungen.some((y) => y.id !== buchungId && y.artikel_ids.includes(artikelId))

  const loesen = async (buchung) => {
    if (!await confirm(`Die Buchung vom ${datum(buchung.datum)} (${euro(buchung.betrag)}) von dieser Bestellung lösen?`, { knopf: 'Lösen' })) return
    try { await amazonApi.loesen(buchung.id); neuLaden() } catch (e) { melde(e, 'Lösen fehlgeschlagen') }
  }
  const andersBezahlt = async (wert) => {
    try { await amazonApi.andersBezahlt(b.id, wert); neuLaden() } catch (e) { melde(e, 'Speichern fehlgeschlagen') }
  }
  const entfernen = async () => {
    if (!await confirm(`Bestellung ${b.nr} mit ihren Artikeln entfernen? Die Buchungen bleiben, zeigen aber keine Artikel mehr, bis die Bestellung erneut eingelesen wird.`, { knopf: 'Entfernen' })) return
    try { await amazonApi.loeschen(b.id); neuLaden() } catch (e) { melde(e, 'Entfernen fehlgeschlagen') }
  }

  return (
    <div className="grid gap-4 bg-white px-3 pb-4 pt-2 text-sm md:grid-cols-2">
      <div className="space-y-3">
        <div className="text-xs font-medium text-gray-600">Artikel (voller Titel aus Amazon)</div>
        {b.artikel.length === 0 && <div className="text-gray-500">Keine Artikel erkannt.</div>}
        {b.artikel.map((a) => (
          <div key={a.id} className="space-y-1">
            <label className="label" htmlFor={`kurz-${a.id}`}>Kurzname</label>
            <input id={`kurz-${a.id}`} className="input" defaultValue={a.kurzname}
              onBlur={(e) => kurznameSpeichern(a, e.target.value)} />
            <div className="text-xs text-gray-500">{a.titel}</div>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        <div className="text-xs font-medium text-gray-600">Zugeordnete Buchungen</div>
        {b.buchungen.length === 0 && (
          <div className="text-gray-500">
            {b.art === 'wartet' ? 'Noch keine Abbuchung mit dieser Bestellnummer – der nächste Kontoauszug-Import ordnet sie zu.' : ohneGrund(b)}
          </div>
        )}
        {b.art === 'teil' && (
          <p className="text-xs text-gray-500">
            Teillieferung: Amazon nennt keine Einzelpreise. Je Abbuchung die enthaltenen Artikel anklicken –
            ohne Auswahl zeigt eine Abbuchung alle Artikel, die noch keiner anderen zugewiesen sind.
          </p>
        )}
        {b.buchungen.map((x) => (
          <div key={x.id} className="flex flex-wrap items-center gap-2 rounded border border-gray-200 p-2">
            <span className="min-w-[8rem] tabular-nums">
              {x.teil && <span className="mr-1 text-xs text-gray-500">Teil {x.teil}</span>}
              {datum(x.datum)} <span className={x.betrag < 0 ? 'text-red-600' : 'text-green-700'}>{euro(x.betrag)}</span>
            </span>
            <div className="min-w-[12rem] flex-1">
              <KategorieSelect kategorien={kategorien} value={x.kategorie_id} isClearable={false}
                onChange={(id) => kategorieSetzen(x, id)} />
            </div>
            {x.vorschlag && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => kategorieSetzen(x, x.vorschlag)}
                title="Aus früheren Bestellungen mit ähnlichen Artikeln">
                Vorschlag: {kategorien.find((k) => k.id === x.vorschlag)?.name ?? '?'}
              </button>
            )}
            <button type="button" className="btn-secondary btn-sm" onClick={() => loesen(x)}>Lösen</button>
            {x.teil && b.artikel.length > 0 && (
              <div role="group" aria-label={`Artikel in Teil ${x.teil}`} className="flex w-full flex-wrap gap-1">
                {b.artikel.map((a) => {
                  const an = x.artikel_ids.includes(a.id)
                  return (
                    <button key={a.id} type="button" aria-pressed={an} onClick={() => artikelUmschalten(x, a.id)}
                      title={zugewiesenAnderswo(a.id, x.id) ? 'Auch einer anderen Abbuchung zugewiesen (z. B. zwei Stück)' : a.titel}
                      className={`min-h-[30px] max-w-full truncate rounded-full border px-2.5 text-xs ${an
                        ? 'border-blue-300 bg-blue-50 text-blue-800'
                        : zugewiesenAnderswo(a.id, x.id) ? 'border-gray-200 bg-white text-gray-400' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}>
                      {an ? '✓ ' : ''}{a.kurzname}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ))}
        {fehler && <div className="text-sm text-red-700" role="alert">{fehler}</div>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => setDialog(true)}>Buchung von Hand zuordnen…</button>
          {b.buchungen.length === 0 && (b.anders_bezahlt
            ? <button type="button" className="btn-secondary" onClick={() => andersBezahlt(false)}>Doch auf Abbuchung warten</button>
            : b.art === 'wartet' && (
              <button type="button" className="btn-secondary" onClick={() => andersBezahlt(true)}
                title="Bezahlt über ein Konto außerhalb der App oder mit Gutschein – es kommt keine Abbuchung">
                Anders bezahlt
              </button>
            ))}
          <button type="button" className="btn-secondary" onClick={entfernen}>Bestellung entfernen</button>
        </div>
      </div>
      {dialog && <KandidatenDialog bestellung={b} onClose={() => setDialog(false)}
        onZugeordnet={() => { setDialog(false); neuLaden() }} />}
    </div>
  )
}

function Bestellungen({ kategorien, version }) {
  const [art, setArt] = useState('')
  const [suche, setSuche] = useState('')
  const [daten, setDaten] = useState(null)
  const [offen, setOffen] = useState(null)
  const [fehler, setFehler] = useState(null)
  const { confirm, dialog } = useConfirm()

  const laden = useCallback(() => {
    amazonApi.bestellungen({ art: art || undefined, suche: suche.trim() || undefined })
      .then((r) => { setDaten(r.data); setFehler(null) })
      .catch((e) => setFehler(fehlerText(e, 'Laden fehlgeschlagen')))
  }, [art, suche])
  useEffect(() => {
    const t = setTimeout(laden, suche ? 250 : 0)
    return () => clearTimeout(t)
  }, [laden, suche, version])

  const filter = [['', 'Alle', 'alle'], ['zugeordnet', 'Zugeordnet', 'zugeordnet'], ['wartet', 'Wartet auf Abbuchung', 'wartet'], ['ohne', 'Ohne Abbuchung', 'ohne']]
  const katName = (id) => kategorien.find((k) => k.id === id)?.name

  return (
    <div className="space-y-4">
      {dialog}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="amazon-suche" className="sr-only">Suche</label>
        <input id="amazon-suche" className="input max-w-sm" placeholder="Artikel oder Bestellnummer suchen …"
          value={suche} onChange={(e) => setSuche(e.target.value)} />
        <div role="group" aria-label="Filter" className="flex flex-wrap gap-1">
          {filter.map(([id, text, zaehler]) => (
            <button key={id || 'alle'} type="button" aria-pressed={art === id} onClick={() => setArt(id)}
              className={`min-h-[34px] rounded border px-3 text-sm ${art === id ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}>
              {text} <span className="opacity-70">{daten?.anzahl?.[zaehler] ?? ''}</span>
            </button>
          ))}
        </div>
      </div>
      {fehler && <div className="text-sm text-red-700" role="alert">{fehler}</div>}

      <div className="card p-0 overflow-x-auto">
        <table className="tabelle-mobil w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b bg-gray-50 text-xs uppercase tracking-wide">
              <th className="px-3 py-2 font-medium">Bestellt</th>
              <th className="px-3 py-2 font-medium">Artikel</th>
              <th className="px-3 py-2 font-medium text-right">Summe</th>
              <th className="px-3 py-2 font-medium">Zuordnung</th>
              <th className="px-3 py-2 font-medium">Kategorie</th>
              <th className="px-3 py-2 font-medium">Lieferstatus</th>
              <th className="px-3 py-2"><span className="sr-only">Aufklappen</span></th>
            </tr>
          </thead>
          <tbody>
            {daten === null && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-400">Lädt…</td></tr>
            )}
            {daten && daten.bestellungen.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-400">
                {daten.anzahl.alle === 0 && !suche ? 'Noch keine Bestellungen eingelesen – siehe Reiter „Einlesen“.' : 'Keine Bestellung gefunden.'}
              </td></tr>
            )}
            {daten && daten.bestellungen.map((b) => {
              const auf = offen === b.id
              const umschalten = () => setOffen(auf ? null : b.id)
              const kats = [...new Set(b.buchungen.map((x) => katName(x.kategorie_id)).filter(Boolean))]
              return [
                <tr key={b.id} onClick={umschalten}
                  className={`border-b cursor-pointer hover:bg-blue-50 ${auf ? 'bg-blue-50' : 'odd:bg-white even:bg-gray-50'}`}>
                  <td className="px-3 py-2 text-gray-500 tabular-nums whitespace-nowrap align-top">{datum(b.datum)}</td>
                  <td className="px-3 py-2 align-top max-w-[420px]">
                    {b.artikel.length ? b.artikel.map((a) => <div key={a.id} className="truncate" title={a.titel}>{a.kurzname}</div>)
                      : <span className="text-gray-400">keine Artikel</span>}
                    <div className="font-mono text-xs text-gray-400">{b.nr}</div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap align-top">
                    {b.summe != null ? euro(b.summe) : <span className="text-gray-500">{b.summe_text || '–'}</span>}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="flex flex-col items-start gap-1">
                      <ArtBadge z={b} />
                      {b.buchungen.map((x) => (
                        <span key={x.id} className="text-xs tabular-nums text-gray-600 whitespace-nowrap">
                          {datum(x.datum)} <span className={x.betrag < 0 ? 'text-red-600' : 'text-green-700'}>{euro(x.betrag)}</span>
                        </span>
                      ))}
                      {b.art === 'wartet' && (
                        <button type="button" className="text-xs text-blue-700 hover:underline"
                          title="Bezahlt über ein Konto außerhalb der App oder mit Gutschein – es kommt keine Abbuchung"
                          onClick={(e) => { e.stopPropagation(); amazonApi.andersBezahlt(b.id, true).then(laden).catch((err) => setFehler(fehlerText(err, 'Speichern fehlgeschlagen'))) }}>
                          anders bezahlt
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 align-top text-gray-700">{kats.join(', ') || <span className="text-gray-400">–</span>}</td>
                  <td className="px-3 py-2 align-top text-xs text-gray-500">{b.status[b.status.length - 1] || '–'}</td>
                  <td className="px-3 py-2 align-top text-right">
                    <button type="button" aria-expanded={auf} aria-label={auf ? 'Zuklappen' : 'Aufklappen'}
                      onClick={(e) => { e.stopPropagation(); umschalten() }}
                      className="btn-secondary btn-sm">{auf ? '▲' : '▼'}</button>
                  </td>
                </tr>,
                auf && (
                  <tr key={`${b.id}-details`} className="border-b bg-white">
                    <td colSpan={7} className="p-0">
                      <BestellungDetails b={b} kategorien={kategorien} neuLaden={laden} confirm={confirm} />
                    </td>
                  </tr>
                ),
              ]
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        Die Kategorie steht an der Buchung. Der Vorschlag kommt aus früheren Bestellungen mit ähnlichen Artikeln.
        Die Artikel einer Bestellung erscheinen in den <Link to="/buchungen">Buchungen</Link> unter jeder zugehörigen Abbuchung.
      </p>
    </div>
  )
}

export default function Amazon() {
  const [bereich, setBereich] = useState('einlesen')
  const [kategorien, setKategorien] = useState([])
  const [wartend, setWartend] = useState(0)
  const [version, setVersion] = useState(0)

  const zaehlen = useCallback(() => {
    amazonApi.bestellungen({ art: 'wartet' }).then((r) => setWartend(r.data.anzahl.wartet)).catch(() => {})
  }, [])
  useEffect(() => {
    kategorienApi.flat().then((r) => setKategorien(r.data)).catch(() => {})
    zaehlen()
  }, [zaehlen])

  return (
    <div className="p-4 md:p-6 space-y-4">
      <h1 className="text-xl font-bold text-gray-900">Amazon-Bestellungen</h1>
      <div role="tablist" aria-label="Bereiche" className="flex gap-1 border-b border-gray-200">
        {[['einlesen', 'Einlesen'], ['bestellungen', 'Bestellungen']].map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={bereich === id}
            onClick={() => setBereich(id)}
            className={`min-h-[40px] px-4 -mb-px border-b-2 text-sm ${bereich === id ? 'border-blue-600 text-blue-700 font-semibold' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
            {text}
            {id === 'bestellungen' && wartend > 0 && (
              <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800" title="warten auf Abbuchung">{wartend} offen</span>
            )}
          </button>
        ))}
      </div>
      {bereich === 'einlesen'
        ? <Einlesen onUebernommen={() => { zaehlen(); setVersion((v) => v + 1) }} />
        : <Bestellungen kategorien={kategorien} version={version} />}
    </div>
  )
}
