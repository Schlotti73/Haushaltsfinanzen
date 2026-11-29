import { useState, useEffect, Fragment, useMemo } from 'react'
import { wiederkehrendApi, kontenApi, kategorienApi } from '../api'
import { useHilfe } from '../HilfeContext'
import { useConfirm } from '../components/useConfirm'
import KategorieSelect from '../components/KategorieSelect'
import CurrencyInput from '../components/CurrencyInput'
import Modal from '../components/Modal'
import { PencilIcon } from '../components/icons'

function fmt(n) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n)
}

const RHYTHMUS_LABEL = { monatlich: 'Monatlich', zweimonatlich: 'Alle 2 Monate', quartal: 'Quartalsweise', jaehrlich: 'Jährlich' }

const LEER = {
  konto_id: '',
  betrag: '',
  empfaenger: '',
  kategorie_id: '',
  rhythmus: 'monatlich',
  start_datum: '',
  end_datum: '',
  aktiv: true,
}

function WbForm({ initial, konten, kategorien, onSave, onCancel }) {
  const [f, setF] = useState(initial || LEER)

  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  const handleSubmit = e => {
    e.preventDefault()
    onSave({
      ...f,
      konto_id: f.konto_id ? Number(f.konto_id) : null,
      kategorie_id: f.kategorie_id ? Number(f.kategorie_id) : null,
      betrag: Number(f.betrag),
      end_datum: f.end_datum || null,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Empfänger</label>
          <input className="input" autoFocus value={f.empfaenger} onChange={e => set('empfaenger', e.target.value)} />
        </div>
        <div>
          <label className="label">Betrag (negativ = Ausgabe)</label>
          <CurrencyInput required value={f.betrag} onChange={(n) => set('betrag', n ?? '')} />
        </div>
        <div>
          <label className="label">Konto</label>
          <select className="input" value={f.konto_id} onChange={e => set('konto_id', e.target.value)}>
            <option value="">– kein –</option>
            {konten.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Kategorie</label>
          <KategorieSelect
            kategorien={kategorien}
            value={f.kategorie_id}
            onChange={id => set('kategorie_id', id)}
          />
        </div>
        <div>
          <label className="label">Rhythmus</label>
          <select className="input" value={f.rhythmus} onChange={e => set('rhythmus', e.target.value)}>
            <option value="monatlich">Monatlich</option>
            <option value="zweimonatlich">Alle 2 Monate</option>
            <option value="quartal">Quartalsweise</option>
            <option value="jaehrlich">Jährlich</option>
          </select>
        </div>
        <div>
          <label className="label">Start-Datum</label>
          <input className="input" type="date" required value={f.start_datum} onChange={e => set('start_datum', e.target.value)} />
        </div>
        <div>
          <label className="label">End-Datum (optional)</label>
          <input className="input" type="date" value={f.end_datum || ''} onChange={e => set('end_datum', e.target.value)} />
        </div>
        <div className="flex items-center gap-2 pt-5">
          <input type="checkbox" role="switch" className="schieber" id="aktiv" checked={f.aktiv} onChange={e => set('aktiv', e.target.checked)} />
          <label htmlFor="aktiv" className="text-sm text-gray-700">Aktiv</label>
        </div>
      </div>
      <div className="flex gap-2 pt-1">
        <button type="submit" className="btn btn-primary btn-sm">Speichern</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>Abbrechen</button>
      </div>
    </form>
  )
}

// Beschriftung der mitziehbaren Felder. "termin" umfasst Datum und
// wiederkehrend_termin - im Dialog interessiert nur, dass das Datum wandert.
const FELD_LABEL = {
  betrag: 'Betrag',
  termin: 'Datum',
  kategorie_id: 'Kategorie',
  konto_id: 'Konto',
  empfaenger: 'Empfänger',
}

// Eine Zeile ist entweder eine vorhandene Buchung oder ein neuer Termin - die
// Buchungs-Id allein genuegt als Schluessel darum nicht.
const schluessel = (e) => `${e.art}:${e.buchung_id ?? e.termin}`

const vorwahlVon = (plan) =>
  new Set(plan.eintraege.filter(e => e.vorgewaehlt).map(schluessel))

function MitziehenZeile({ e, gewaehlt, onToggle, katName, kontoName }) {
  // Nur zeigen, was sich wirklich bewegt: eine Zeile mit fuenf unveraenderten
  // Werten verdeckt die eine Zahl, auf die es ankommt.
  const aenderungen = []
  if (e.art !== 'loeschen') {
    if (e.betrag_alt !== e.betrag_neu) aenderungen.push(['Betrag', e.betrag_alt === null ? null : fmt(e.betrag_alt), fmt(e.betrag_neu)])
    if (e.datum_alt !== e.datum_neu) aenderungen.push(['Datum', e.datum_alt, e.datum_neu])
    if (e.kategorie_alt_id !== e.kategorie_neu_id) aenderungen.push(['Kategorie', e.kategorie_alt_id === null ? null : katName(e.kategorie_alt_id), katName(e.kategorie_neu_id)])
    if (e.konto_alt_id !== e.konto_neu_id) aenderungen.push(['Konto', e.konto_alt_id === null ? null : kontoName(e.konto_alt_id), kontoName(e.konto_neu_id)])
    if ((e.empfaenger_alt ?? '') !== (e.empfaenger_neu ?? '')) aenderungen.push(['Empfänger', e.empfaenger_alt, e.empfaenger_neu])
  }

  const marke = e.art === 'loeschen'
    ? <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-medium">wird gelöscht</span>
    : e.art === 'neu'
      ? <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700 font-medium">wird neu angelegt</span>
      : null

  return (
    <label className="flex items-start gap-3 py-2 cursor-pointer">
      <input type="checkbox" className="haken mt-0.5" checked={gewaehlt} onChange={onToggle} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="font-mono text-sm tabular-nums">{e.termin}</span>
          {marke}
          {e.handarbeit.length > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
              von Hand geändert: {e.handarbeit.join(', ')}
            </span>
          )}
        </div>
        {e.art === 'loeschen' ? (
          <div className="text-xs text-gray-500 mt-0.5">
            {fmt(e.betrag_alt)} am {e.datum_alt}
            {e.warnung && <span className="text-red-600"> – {e.warnung}</span>}
          </div>
        ) : aenderungen.length === 0 ? (
          <div className="text-xs text-gray-400 mt-0.5">unverändert</div>
        ) : (
          <div className="text-xs text-gray-600 mt-0.5 space-y-0.5">
            {aenderungen.map(([was, alt, neu]) => (
              <div key={was}>
                <span className="text-gray-400">{was}: </span>
                {alt !== null && alt !== undefined && <><span className="line-through text-gray-400">{alt}</span>{' → '}</>}
                <span className="font-medium">{neu ?? '–'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </label>
  )
}

function MitziehenDialog({ vorlageId, plan: ersterPlan, katName, kontoName, onClose, onFertig }) {
  const [plan, setPlan] = useState(ersterPlan)
  const [stichtag, setStichtag] = useState(ersterPlan.stichtag)
  const [gewaehlt, setGewaehlt] = useState(() => vorwahlVon(ersterPlan))
  const [laden, setLaden] = useState(false)
  const [fehler, setFehler] = useState(null)

  // Der Stichtag laesst den ganzen Plan neu rechnen, statt die Liste zu
  // filtern: bei geaenderten Terminen haengt die Paarung selbst am Stichtag,
  // ein frueherer Stichtag bringt ausserdem Zeilen hinzu, die gar nicht
  // vorliegen. Die alten Vorlagenwerte gehen dafuer wieder mit hinaus.
  const neuRechnen = async (tag) => {
    setStichtag(tag)
    if (!tag) return
    setLaden(true)
    setFehler(null)
    try {
      const r = await wiederkehrendApi.geplanteVorschau(vorlageId, {
        stichtag: tag, alt: plan.alt, aktivAus: plan.aktiv_aus,
      })
      const neu = r.data.mitziehen ?? { ...plan, stichtag: tag, eintraege: [] }
      setPlan(neu)
      setGewaehlt(vorwahlVon(neu))
    } catch {
      setFehler('Die Vorschau liess sich nicht neu berechnen.')
    } finally {
      setLaden(false)
    }
  }

  const umschalten = (e) => setGewaehlt(prev => {
    const n = new Set(prev)
    const k = schluessel(e)
    if (n.has(k)) n.delete(k); else n.add(k)
    return n
  })

  const aktive = plan.eintraege.filter(e => gewaehlt.has(schluessel(e)))
  const zahl = (art) => aktive.filter(e => e.art === art).length

  const anwenden = async () => {
    setLaden(true)
    setFehler(null)
    try {
      const r = await wiederkehrendApi.geplanteAnwenden(vorlageId, {
        stichtag: plan.stichtag,
        felder: plan.felder,
        aendern: aktive.filter(e => e.art === 'aendern').map(e => ({ buchung_id: e.buchung_id, termin: e.termin })),
        loeschen: aktive.filter(e => e.art === 'loeschen').map(e => e.buchung_id),
        neu: aktive.filter(e => e.art === 'neu').map(e => e.termin),
      })
      onFertig(r.data)
    } catch {
      setFehler('Das Mitziehen ist fehlgeschlagen. Es wurde nichts geschrieben.')
      setLaden(false)
    }
  }

  const titel = plan.aktiv_aus ? 'Vorlage inaktiv – geplante Buchungen löschen?' : 'Geplante Buchungen mitziehen?'

  return (
    <Modal
      onClose={onClose}
      title={titel}
      maxWidth="max-w-2xl"
      footer={
        <>
          {fehler && <div className="text-sm text-red-600">{fehler}</div>}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs text-gray-500">
              {zahl('aendern') > 0 && <span>{zahl('aendern')} werden geändert</span>}
              {zahl('loeschen') > 0 && <span>{zahl('aendern') > 0 ? ', ' : ''}{zahl('loeschen')} gelöscht</span>}
              {zahl('neu') > 0 && <span>{aktive.length > zahl('neu') ? ', ' : ''}{zahl('neu')} neu angelegt</span>}
              {aktive.length === 0 && <span>nichts angehakt</span>}
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={laden}>
                Unverändert lassen
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={anwenden} disabled={laden || aktive.length === 0}>
                {laden ? 'Arbeitet…' : plan.aktiv_aus ? 'Löschen' : 'Mitziehen'}
              </button>
            </div>
          </div>
        </>
      }
    >
      <p className="text-sm text-gray-600">
        Die Vorlage ist gespeichert.{' '}
        {plan.aktiv_aus ? (
          <>An ihr hängen noch geplante Buchungen. Sie bleiben sonst in Liquidität und Prognose stehen,
          obwohl von hier nichts mehr kommt.</>
        ) : (
          <>Diese schon generierten Buchungen sind noch nicht gebucht und stehen weiter auf den alten
          Werten. Mitgezogen wird{' '}
          <span className="font-medium">{plan.felder.map(f => FELD_LABEL[f] ?? f).join(', ')}</span>.</>
        )}
      </p>
      <div className="flex items-end gap-2">
        <div>
          <label className="label">gilt ab</label>
          <input
            className="input"
            type="date"
            value={stichtag}
            onChange={e => neuRechnen(e.target.value)}
            disabled={laden}
          />
        </div>
        <p className="text-xs text-gray-400 pb-2">
          Frühere Buchungen bleiben unberührt – eine Erhöhung gilt ab einem Datum, nicht rückwirkend.
        </p>
      </div>
      {plan.eintraege.length === 0 ? (
        <div className="text-sm text-gray-400 py-4">Ab diesem Datum ist keine geplante Buchung betroffen.</div>
      ) : (
        <div className="divide-y divide-gray-100 border-y border-gray-100">
          {plan.eintraege.map(e => (
            <MitziehenZeile
              key={schluessel(e)}
              e={e}
              gewaehlt={gewaehlt.has(schluessel(e))}
              onToggle={() => umschalten(e)}
              katName={katName}
              kontoName={kontoName}
            />
          ))}
        </div>
      )}
      <p className="text-xs text-gray-400">
        Weiter in die Zukunft generiert wird hier nicht – das bleibt die Vorschau auf der
        Liquiditätsseite.
      </p>
    </Modal>
  )
}

export default function Wiederkehrend() {
  const { openHilfe } = useHilfe()
  const { confirm, dialog } = useConfirm()
  const [liste, setListe] = useState([])
  const [konten, setKonten] = useState([])
  const [kategorien, setKategorien] = useState([])
  const [neuFormular, setNeuFormular] = useState(false)
  const [editId, setEditId] = useState(null)
  const [filterText, setFilterText] = useState('')
  const [filterKonto, setFilterKonto] = useState('')
  // Vorschau aus der PATCH-Antwort: welche geplanten Buchungen an der gerade
  // gespeicherten Aenderung haengen. null = keine, dann erscheint kein Dialog.
  const [mitziehen, setMitziehen] = useState(null)
  const [meldung, setMeldung] = useState(null)

  const load = () => wiederkehrendApi.list().then(r => setListe(r.data))

  useEffect(() => {
    load()
    kontenApi.list().then(r => setKonten(r.data))
    kategorienApi.flat().then(r => setKategorien(r.data))
  }, [])

  const kontoName = id => konten.find(k => k.id === id)?.name ?? '–'

  const gefilterteListe = useMemo(() => {
    const text = filterText.toLowerCase()
    return liste.filter(wb => {
      if (filterKonto && String(wb.konto_id) !== filterKonto) return false
      if (text && !(wb.empfaenger ?? '').toLowerCase().includes(text)) return false
      return true
    })
  }, [liste, filterText, filterKonto])
  const katName = id => kategorien.find(k => k.id === id)?.name ?? '–'

  const handleCreate = async data => {
    await wiederkehrendApi.create(data)
    await load()
    setNeuFormular(false)
  }

  const handleUpdate = async (id, data) => {
    const r = await wiederkehrendApi.update(id, data)
    await load()
    setEditId(null)
    setMeldung(null)
    // Nur fragen, wenn wirklich etwas betroffen ist - ein Dialog, der bei jeder
    // Speicherung aufgeht, wird nach dem dritten Mal weggeklickt, ohne gelesen
    // zu werden.
    if (r.data?.mitziehen) setMitziehen({ vorlageId: id, plan: r.data.mitziehen })
  }

  const handleDelete = async id => {
    if (!await confirm('Vorlage löschen? Bereits generierte Buchungen bleiben erhalten.')) return
    await wiederkehrendApi.delete(id)
    await load()
  }

  const toggleAktiv = async wb => {
    const r = await wiederkehrendApi.update(wb.id, { aktiv: !wb.aktiv })
    await load()
    setMeldung(null)
    if (r.data?.mitziehen) setMitziehen({ vorlageId: wb.id, plan: r.data.mitziehen })
  }

  const mitziehenFertig = (e) => {
    setMitziehen(null)
    const teile = []
    if (e.geaendert) teile.push(`${e.geaendert} geändert`)
    if (e.geloescht) teile.push(`${e.geloescht} gelöscht`)
    if (e.angelegt) teile.push(`${e.angelegt} neu angelegt`)
    if (e.uebersprungen) teile.push(`${e.uebersprungen} übersprungen`)
    setMeldung(teile.length ? `Geplante Buchungen: ${teile.join(', ')}.` : 'Es war nichts zu tun.')
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
        <h1 className="text-xl font-bold text-gray-900">Wiederkehrende Buchungen</h1>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => openHilfe('wiederkehrend-liquiditaet')} className="text-sm text-blue-600 hover:underline">Hilfe dazu</button>
          <button className="btn btn-primary btn-sm" onClick={() => setNeuFormular(true)}>
            + Neue Vorlage
          </button>
        </div>
      </div>

      {meldung && (
        <div className="mb-4 rounded px-4 py-3 text-sm bg-green-50 text-green-800 border border-green-200">
          {meldung}
        </div>
      )}

      {neuFormular && (
        <div className="card p-4 mb-4">
          <h2 className="font-semibold text-gray-800 mb-3">Neue Vorlage</h2>
          <WbForm
            konten={konten}
            kategorien={kategorien}
            onSave={handleCreate}
            onCancel={() => setNeuFormular(false)}
          />
        </div>
      )}

      <div className="card p-3 mb-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="label">Suche</label>
          <input
            className="input w-52"
            placeholder="Empfänger…"
            value={filterText}
            onChange={e => setFilterText(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Konto</label>
          <select className="input" value={filterKonto} onChange={e => setFilterKonto(e.target.value)}>
            <option value="">Alle</option>
            {konten.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        </div>
        {(filterText || filterKonto) && (
          <button className="btn btn-secondary btn-sm self-end" onClick={() => { setFilterText(''); setFilterKonto('') }}>
            Zurücksetzen
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {gefilterteListe.length === 0 ? (
          <div className="p-6 text-center text-gray-400">
            {filterText || filterKonto ? 'Keine Treffer.' : 'Noch keine Vorlagen. Lege wiederkehrende Zahlungen (Miete, Versicherungen, …) an.'}
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Empfänger</th>
                <th className="px-4 py-2 text-right">Betrag</th>
                <th className="px-4 py-2 text-left">Rhythmus</th>
                <th className="px-4 py-2 text-left">Konto</th>
                <th className="px-4 py-2 text-left">Kategorie</th>
                <th className="px-4 py-2 text-left">Start</th>
                <th className="px-4 py-2 text-left">Ende</th>
                <th className="px-4 py-2 text-center">Aktiv</th>
                <th className="px-4 py-2 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {gefilterteListe.map(wb => (
                <Fragment key={wb.id}>
                  <tr className={`odd:bg-white even:bg-gray-50 hover:bg-blue-50 ${wb.aktiv ? '' : 'opacity-50'}`}>
                    <td className="px-4 py-2 font-medium">{wb.empfaenger ?? '–'}</td>
                    <td className={`px-4 py-2 text-right font-mono ${wb.betrag < 0 ? 'text-red-500' : 'text-green-600'}`}>
                      {fmt(wb.betrag)}
                    </td>
                    <td className="px-4 py-2 text-gray-600">{RHYTHMUS_LABEL[wb.rhythmus]}</td>
                    <td className="px-4 py-2 text-gray-600">{kontoName(wb.konto_id)}</td>
                    <td className="px-4 py-2 text-gray-600">{katName(wb.kategorie_id)}</td>
                    <td className="px-4 py-2 text-gray-500">{wb.start_datum}</td>
                    <td className="px-4 py-2 text-gray-400">{wb.end_datum ?? '–'}</td>
                    <td className="px-4 py-2 text-center">
                      <button
                        onClick={() => toggleAktiv(wb)}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          wb.aktiv
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {wb.aktiv ? 'Ja' : 'Nein'}
                      </button>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex gap-1 justify-end">
                        <button className="btn-secondary btn-icon" title="Bearbeiten" aria-label="Bearbeiten" onClick={() => setEditId(editId === wb.id ? null : wb.id)}>
                          <PencilIcon />
                        </button>
                        <button className="btn-danger btn-icon" title="Löschen" aria-label="Löschen" onClick={() => handleDelete(wb.id)}>
                          ×
                        </button>
                      </div>
                    </td>
                  </tr>
                  {editId === wb.id && (
                    <tr>
                      <td colSpan={9} className="px-4 py-3 bg-blue-50">
                        <WbForm
                          initial={{
                            ...wb,
                            konto_id: wb.konto_id ?? '',
                            kategorie_id: wb.kategorie_id ?? '',
                            end_datum: wb.end_datum ?? '',
                          }}
                          konten={konten}
                          kategorien={kategorien}
                          onSave={data => handleUpdate(wb.id, data)}
                          onCancel={() => setEditId(null)}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {mitziehen && (
        <MitziehenDialog
          vorlageId={mitziehen.vorlageId}
          plan={mitziehen.plan}
          katName={katName}
          kontoName={kontoName}
          onClose={() => setMitziehen(null)}
          onFertig={mitziehenFertig}
        />
      )}
      {dialog}
    </div>
  )
}
