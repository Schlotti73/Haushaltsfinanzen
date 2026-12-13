import { useState, useEffect, useMemo } from 'react'
import { wiederkehrendApi, kontenApi, kategorienApi, empfaengerApi } from '../api'
import { useConfirm } from '../components/useConfirm'
import KategorieSelect from '../components/KategorieSelect'
import CurrencyInput from '../components/CurrencyInput'
import Modal from '../components/Modal'
import { PencilIcon } from '../components/icons'
import Auswahl from '../components/Auswahl'
import { kontoOptionen } from '../kontoOptionen'

function fmt(n) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n)
}

const RHYTHMUS_LABEL = { monatlich: 'Monatlich', zweimonatlich: 'Alle 2 Monate', quartal: 'Quartalsweise', jaehrlich: 'Jährlich' }

const LEER = {
  konto_id: '',
  betrag: '',
  empfaenger: '',
  empfaenger_id: null,
  kategorie_id: '',
  rhythmus: 'monatlich',
  start_datum: '',
  end_datum: '',
  aktiv: true,
}

function fmtTag(iso) {
  if (!iso) return '–'
  const [j, m, t] = iso.split('-')
  return `${t}.${m}.${j}`
}

// Ein Datumsfeld nimmt beim Tippen gern "0026" statt "2026" an – das Backend
// weist es ab, hier steht es schon vorher am Feld.
const jahrPlausibel = (iso) => !iso || /^(20|21)\d\d-/.test(iso)

// Auswahl aus den Empfänger-Stammdaten. Freitext bleibt nur stehen, solange er
// der unveränderte Name einer alten Vorlage ist; alles andere wird gewählt oder
// als neuer Stammsatz angelegt (beim Speichern, damit Abbrechen nichts anlegt).
function EmpfaengerFeld({ empfaenger, wert, onChange, altText }) {
  const [offen, setOffen] = useState(false)
  const [aktiv, setAktiv] = useState(0)
  const q = wert.text.trim().toLowerCase()
  const treffer = useMemo(
    () => (q ? empfaenger.filter(e => e.name.toLowerCase().includes(q)) : empfaenger).slice(0, 8),
    [empfaenger, q],
  )
  const exakt = empfaenger.some(e => e.name.toLowerCase() === q)
  const optionen = [
    ...treffer.map(e => ({ art: 'wahl', e })),
    ...(q && !exakt ? [{ art: 'neu' }] : []),
  ]
  const waehle = (o) => {
    if (o.art === 'wahl') onChange({ text: o.e.name, id: o.e.id, neu: false })
    else onChange({ text: wert.text.trim(), id: null, neu: true })
    setOffen(false)
  }
  const taste = (ev) => {
    if (!offen && ev.key === 'ArrowDown') { setOffen(true); return }
    if (!offen || optionen.length === 0) return
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setAktiv(i => (i + 1) % optionen.length) }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setAktiv(i => (i - 1 + optionen.length) % optionen.length) }
    else if (ev.key === 'Enter') { ev.preventDefault(); waehle(optionen[Math.min(aktiv, optionen.length - 1)]) }
  }
  const nurText = !wert.id && !wert.neu && wert.text && wert.text === altText

  return (
    <div>
      <label className="label" htmlFor="wb-empfaenger">Empfänger</label>
      <input
        id="wb-empfaenger"
        className="input"
        role="combobox"
        aria-expanded={offen}
        aria-controls="wb-empfaenger-liste"
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus
        placeholder={`Aus den Stammdaten wählen (${empfaenger.length} vorhanden)`}
        value={wert.text}
        onChange={e => { onChange({ text: e.target.value, id: null, neu: false }); setOffen(true); setAktiv(0) }}
        onFocus={() => setOffen(true)}
        onBlur={() => setTimeout(() => setOffen(false), 150)}
        onKeyDown={taste}
      />
      {offen && optionen.length > 0 && (
        <ul
          id="wb-empfaenger-liste"
          role="listbox"
          className="mt-1 bg-white border border-gray-300 rounded shadow-sm max-h-56 overflow-y-auto py-1"
        >
          {optionen.map((o, i) => (
            <li key={o.art === 'wahl' ? o.e.id : 'neu'} role="option" aria-selected={i === aktiv}>
              <button
                type="button"
                className={`w-full text-left px-3 py-2 min-h-[40px] text-sm hover:bg-blue-50 ${i === aktiv ? 'bg-blue-50' : ''} ${o.art === 'neu' ? 'text-blue-700 font-medium border-t border-gray-100' : ''}`}
                onMouseDown={e => e.preventDefault()}
                onClick={() => waehle(o)}
              >
                {o.art === 'wahl' ? o.e.name : `+ „${wert.text.trim()}“ als neuen Empfänger anlegen`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {wert.id && <p className="text-xs text-green-700 mt-1">Verknüpft mit dem Empfänger-Stammsatz – geplante Buchungen erben ihn.</p>}
      {wert.neu && <p className="text-xs text-blue-700 mt-1">Wird beim Speichern als neuer Empfänger angelegt.</p>}
      {nurText && (
        <p className="text-xs text-amber-700 mt-1">
          Bisher nur als Text gespeichert. Wähle den Empfänger aus der Liste oder lege ihn an.
        </p>
      )}
    </div>
  )
}

function WbDialog({ initial, konten, kategorien, empfaenger, onSave, onClose }) {
  const bearbeiten = !!initial?.id
  const [f, setF] = useState(initial || LEER)
  const [emp, setEmp] = useState({ text: initial?.empfaenger ?? '', id: initial?.empfaenger_id ?? null, neu: false })
  const [fehler, setFehler] = useState(null)
  const [laeuft, setLaeuft] = useState(false)
  const altText = initial?.empfaenger ?? ''

  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  const handleSubmit = async e => {
    e.preventDefault()
    setFehler(null)
    if (!jahrPlausibel(f.start_datum) || !jahrPlausibel(f.end_datum)) {
      setFehler('Bitte ein Jahr ab 2000 eingeben.')
      return
    }
    const text = emp.text.trim()
    // Exakter Name eines Stammsatzes, nur nicht aus der Liste geklickt: nehmen.
    const passend = !emp.id && text ? empfaenger.find(x => x.name.toLowerCase() === text.toLowerCase()) : null
    if (text && !emp.id && !emp.neu && !passend && text !== altText) {
      setFehler('Empfänger aus der Liste wählen oder als neuen Empfänger anlegen.')
      return
    }
    setLaeuft(true)
    try {
      await onSave({
        ...f,
        empfaenger: text || null,
        empfaenger_id: emp.id ?? passend?.id ?? null,
        neuerEmpfaenger: emp.neu ? text : null,
        konto_id: f.konto_id ? Number(f.konto_id) : null,
        kategorie_id: f.kategorie_id ? Number(f.kategorie_id) : null,
        betrag: Number(f.betrag),
        end_datum: f.end_datum || null,
      })
    } catch (err) {
      const d = err?.response?.data?.detail
      setFehler(typeof d === 'string' ? d : Array.isArray(d) ? d.map(x => x.msg).join(' · ') : 'Speichern fehlgeschlagen.')
      setLaeuft(false)
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={bearbeiten ? 'Vorlage bearbeiten' : 'Neue Vorlage'}
      maxWidth="max-w-2xl"
      footer={
        <>
          {fehler && <div className="text-sm text-red-600">{fehler}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={laeuft}>Abbrechen</button>
            <button type="submit" form="wb-formular" className="btn btn-primary btn-sm" disabled={laeuft}>
              {laeuft ? 'Speichert…' : 'Speichern'}
            </button>
          </div>
        </>
      }
    >
      <form id="wb-formular" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <EmpfaengerFeld empfaenger={empfaenger} wert={emp} onChange={setEmp} altText={altText} />
        </div>
        <div>
          <label className="label">Betrag (negativ = Ausgabe)</label>
          <CurrencyInput required value={f.betrag} onChange={(n) => set('betrag', n ?? '')} />
        </div>
        <div>
          <label className="label" htmlFor="wb-rhythmus">Rhythmus</label>
          <Auswahl titel="Rhythmus" id="wb-rhythmus" className="input" value={f.rhythmus} onChange={e => set('rhythmus', e.target.value)}>
            <option value="monatlich">Monatlich</option>
            <option value="zweimonatlich">Alle 2 Monate</option>
            <option value="quartal">Quartalsweise</option>
            <option value="jaehrlich">Jährlich</option>
          </Auswahl>
        </div>
        <div>
          <label className="label" htmlFor="wb-konto">Konto</label>
          <Auswahl titel="Konto" id="wb-konto" className="input" value={f.konto_id} onChange={e => set('konto_id', e.target.value)}>
            <option value="">– kein –</option>
            {kontoOptionen(konten)}
          </Auswahl>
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
          <label className="label" htmlFor="wb-start">Start-Datum</label>
          <input id="wb-start" className="input" type="date" required min="2000-01-01" max="2199-12-31"
            value={f.start_datum} onChange={e => set('start_datum', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="wb-ende">End-Datum (optional)</label>
          <input id="wb-ende" className="input" type="date" min="2000-01-01" max="2199-12-31"
            value={f.end_datum || ''} onChange={e => set('end_datum', e.target.value)} />
        </div>
        {bearbeiten && (
          <div className="flex items-center gap-2">
            <input type="checkbox" role="switch" className="schieber" id="wb-aktiv" checked={f.aktiv} onChange={e => set('aktiv', e.target.checked)} />
            <label htmlFor="wb-aktiv" className="text-sm text-gray-700">Aktiv</label>
          </div>
        )}
      </form>
    </Modal>
  )
}

// Die Spalte „Geplant bis": rot nur, wenn der nächste fällige Termin keine
// Buchung hat – dass weiter hinten noch nichts generiert ist, ist normal.
function GeplantZelle({ wb }) {
  if (!wb.aktiv) return <span className="text-gray-400">–</span>
  if (wb.luecke) {
    return (
      <div>
        <span className="badge-red">{wb.geplant_bis ? fmtTag(wb.geplant_bis) : 'nichts generiert'}</span>
        <div className="text-xs text-red-600 mt-0.5">nächster Termin {fmtTag(wb.naechster_termin)} fehlt</div>
      </div>
    )
  }
  if (!wb.naechster_termin) {
    return (
      <div className="text-gray-400">
        {fmtTag(wb.geplant_bis)}
        <div className="text-xs">kein Termin mehr bis zum Ende</div>
      </div>
    )
  }
  return <span className="text-gray-700">{fmtTag(wb.geplant_bis)}</span>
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
  const { confirm, dialog } = useConfirm()
  const [liste, setListe] = useState([])
  const [konten, setKonten] = useState([])
  const [kategorien, setKategorien] = useState([])
  const [empfaenger, setEmpfaenger] = useState([])
  // null = kein Dialog, {} = neue Vorlage, sonst die Vorlage zum Bearbeiten
  const [formular, setFormular] = useState(null)
  const [filterText, setFilterText] = useState('')
  const [filterKonto, setFilterKonto] = useState('')
  const [nurLuecken, setNurLuecken] = useState(false)
  // Vorschau aus der PATCH-Antwort: welche geplanten Buchungen an der gerade
  // gespeicherten Aenderung haengen. null = keine, dann erscheint kein Dialog.
  const [mitziehen, setMitziehen] = useState(null)
  const [meldung, setMeldung] = useState(null)

  // Alle Vorlagen, auch inaktive: eine stillgelegte soll sichtbar bleiben,
  // sonst ist sie nach dem Umschalten nicht wieder einzuschalten.
  const load = () => wiederkehrendApi.list(false).then(r => setListe(r.data))
  const ladeEmpfaenger = () => empfaengerApi.list().then(r => setEmpfaenger(r.data))

  useEffect(() => {
    load()
    ladeEmpfaenger()
    kontenApi.list().then(r => setKonten(r.data))
    kategorienApi.flat().then(r => setKategorien(r.data))
  }, [])

  const kontoName = id => konten.find(k => k.id === id)?.name ?? '–'
  const katName = id => kategorien.find(k => k.id === id)?.name ?? '–'
  const stammIds = useMemo(() => new Set(empfaenger.map(e => e.id)), [empfaenger])

  const luecken = liste.filter(wb => wb.luecke).length
  const gefilterteListe = useMemo(() => {
    const text = filterText.toLowerCase()
    return liste
      .filter(wb => {
        if (nurLuecken && !wb.luecke) return false
        if (filterKonto && String(wb.konto_id) !== filterKonto) return false
        if (text && !(wb.empfaenger ?? '').toLowerCase().includes(text)) return false
        return true
      })
      .sort((a, b) => (b.aktiv - a.aktiv) || (a.empfaenger ?? '').localeCompare(b.empfaenger ?? '', 'de'))
  }, [liste, filterText, filterKonto, nurLuecken])

  const speichern = async (data) => {
    const { neuerEmpfaenger, ...rest } = data
    if (neuerEmpfaenger) {
      const r = await empfaengerApi.create({ name: neuerEmpfaenger })
      rest.empfaenger_id = r.data.id
      await ladeEmpfaenger()
    }
    setMeldung(null)
    if (!formular?.id) {
      const neu = { ...rest }
      delete neu.aktiv
      await wiederkehrendApi.create(neu)
      setFormular(null)
      await load()
      return
    }
    const id = formular.id
    const r = await wiederkehrendApi.update(id, rest)
    // Erst den Bearbeiten-Dialog schließen, dann den Mitziehen-Dialog öffnen –
    // nie zwei Dialoge übereinander. Nur fragen, wenn wirklich etwas
    // betroffen ist: ein Dialog bei jeder Speicherung wird bald ungelesen
    // weggeklickt.
    setFormular(null)
    await load()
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
    load()
    const teile = []
    if (e.geaendert) teile.push(`${e.geaendert} geändert`)
    if (e.geloescht) teile.push(`${e.geloescht} gelöscht`)
    if (e.angelegt) teile.push(`${e.angelegt} neu angelegt`)
    if (e.uebersprungen) teile.push(`${e.uebersprungen} übersprungen`)
    setMeldung(teile.length ? `Geplante Buchungen: ${teile.join(', ')}.` : 'Es war nichts zu tun.')
  }

  const gefiltert = filterText || filterKonto || nurLuecken

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
        <h1 className="text-xl font-bold text-gray-900">Wiederkehrende Buchungen</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setFormular({})}>
          + Neue Vorlage
        </button>
      </div>

      {meldung && (
        <div className="mb-4 rounded px-4 py-3 text-sm bg-green-50 text-green-800 border border-green-200">
          {meldung}
        </div>
      )}

      <div className="card p-3 mb-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="label" htmlFor="wb-suche">Suche</label>
          <input
            id="wb-suche"
            className="input w-52"
            placeholder="Empfänger…"
            value={filterText}
            onChange={e => setFilterText(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="wb-filter-konto">Konto</label>
          <Auswahl titel="Konto" id="wb-filter-konto" className="input" value={filterKonto} onChange={e => setFilterKonto(e.target.value)}>
            <option value="">Alle</option>
            {kontoOptionen(konten)}
          </Auswahl>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700 min-h-[38px]">
          <input type="checkbox" className="haken" checked={nurLuecken} onChange={e => setNurLuecken(e.target.checked)} />
          Nur mit Lücke
        </label>
        {gefiltert && (
          <button className="btn btn-secondary btn-sm self-end" onClick={() => { setFilterText(''); setFilterKonto(''); setNurLuecken(false) }}>
            Zurücksetzen
          </button>
        )}
        {luecken > 0 && (
          <span className="ml-auto self-center text-sm font-medium text-red-600">
            {luecken === 1 ? '1 Vorlage mit Lücke' : `${luecken} Vorlagen mit Lücke`}
          </span>
        )}
      </div>

      <div className="card overflow-x-auto">
        {gefilterteListe.length === 0 ? (
          <div className="p-6 text-center text-gray-400">
            {gefiltert ? 'Keine Treffer.' : 'Noch keine Vorlagen. Lege wiederkehrende Zahlungen (Miete, Versicherungen, …) an.'}
          </div>
        ) : (
          <table className="tabelle-mobil min-w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Empfänger</th>
                <th className="px-4 py-2 text-right">Betrag</th>
                <th className="px-4 py-2 text-left">Rhythmus</th>
                <th className="px-4 py-2 text-left">Konto</th>
                <th className="px-4 py-2 text-left">Kategorie</th>
                <th className="px-4 py-2 text-left">Start · Ende</th>
                <th className="px-4 py-2 text-left">Geplant bis</th>
                <th className="px-4 py-2 text-center">Aktiv</th>
                <th className="px-4 py-2 text-right"><span className="sr-only">Aktionen</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {gefilterteListe.map(wb => (
                <tr key={wb.id} className={`odd:bg-white even:bg-gray-50 hover:bg-blue-50 ${wb.aktiv ? '' : 'opacity-50'}`}>
                  <td className="px-4 py-2">
                    <div className="font-medium">{wb.empfaenger ?? '–'}</div>
                    {wb.empfaenger && !(wb.empfaenger_id && stammIds.has(wb.empfaenger_id)) && (
                      <div className="text-xs text-amber-700 whitespace-nowrap" title="Kein Empfänger-Stammsatz verknüpft – beim Bearbeiten auswählen">nur Text</div>
                    )}
                  </td>
                  <td className={`px-4 py-2 text-right font-mono whitespace-nowrap ${wb.betrag < 0 ? 'text-red-500' : 'text-green-600'}`}>
                    {fmt(wb.betrag)}
                  </td>
                  <td className="px-4 py-2 text-gray-600">{RHYTHMUS_LABEL[wb.rhythmus]}</td>
                  <td className="px-4 py-2 text-gray-600">{kontoName(wb.konto_id)}</td>
                  <td className="px-4 py-2 text-gray-600">{katName(wb.kategorie_id)}</td>
                  <td className="px-4 py-2 text-gray-500 whitespace-nowrap">
                    {fmtTag(wb.start_datum)}{wb.end_datum ? ` · bis ${fmtTag(wb.end_datum)}` : ''}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap"><GeplantZelle wb={wb} /></td>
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
                      <button className="btn-secondary btn-icon" title="Bearbeiten" aria-label={`Vorlage ${wb.empfaenger ?? ''} bearbeiten`} onClick={() => setFormular(wb)}>
                        <PencilIcon />
                      </button>
                      <button className="btn-danger btn-icon" title="Löschen" aria-label={`Vorlage ${wb.empfaenger ?? ''} löschen`} onClick={() => handleDelete(wb.id)}>
                        ×
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-gray-500 mt-2">
        „Geplant bis“ ist der Termin der letzten schon generierten Buchung. Rot nur, wenn der nächste
        fällige Termin keine Buchung hat – dann fehlt die Zahlung in der Liquidität. Generiert wird auf
        der Liquiditätsseite.
      </p>
      {formular && (
        <WbDialog
          initial={formular.id ? {
            ...formular,
            konto_id: formular.konto_id ?? '',
            kategorie_id: formular.kategorie_id ?? '',
            end_datum: formular.end_datum ?? '',
            empfaenger_id: formular.empfaenger_id && stammIds.has(formular.empfaenger_id) ? formular.empfaenger_id : null,
          } : null}
          konten={konten}
          kategorien={kategorien}
          empfaenger={empfaenger}
          onSave={speichern}
          onClose={() => setFormular(null)}
        />
      )}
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
