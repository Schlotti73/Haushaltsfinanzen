import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { buchungenApi, kontenApi, kategorienApi, projekteApi, empfaengerApi, geschaefteApi } from '../api'
import { auswaehlbareKonten } from '../kontoAuswahl'
import BuchungForm from '../components/BuchungForm'
import Modal from '../components/Modal'
import KategorieSelect from '../components/KategorieSelect'
import { useConfirm } from '../components/useConfirm'
import { PencilIcon } from '../components/icons'
import { useAuth } from '../AuthContext'
import Auswahl from '../components/Auswahl'
import { kontoOptionen } from '../kontoOptionen'

function TransferDialog({ buchung, konten, kategorien, onClose, onDone, onZurBuchung }) {
  const [kandidaten, setKandidaten] = useState([])
  const [partner, setPartner] = useState(null)
  useEffect(() => {
    if (buchung.ist_transfer && buchung.gegenbuchung_id) {
      buchungenApi.get(buchung.gegenbuchung_id).then(r => setPartner(r.data)).catch(() => setPartner(null))
    }
  }, [buchung.ist_transfer, buchung.gegenbuchung_id])
  const [zielkontoId, setZielkontoId] = useState('')
  const [kategorieId, setKategorieId] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    buchungenApi.transferKandidaten(buchung.id).then(r => setKandidaten(r.data))
  }, [buchung.id])
  const verknuepfe = async (gegId) => {
    const r = await buchungenApi.transferVerknuepfen(buchung.id, gegId)
    onDone([
      { ...r.data },
      { id: gegId, ist_transfer: true, gegenbuchung_id: buchung.id },
    ])
    onClose()
  }
  const loese = async () => {
    const partnerId = buchung.gegenbuchung_id
    const r = await buchungenApi.transferLoesen(buchung.id)
    const patches = [{ ...r.data }]
    if (partnerId) patches.push({ id: partnerId, ist_transfer: false, gegenbuchung_id: null })
    onDone(patches)
    onClose()
  }
  const erstelleNeu = async () => {
    if (!zielkontoId) return
    setSaving(true)
    try {
      const r = await buchungenApi.transferNeu(buchung.id, zielkontoId, kategorieId || null)
      onDone([{ ...r.data }])
      onClose()
    } finally {
      setSaving(false)
    }
  }
  const fmt = (b) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(b)
  const kontoName = (id) => konten.find(k => k.id === id)?.name ?? '–'
  // Zielkonto wird neu gewählt -> nur aktive anbieten (das eigene Konto nie).
  const andereKonten = auswaehlbareKonten(konten, zielkontoId).filter(k => k.id !== buchung.konto_id)
  return (
    <Modal onClose={onClose} title={`Transfer – ${buchung.empfaenger}`} maxWidth="max-w-lg">
      <div className="space-y-4">
        {buchung.ist_transfer && (
          <>
            <p className="text-sm text-gray-600">Diese Buchung ist ein Transfer. Gegenbuchung:</p>
            {partner ? (
              <div className="rounded-lg border border-purple-200 bg-purple-50 p-3 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
                <span className="text-gray-500">Konto</span><strong>{kontoName(partner.konto_id)}</strong>
                <span className="text-gray-500">Datum</span><span>{partner.datum}</span>
                <span className="text-gray-500">Betrag</span>
                <span className={`font-mono font-semibold ${partner.betrag < 0 ? 'text-red-600' : 'text-green-700'}`}>{fmt(partner.betrag)}</span>
                <span className="text-gray-500">Empfänger</span><span>{partner.empfaenger || '–'}</span>
              </div>
            ) : (
              <p className="text-sm text-gray-400">Lädt…</p>
            )}
            {partner && (
              <button type="button" className="text-sm text-blue-600 hover:underline text-left"
                onClick={() => { onZurBuchung(partner); onClose() }}>
                Zur Gegenbuchung springen →
              </button>
            )}
            <button className="btn-danger w-full justify-center" onClick={loese}>Transfer-Verknüpfung lösen</button>
          </>
        )}

        {!buchung.ist_transfer && (
          <>
            {/* Neue Gegenbuchung erstellen */}
            <div className="rounded-lg border border-gray-200 p-4 space-y-3">
              <p className="text-sm font-medium text-gray-700">Neue Gegenbuchung erstellen</p>
              <p className="text-xs text-gray-400">
                Erstellt automatisch eine Buchung über {fmt(-buchung.betrag)} auf dem Zielkonto.
              </p>
              <div className="flex gap-2">
                <Auswahl
                  titel="Zielkonto"
                  className="input flex-1"
                  value={zielkontoId}
                  onChange={e => setZielkontoId(e.target.value)}
                >
                  <option value="">Zielkonto wählen…</option>
                  {kontoOptionen(andereKonten)}
                </Auswahl>
              </div>
              <KategorieSelect
                kategorien={kategorien}
                value={kategorieId}
                onChange={id => setKategorieId(id)}
                placeholder="Keine Kategorie"
              />
              <button
                className="btn-primary w-full justify-center"
                disabled={!zielkontoId || saving}
                onClick={erstelleNeu}
              >
                {saving ? '…' : 'Gegenbuchung erstellen'}
              </button>
            </div>

            {/* Vorhandene Buchung verknüpfen */}
            {kandidaten.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">Vorhandene Buchung verknüpfen</p>
                {kandidaten.map(k => (
                  <button key={k.id} className="w-full text-left card hover:border-blue-300 p-3" onClick={() => verknuepfe(k.id)}>
                    <div className="flex justify-between">
                      <span className="font-medium">{k.empfaenger || '–'}</span>
                      <span className={`font-mono font-medium ${k.betrag < 0 ? 'text-red-600' : 'text-green-700'}`}>
                        {fmt(k.betrag)}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5">{k.datum} · {kontoName(k.konto_id)}</div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

const ABGLEICH_LABEL = {
  bar_ohne_konto: { label: 'Bar (kein Konto)', cls: 'badge-gray' },
  offen: { label: 'Offen – wartet auf die Bank-Buchung', cls: 'badge-blue' },
  verknuepft: { label: 'Abgeglichen', cls: 'badge-green' },
}

// Haushaltsbuch-Deckung aus Sicht einer Buchung. Drei Lagen:
//  - Platzhalter (quelle haushaltsbuch): Eintrag zeigen; ist er offen, Bank-Buchungen anbieten
//  - Bank-Buchung mit Eintrag: Eintrag zeigen, Verknuepfung loesen
//  - Bank-Buchung ohne Eintrag: offene Eintraege (ihre Platzhalter) anbieten
// Abgleichen ersetzt immer den Platzhalter durch die Bank-Buchung - es bleibt
// eine Buchung uebrig, deshalb laedt die Liste danach neu.
function HHDialog({ buchung, konten, geschaefte, onClose, onDone }) {
  const istPlatzhalter = buchung.quelle === 'haushaltsbuch'
  const hatEintrag = !!buchung.hh_abgleich_status
  const [eintrag, setEintrag] = useState(null)
  const [kandidaten, setKandidaten] = useState([])
  const [suchText, setSuchText] = useState('')
  const [suchErgebnisse, setSuchErgebnisse] = useState([])
  const [fehler, setFehler] = useState('')
  const kontoName = (id) => konten.find(k => k.id === id)?.name ?? '–'

  const sucheBank = istPlatzhalter && buchung.hh_abgleich_status === 'offen'
  const sucheEintrag = !istPlatzhalter && !hatEintrag

  useEffect(() => {
    if (hatEintrag) buchungenApi.hhEintrag(buchung.id).then(r => setEintrag(r.data)).catch(() => {})
    if (sucheBank || sucheEintrag) buchungenApi.hhKandidaten(buchung.id).then(r => setKandidaten(r.data))
  }, [buchung.id, hatEintrag, sucheBank, sucheEintrag])

  useEffect(() => {
    if (!(sucheBank || sucheEintrag) || !suchText.trim()) { setSuchErgebnisse([]); return }
    const t = setTimeout(() => {
      buchungenApi.list({ suche: suchText.trim(), pro_seite: 20 }).then(r => setSuchErgebnisse(
        r.data.items.filter(b => b.id !== buchung.id && (sucheBank
          ? b.quelle !== 'haushaltsbuch' && !b.hh_abgleich_status && !b.ist_transfer
          : b.quelle === 'haushaltsbuch' && b.hh_abgleich_status === 'offen'))
      ))
    }, 300)
    return () => clearTimeout(t)
  }, [suchText, buchung.id, sucheBank, sucheEintrag])

  const verknuepfe = async (andereId) => {
    setFehler('')
    try {
      await buchungenApi.hhVerknuepfen(buchung.id, andereId)
      onDone(); onClose()
    } catch (e) {
      setFehler(e.response?.data?.detail || 'Abgleich fehlgeschlagen')
    }
  }
  const loese = async () => {
    await buchungenApi.hhLoesen(buchung.id)
    onDone(); onClose()
  }

  // Neuer Eintrag direkt an dieser Bank-Buchung – nur für gebuchte Ausgaben.
  const kannAnlegen = sucheEintrag && buchung.status === 'gebucht' && buchung.betrag < 0 && !buchung.ist_transfer
  const [neuGeschaeft, setNeuGeschaeft] = useState(
    () => String(geschaefte.find(g => buchung.empfaenger_id && g.empfaenger_id === buchung.empfaenger_id)?.id ?? ''),
  )
  const vorbelegt = !!neuGeschaeft && geschaefte.some(g => String(g.id) === neuGeschaeft && g.empfaenger_id === buchung.empfaenger_id)
  const legeAn = async () => {
    setFehler('')
    const r = await buchungenApi.hhEintraegeAnlegen([{ buchung_id: buchung.id, geschaeft_id: Number(neuGeschaeft) }])
    if (r.data.fehler.length) { setFehler(r.data.fehler[0].grund); return }
    onDone(); onClose()
  }

  const KandidatButton = ({ k }) => (
    <button className={`w-full text-left card p-3 hover:border-blue-300 ${k.passend ? 'border-blue-200 bg-blue-50' : ''}`} onClick={() => verknuepfe(k.id)}>
      <div className="flex justify-between gap-3">
        <span className="font-medium truncate">{k.empfaenger || '–'}</span>
        <span className={`font-mono font-medium whitespace-nowrap ${k.betrag < 0 ? 'text-red-600' : 'text-green-700'}`}>{fmt(k.betrag)}</span>
      </div>
      <div className="text-xs text-gray-500 mt-0.5">{k.datum} · {kontoName(k.konto_id)}{k.passend ? ' · passt genau' : ''}</div>
    </button>
  )

  const titel = hatEintrag ? 'Haushaltsbuch-Eintrag' : 'Mit Haushaltsbuch abgleichen'
  return (
    <Modal onClose={onClose} title={titel} maxWidth="max-w-lg">
      <div className="space-y-3">
        {hatEintrag && (eintrag ? (
          <div className="rounded-lg border border-gray-200 p-3 space-y-1">
            <div className="flex justify-between items-center gap-3">
              <span className="font-medium">{eintrag.geschaeft?.name || buchung.empfaenger || '–'}</span>
              <span className="font-mono font-medium text-red-600">{fmt(-eintrag.betrag_gesamt)}</span>
            </div>
            <div className="text-xs text-gray-500">{eintrag.datum} · {eintrag.bezahlart} · {eintrag.positionen?.length ?? 0} Positionen</div>
            {(() => { const l = ABGLEICH_LABEL[eintrag.abgleich_status]; return l ? <span className={`badge ${l.cls}`}>{l.label}</span> : null })()}
          </div>
        ) : <p className="text-gray-400 text-sm">Lädt…</p>)}

        {hatEintrag && !istPlatzhalter && (
          <>
            <p className="text-sm text-gray-600">Diese Bank-Buchung deckt den Eintrag. Lösen gibt ihm wieder eine eigene Platzhalter-Buchung, er steht danach auf „offen“.</p>
            <button className="btn-danger w-full justify-center" onClick={loese}>Verknüpfung lösen</button>
          </>
        )}
        {istPlatzhalter && buchung.hh_abgleich_status === 'bar_ohne_konto' && (
          <p className="text-sm text-gray-600">Barzahlung – dazu gibt es keine Bank-Buchung, ein Abgleich ist nicht nötig.</p>
        )}

        {(sucheBank || sucheEintrag) && (
          <>
            <p className="text-sm text-gray-600">
              {sucheBank ? 'Passende Bank-Buchungen:' : 'Offene Haushaltsbuch-Einträge, die passen könnten:'}
            </p>
            {kandidaten.map(k => <KandidatButton key={k.id} k={k} />)}
            {kandidaten.length === 0 && <p className="text-sm text-gray-400">Keine Vorschläge.</p>}
            <div>
              <label className="label">{kandidaten.length ? 'Oder suchen' : 'Suchen'}</label>
              <input className="input" placeholder="Empfänger suchen…" value={suchText}
                onChange={e => setSuchText(e.target.value)} autoFocus={kandidaten.length === 0} />
            </div>
            {suchErgebnisse.map(k => <KandidatButton key={k.id} k={k} />)}
            {suchText.trim() && suchErgebnisse.length === 0 && <p className="text-gray-400 text-sm">Keine Buchungen gefunden</p>}
            <p className="text-xs text-gray-500">Abgleichen hängt den Eintrag an die Bank-Buchung und <strong>löscht den Platzhalter</strong> – danach zählt der Einkauf nur noch einmal.</p>
          </>
        )}
        {kannAnlegen && (
          <div className="rounded-lg border border-gray-200 p-3 space-y-2">
            <p className="text-sm font-medium">Neuen Eintrag aus dieser Buchung anlegen</p>
            <div>
              <label className="label" htmlFor="hh-neu-geschaeft">Geschäft</label>
              <Auswahl titel="Geschäft" id="hh-neu-geschaeft" className="input" value={neuGeschaeft} onChange={e => setNeuGeschaeft(e.target.value)}>
                <option value="">– Geschäft wählen –</option>
                {geschaefte.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Auswahl>
              <p className="text-xs text-gray-500 mt-1">
                {vorbelegt ? 'Vorbelegt über den Empfänger-Link des Geschäfts.' : 'Der Empfänger ist mit keinem Geschäft verknüpft – bitte wählen.'}
              </p>
            </div>
            <p className="text-xs text-gray-500">Der Eintrag hängt gleich an dieser Buchung und gilt als abgeglichen, ohne Artikel. Datum ist das Bank-Datum; Artikel, Foto und Datum kannst du im Haushaltsbuch nachtragen.</p>
            <button className="btn-primary" disabled={!neuGeschaeft} onClick={legeAn}>Eintrag anlegen</button>
          </div>
        )}
        {fehler && <p className="text-sm text-red-600">{fehler}</p>}
      </div>
    </Modal>
  )
}

// Haushaltsbuch-Einträge zu mehreren Bank-Buchungen auf einmal anlegen. Das
// Geschäft ist über den Empfänger-Link vorbelegt; ohne Geschäft wird eine Zeile
// übersprungen. Nicht geeignete Buchungen (Einnahmen, Transfers, Platzhalter,
// schon gedeckte) zeigt der Dialog gar nicht erst an.
function HhbAnlegenDialog({ buchungen, geschaefte, onClose, onDone }) {
  const geeignet = buchungen.filter(b => b.status === 'gebucht' && b.betrag < 0 && !b.ist_transfer
    && b.quelle !== 'haushaltsbuch' && !b.hh_abgleich_status)
  const [wahl, setWahl] = useState(() => Object.fromEntries(geeignet.map(b => [b.id,
    String(geschaefte.find(g => b.empfaenger_id && g.empfaenger_id === b.empfaenger_id)?.id ?? '')])))
  const [fehler, setFehler] = useState([])
  const [laeuft, setLaeuft] = useState(false)
  const bereit = geeignet.filter(b => wahl[b.id])
  const ohne = geeignet.length - bereit.length
  const uebrig = buchungen.length - geeignet.length

  const anlegen = async () => {
    setLaeuft(true)
    const r = await buchungenApi.hhEintraegeAnlegen(bereit.map(b => ({ buchung_id: b.id, geschaeft_id: Number(wahl[b.id]) })))
    setLaeuft(false)
    if (r.data.fehler.length) { setFehler(r.data.fehler); onDone(false); return }
    onDone(true)
  }
  const zeile = (id) => buchungen.find(b => b.id === id)

  return (
    <Modal onClose={onClose} title="Haushaltsbuch-Einträge anlegen" maxWidth="max-w-2xl">
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          Jeder Eintrag hängt direkt an seiner Bank-Buchung und gilt damit als abgeglichen. Es entsteht kein
          Platzhalter, Saldo und Statistik ändern sich nicht. Artikel und Foto kannst du später im Haushaltsbuch ergänzen.
        </p>
        {geeignet.length > 0 ? (
          <div className="border rounded-lg divide-y max-h-80 overflow-y-auto">
            {geeignet.map(b => (
              <div key={b.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2">
                <div className="text-sm min-w-0">
                  <span className="font-medium">{b.empfaenger || '–'}</span>
                  <span className="text-gray-500"> · {b.datum} · {fmt(b.betrag)}</span>
                </div>
                <Auswahl className={`input sm:w-48 ${wahl[b.id] ? '' : 'border-amber-500'}`} value={wahl[b.id]}
                  aria-label={`Geschäft für ${b.empfaenger || 'Buchung'} vom ${b.datum}`}
                  onChange={e => setWahl(w => ({ ...w, [b.id]: e.target.value }))}>
                  <option value="">– Geschäft wählen –</option>
                  {geschaefte.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </Auswahl>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-gray-500">Keine der ausgewählten Buchungen ist ein Einkauf ohne Haushaltsbuch-Eintrag.</p>}
        {ohne > 0 && <p className="text-xs text-amber-700">{ohne === 1 ? '1 Buchung hat' : `${ohne} Buchungen haben`} kein Geschäft und {ohne === 1 ? 'wird' : 'werden'} übersprungen, solange keins gewählt ist.</p>}
        {uebrig > 0 && <p className="text-xs text-gray-500">{uebrig === 1 ? '1 ausgewählte Buchung kommt' : `${uebrig} ausgewählte Buchungen kommen`} nicht in Frage (Einnahme, Transfer, geplant oder schon im Haushaltsbuch).</p>}
        {fehler.length > 0 && (
          <div className="text-sm text-red-700 space-y-1">
            <p>Nicht angelegt:</p>
            <ul className="list-disc pl-5">{fehler.map(f => <li key={f.buchung_id}>{zeile(f.buchung_id)?.empfaenger || f.buchung_id} {zeile(f.buchung_id)?.datum}: {f.grund}</li>)}</ul>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>{fehler.length ? 'Schließen' : 'Abbrechen'}</button>
          {!fehler.length && (
            <button className="btn-primary" disabled={!bereit.length || laeuft} onClick={anlegen}>
              {bereit.length === 1 ? '1 Eintrag anlegen' : `${bereit.length} Einträge anlegen`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

function fmt(n) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n)
}

function fmtDatum(s) {
  if (!s) return '–'
  // ISO yyyy-MM-dd: identisch zur serverseitigen Sortierung, keine Format-Diskrepanz
  return s
}

// Ueberfaellig ist kein gespeicherter Status, sondern ein gerechneter Zustand:
// geplant und der Termin liegt vor heute. Darum auch hier eine Abkuerzung und
// keine Erweiterung des CheckConstraints - ein dritter DB-Wert muesste von
// jemandem umgeschaltet werden und waere in jeder "status IN (...)"-Abfrage der
// App nachzutragen, sonst fiele die Buchung still aus Kurve und Statistik.
// Rueckfrage beim Loeschen: nennt, was am Haushaltsbuch und an Transfers
// haengt. Ein Platzhalter nimmt seinen Eintrag samt Fotos mit, eine
// Bank-Buchung gibt ihn frei (er bekommt wieder einen Platzhalter).
function loeschFrage(v) {
  const n = v.anzahl
  const was = n === 1 ? 'Buchung' : `${n} Buchungen`
  const weg = v.eintraege_mitloeschen
  const frei = v.eintraege_freigeben
  if (!weg.length && !frei.length && !v.transfers_bereinigen) return { text: `${was} löschen?`, knopf: 'Löschen' }
  const eintragZeile = (e) => (
    <li key={e.eintrag_id}>
      <strong>{e.datum} · {e.geschaeft || '–'} · {fmt(e.betrag)} {e.bezahlart}</strong>
      <span className="text-gray-500"> – {e.positionen} Positionen, {e.fotos} {e.fotos === 1 ? 'Foto' : 'Fotos'}</span>
    </li>
  )
  const liste = (es) => (
    <>
      <ul className="mt-1 list-disc pl-5">{es.slice(0, 5).map(eintragZeile)}</ul>
      {es.length > 5 && <span className="text-gray-500">… und {es.length - 5} weitere</span>}
    </>
  )
  const fotos = weg.reduce((summe, e) => summe + e.fotos, 0)
  const text = (
    <span className="block space-y-3 text-sm">
      <span className="block text-base">{was} löschen?</span>
      {weg.length > 0 && (
        <span className="block">
          {n === 1 ? 'Diese Buchung ist der Platzhalter eines Haushaltsbuch-Eintrags' : `${weg.length} davon sind Platzhalter von Haushaltsbuch-Einträgen`}.
          {' '}Ohne Buchung kann ein Eintrag nicht bestehen – er wird mitgelöscht{fotos ? ', samt Fotos' : ''}:
          {liste(weg)}
        </span>
      )}
      {frei.length > 0 && (
        <span className="block">
          {frei.length === 1 ? 'An dieser Bank-Buchung hängt ein Haushaltsbuch-Eintrag' : `An ${frei.length} Bank-Buchungen hängen Haushaltsbuch-Einträge`}.
          {' '}Er bleibt erhalten, bekommt wieder eine Platzhalter-Buchung und steht auf „offen“:
          {liste(frei)}
        </span>
      )}
      {v.transfers_bereinigen > 0 && (
        <span className="block text-gray-600">
          {v.transfers_bereinigen === 1
            ? 'Die Gegenbuchung des Transfers bleibt stehen und ist danach kein Transfer mehr.'
            : `${v.transfers_bereinigen} Gegenbuchungen bleiben stehen und sind danach keine Transfers mehr.`}
        </span>
      )}
    </span>
  )
  let knopf = 'Löschen'
  if (weg.length === 1 && n === 1) knopf = fotos ? 'Eintrag samt Foto löschen' : 'Eintrag mitlöschen'
  else if (weg.length) knopf = 'Mit Einträgen löschen'
  return { text, knopf }
}

function istUeberfaellig(b) {
  return b.status === 'geplant' && b.datum < new Date().toISOString().slice(0, 10)
}

// Der Status "gebucht + geplant bis Monatsende" ist eine Frontend-Abkuerzung und
// wird hier in die Filterfelder uebersetzt, die das Backend kennt. Liste und
// Mehrfachaenderung nutzen dieselbe Aufloesung, damit "alle gefilterten" genau
// die Buchungen trifft, die auch angezeigt werden.
function resolveFilter(filter) {
  if (filter.status === 'ueberfaellig') {
    const gestern = new Date()
    gestern.setDate(gestern.getDate() - 1)
    return { ...filter, status: 'geplant', datum_bis: gestern.toISOString().slice(0, 10) }
  }
  const m = filter.status?.match(/^gebucht_geplant_m(\d)$/)
  if (!m) return filter
  const now = new Date()
  const bis = new Date(now.getFullYear(), now.getMonth() + Number(m[1]) + 1, 0)
  const pad = (n) => String(n).padStart(2, '0')
  return {
    ...filter,
    status: '',
    datum_von: '',
    geplant_ab: new Date().toISOString().slice(0, 10),
    datum_bis: `${bis.getFullYear()}-${pad(bis.getMonth() + 1)}-${pad(bis.getDate())}`,
  }
}

// Setzt Kategorie, Empfaenger oder Status fuer viele Buchungen auf einmal.
// Nur angehakte Felder werden uebertragen - alles andere bleibt unangetastet.
// Ein Knopf statt drei: die Typ-Auswahl klappt darunter auf.
// CSV und Excel laedt der Browser direkt, PDF entsteht aus der Druckansicht.
const EXPORT_TYPEN = [
  { typ: 'csv', text: 'CSV', hinweis: 'Trennzeichen-Datei' },
  { typ: 'xlsx', text: 'Excel', hinweis: 'Arbeitsmappe .xlsx' },
  { typ: 'html', text: 'PDF', hinweis: 'Druckansicht – dort als PDF speichern' },
]

function ExportMenu({ url }) {
  const [offen, setOffen] = useState(false)
  const bereich = useRef(null)

  useEffect(() => {
    if (!offen) return
    const beiKlickAussen = (e) => {
      if (bereich.current && !bereich.current.contains(e.target)) setOffen(false)
    }
    const beiEscape = (e) => { if (e.key === 'Escape') setOffen(false) }
    document.addEventListener('mousedown', beiKlickAussen)
    document.addEventListener('keydown', beiEscape)
    return () => {
      document.removeEventListener('mousedown', beiKlickAussen)
      document.removeEventListener('keydown', beiEscape)
    }
  }, [offen])

  const waehlen = (typ) => {
    setOffen(false)
    if (typ === 'html') window.open(url(typ), '_blank')
    else window.location.href = url(typ)
  }

  return (
    <div className="relative" ref={bereich}>
      <button
        className="btn-secondary"
        title="Alle gefilterten Zeilen exportieren"
        onClick={() => setOffen((o) => !o)}
      >
        Export <span className="text-xs">▾</span>
      </button>
      {offen && (
        <div className="absolute left-0 sm:left-auto sm:right-0 mt-1 z-20 w-56 rounded border border-gray-200 bg-white shadow-lg py-1">
          {EXPORT_TYPEN.map((e) => (
            <button
              key={e.typ}
              className="block w-full text-left px-3 py-2 hover:bg-gray-50"
              onClick={() => waehlen(e.typ)}
            >
              <span className="font-medium">{e.text}</span>
              <span className="block text-xs text-gray-500">{e.hinweis}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MehrfachAendernDialog({ anzahl, kategorien, empfaenger, onClose, onSave }) {
  const [aktiv, setAktiv] = useState({ kategorie_id: false, empfaenger_id: false, status: false })
  const [werte, setWerte] = useState({ kategorie_id: null, empfaenger_id: null, status: 'gebucht' })
  const [laeuft, setLaeuft] = useState(false)

  const umschalten = (f) => setAktiv((a) => ({ ...a, [f]: !a[f] }))
  const gewaehlt = Object.entries(aktiv).filter(([, v]) => v).map(([k]) => k)

  const speichern = async () => {
    const felder = {}
    for (const f of gewaehlt) {
      felder[f] = werte[f]
      // Der Empfaengername steht als Text an der Buchung und muss mitgezogen
      // werden, sonst zeigt die Liste weiter den alten Namen.
      if (f === 'empfaenger_id') felder.empfaenger = empfaenger.find((e) => e.id === werte.empfaenger_id)?.name ?? null
    }
    setLaeuft(true)
    try { await onSave(felder) } finally { setLaeuft(false) }
  }

  return (
    <Modal onClose={onClose} title={`${anzahl} Buchung${anzahl !== 1 ? 'en' : ''} ändern`}>
      <div className="space-y-3">
        <div>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="haken" checked={aktiv.kategorie_id} onChange={() => umschalten('kategorie_id')} />
            <span className="label mb-0">Kategorie setzen</span>
          </label>
          {aktiv.kategorie_id && (
            <div className="mt-1">
              <KategorieSelect
                kategorien={kategorien}
                value={werte.kategorie_id}
                onChange={(id) => setWerte((w) => ({ ...w, kategorie_id: id }))}
              />
            </div>
          )}
        </div>
        <div>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="haken" checked={aktiv.empfaenger_id} onChange={() => umschalten('empfaenger_id')} />
            <span className="label mb-0">Empfänger setzen</span>
          </label>
          {aktiv.empfaenger_id && (
            <Auswahl titel="Empfänger setzen"
              className="input mt-1"
              value={werte.empfaenger_id ?? ''}
              onChange={(e) => setWerte((w) => ({ ...w, empfaenger_id: e.target.value ? Number(e.target.value) : null }))}
            >
              <option value="">– keiner –</option>
              {empfaenger.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Auswahl>
          )}
        </div>
        <div>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="haken" checked={aktiv.status} onChange={() => umschalten('status')} />
            <span className="label mb-0">Status setzen</span>
          </label>
          {aktiv.status && (
            <Auswahl titel="Status setzen" className="input mt-1" value={werte.status} onChange={(e) => setWerte((w) => ({ ...w, status: e.target.value }))}>
              <option value="gebucht">gebucht</option>
              <option value="geplant">geplant</option>
            </Auswahl>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-secondary" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" disabled={gewaehlt.length === 0 || laeuft} onClick={speichern}>
            {laeuft ? 'Ändert…' : 'Ändern'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

// Status- und Herkunfts-Badges. Von Tabelle und Karte gemeinsam genutzt, damit
// beide Darstellungen nicht auseinanderlaufen.
// Herkunft einer Buchung, die ein Kontoauszug belegt. "import" selbst braucht
// keinen Zusatz; die anderen sagen, dass eine vorhandene Buchung bestaetigt wurde.
const HERKUNFT = {
  wiederkehrend: 'aus Vorlage',
  manuell: 'von Hand',
  haushaltsbuch: 'aus Haushaltsbuch',
}

// Genau ein Abzeichen je Buchung, aus dem Status des Eintrags, den sie deckt -
// am Platzhalter "offen"/"bar", an der Bank-Buchung "✓".
const HHB_ABZEICHEN = {
  verknuepft: { text: 'HHB ✓', cls: 'bg-green-100 text-green-800' },
  offen: { text: 'HHB offen', cls: 'bg-orange-100 text-orange-800' },
  bar_ohne_konto: { text: 'HHB bar', cls: 'bg-gray-100 text-gray-600' },
}

function importTitel(b) {
  if (!b.auszug_dateiname) return 'Durch einen Kontoauszug belegt'
  const zeitraum = b.auszug_von && b.auszug_bis ? ` · ${b.auszug_von} – ${b.auszug_bis}` : ''
  return `Kontoauszug ${b.auszug_dateiname}${zeitraum}`
}

function StatusBadges({ b, hhbAktiv, kontoNameVon, onStatusUmschalten, onTransfer, onHhb }) {
  const gebucht = b.status === 'gebucht'
  // Dritter Zustand, aber kein dritter Status: ueberfaellig wird gerechnet und
  // nie gespeichert. aria-checked bleibt deshalb zweiwertig - der Schieber
  // schaltet weiter zwischen geplant und gebucht - und die gelbe Bahn haengt
  // an einem eigenen Attribut.
  const ueberfaellig = !gebucht && istUeberfaellig(b)
  const wort = gebucht ? 'gebucht' : (ueberfaellig ? 'überfällig' : 'geplant')
  return (
    <div className="flex gap-1 flex-wrap items-center">
      {/* Schieber statt Badge: der Zustand ist einer von zwei und wird hier auch
          umgestellt. Das Wort steht im Reiter, die Bahn traegt die Farbe. */}
      <button
        type="button"
        role="switch"
        aria-checked={gebucht}
        data-ueberfaellig={ueberfaellig ? 'true' : undefined}
        aria-label={`Status: ${wort}`}
        className="statusschieber"
        title={gebucht
          ? 'Zurück auf geplant'
          : (ueberfaellig ? 'Termin ist vorbei – jetzt buchen' : 'Jetzt buchen')}
        onClick={() => onStatusUmschalten(b)}
      >
        <span className="reiter" aria-hidden="true" />
        <span className="wort">{wort}</span>
      </button>
      {b.import_belegt && (
        <span className="badge bg-sky-100 text-sky-800" title={importTitel(b)}>
          ↓ Import{HERKUNFT[b.quelle] && <span className="font-normal text-sky-900"> · {HERKUNFT[b.quelle]}</span>}
        </span>
      )}
      {b.ist_transfer && (
        <button type="button" className="badge bg-purple-100 text-purple-800 cursor-pointer" onClick={() => onTransfer(b)}
          title={b.gegenbuchung_konto_id ? `Gegenbuchung auf ${kontoNameVon(b.gegenbuchung_konto_id)}` : 'Transfer'}>
          Transfer{b.gegenbuchung_konto_id ? ` ↔ ${kontoNameVon(b.gegenbuchung_konto_id)}` : ''}
        </button>
      )}
      {hhbAktiv && HHB_ABZEICHEN[b.hh_abgleich_status] && (() => {
        const a = HHB_ABZEICHEN[b.hh_abgleich_status]
        return <button type="button" className={`badge ${a.cls} cursor-pointer`} onClick={() => onHhb(b)}>{a.text}</button>
      })()}
    </div>
  )
}

function ZeilenAktionen({ b, hhbAktiv, onEdit, onTransfer, onHhb, onDelete }) {
  return (
    <>
      <button className="btn-secondary btn-icon mr-1" title="Bearbeiten" aria-label="Bearbeiten" onClick={() => onEdit(b)}><PencilIcon /></button>
      <button className="btn-secondary btn-sm h-9 mr-1" title="Transfer verknüpfen" onClick={() => onTransfer(b)}>⇄</button>
      {hhbAktiv && <button className="btn-secondary btn-sm h-9 mr-1" title="Haushaltsbuch verknüpfen" onClick={() => onHhb(b)}>HH</button>}
      <button className="btn-danger btn-icon" title="Löschen" aria-label="Löschen" onClick={() => onDelete(b.id)}>×</button>
    </>
  )
}

// Mobile Darstellung einer Buchung: alles Entscheidungsrelevante ohne
// horizontales Scrollen und ohne Aufklappen sichtbar.
function BuchungKarte({ b, katName, kontoName, ausgewaehlt, mehrfachModus, onToggle, ...rest }) {
  return (
    <div className={`border-b px-3 py-2.5 ${ausgewaehlt ? 'bg-blue-100' : 'odd:bg-white even:bg-gray-50'}`}>
      <div className="flex items-start gap-2">
        {mehrfachModus && (
          <input type="checkbox" checked={ausgewaehlt} onChange={() => onToggle(b.id)} className="haken mt-1" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium truncate">{b.empfaenger ?? <span className="text-gray-400">–</span>}</span>
            <span className={`font-mono font-semibold whitespace-nowrap ${b.betrag < 0 ? 'text-red-600' : 'text-green-700'}`}>
              {fmt(b.betrag)}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-gray-500">
            <span className="tabular-nums">{fmtDatum(b.datum)}</span>
            <span> · {katName ?? '–'}</span>
            <span> · {kontoName ?? '–'}</span>
          </div>
          {b.notiz && <div className="mt-0.5 text-xs text-gray-400 truncate">{b.notiz}</div>}
          <AmazonArtikel b={b} />
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <StatusBadges b={b} {...rest} />
            <div className="flex shrink-0 items-center">
              <ZeilenAktionen b={b} {...rest} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Artikel der Amazon-Bestellung (über die Bestellnummer, nicht aus der Notiz).
function AmazonArtikel({ b }) {
  const teil = b.amazon_teil
  if (!b.amazon_artikel?.length && !teil) return null
  const text = b.amazon_artikel.join(' · ')
  const summe = teil?.summe != null
    ? ` über ${new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(teil.summe)}` : ''
  const teilTitel = teil
    ? `Teil ${teil.teil} von ${teil.von} der Bestellung${summe}`
      + (teil.zugewiesen ? '' : ' – Artikel noch nicht zugewiesen, es stehen alle offenen Artikel der Bestellung da')
    : ''
  return (
    <div className="mt-0.5 flex min-w-0 items-start gap-1 text-xs text-gray-600"
      title={[text, teilTitel, `Bestellung ${b.bestellnummer}`].filter(Boolean).join('\n')}>
      <svg className="mt-px h-3.5 w-3.5 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8" />
      </svg>
      {teil && (
        <span className={`shrink-0 rounded px-1 ${teil.zugewiesen ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-800'}`}>
          Teil {teil.teil}/{teil.von}
        </span>
      )}
      <span className="truncate">{text || 'keine Artikel zugewiesen'}</span>
    </div>
  )
}

export default function Buchungen() {
  const { confirm, dialog } = useConfirm()
  const { menue } = useAuth()
  const [items, setItems] = useState([])
  const [gesamt, setGesamt] = useState(0)
  const [kontostand, setKontostand] = useState(null)
  // { saldo, stichtag }: der rein gebuchte Stand zum Filter-Enddatum, fuer den
  // Abgleich mit dem Kontoauszug. Der Stichtag gehoert in den State, weil er in
  // der Beschriftung steht und nur load() ihn aufloesen kann.
  const [standGebucht, setStandGebucht] = useState(null)
  const [standFilterEnde, setStandFilterEnde] = useState(null)
  const [standJahresende, setStandJahresende] = useState(null)
  const [prognose, setPrognose] = useState(null)
  const [seite, setSeite] = useState(1)
  const proSeite = 50

  const FILTER_STORAGE_KEY = 'buchungen_filter'
  const filterDefault = { konto_id: '', kategorie_id: '', nur_diese_kategorie: '', datum_von: '', datum_bis: '', suche: '', status: '' }
  const [filter, setFilter] = useState(() => {
    try { return { ...filterDefault, ...JSON.parse(sessionStorage.getItem(FILTER_STORAGE_KEY) || '{}') } }
    catch { return filterDefault }
  })
  const [konten, setKonten] = useState([])
  const [kategorien, setKategorien] = useState([])
  const [empfaengerListe, setEmpfaengerListe] = useState([])
  const [projekte, setProjekte] = useState([])

  const [showForm, setShowForm] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [transferItem, setTransferItem] = useState(null)
  const [hhItem, setHhItem] = useState(null)
  const [loading, setLoading] = useState(false)
  // Haushaltsbuch im eigenen Menue ausgeblendet: dann auch hier keine Verknuepfung anbieten
  const hhbAktiv = !menue.versteckt.includes('/haushaltsbuch')
  const [auswahl, setAuswahl] = useState(new Set())
  const [mehrfachModus, setMehrfachModus] = useState(false)
  // true = nicht die angehakten Zeilen, sondern alle Treffer des aktuellen Filters
  const [alleGefiltert, setAlleGefiltert] = useState(false)
  const [aendernOffen, setAendernOffen] = useState(false)
  const [hhbAnlegenOffen, setHhbAnlegenOffen] = useState(false)
  const [geschaefte, setGeschaefte] = useState([])

  useEffect(() => {
    sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(filter))
  }, [filter])

  // Filter aus der URL, damit eine Erinnerung auf dem Dashboard direkt auf die
  // gemeinten Buchungen zeigen kann. Der gemerkte Filter wird dabei ersetzt,
  // nicht ergaenzt - sonst schraenkt ein alter Kontofilter das Ergebnis ein,
  // ohne dass man es dem Link ansieht. Danach die Parameter aus der Adresse
  // nehmen, sonst kaemen sie beim Zuruecksetzen wieder.
  const [suchParams, setSuchParams] = useSearchParams()
  useEffect(() => {
    const uebernommen = Object.fromEntries(
      [...suchParams].filter(([k]) => k in filterDefault),
    )
    if (Object.keys(uebernommen).length === 0) return
    setFilter({ ...filterDefault, ...uebernommen })
    setSeite(1)
    setSuchParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    kontenApi.list(false).then((r) => setKonten(r.data))
    kategorienApi.flat().then((r) => setKategorien(r.data))
    projekteApi.list().then((r) => setProjekte(r.data))
    empfaengerApi.list().then((r) => setEmpfaengerListe(r.data))
    if (hhbAktiv) geschaefteApi.list().then((r) => setGeschaefte(r.data))
  }, [])

  // Laufende Nummer gegen ueberholende Antworten: aendert sich der Filter,
  // waehrend die vorige Abfrage noch laeuft, darf deren spaeter eintreffendes
  // Ergebnis die Liste nicht mehr ueberschreiben.
  const ladeNr = useRef(0)
  const saldoNr = useRef(0)

  // Die Summen im Kopf haengen am Kontostand, nicht an der Liste: aendert eine
  // einzelne Buchung Status, Betrag, Datum oder Konto, stimmen sie nicht mehr.
  // Darum stehen sie hier getrennt und werden nach jeder Aenderung neu geholt.
  const ladeSalden = useCallback(() => {
    const nr = ++saldoNr.current
    const aktuell = () => nr === saldoNr.current
    const heute = new Date().toISOString().slice(0, 10)
    const monatBis = (offset) => {
      const now = new Date()
      const bis = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
      const pad = (n) => String(n).padStart(2, '0')
      return `${bis.getFullYear()}-${pad(bis.getMonth() + 1)}-${bis.getDate()}`
    }
    const kombiniertMatch = filter.status?.match(/^gebucht_geplant_m(\d)$/)
    const resolvedFilter = resolveFilter(filter)

    if (filter.konto_id) {
      kontenApi.saldo(filter.konto_id).then((r) => {
        if (!aktuell()) return
        const stand = r.data.saldo
        setKontostand(stand)
        if (kombiniertMatch) {
          buchungenApi.list({ konto_id: filter.konto_id, status: 'geplant', datum_von: heute, datum_bis: monatBis(Number(kombiniertMatch[1])), pro_seite: 1 })
            .then((rg) => { if (aktuell()) setPrognose(Math.round((stand + rg.data.summe) * 100) / 100) })
        } else {
          setPrognose(null)
        }
      })
      // Geplante ab heute: ueberfaellige, nie gebuchte Planposten bleiben aussen vor
      if (resolvedFilter.datum_bis) {
        // Ohne geplant_ab zaehlen nur gebuchte Buchungen - genau das steht auch
        // auf dem Kontoauszug. Kategorie-, Such-, Projekt- und Statusfilter
        // gehen bewusst nicht ein: abgeglichen wird das ganze Konto.
        const stichtag = resolvedFilter.datum_bis
        kontenApi.saldo(filter.konto_id, stichtag)
          .then((r) => { if (aktuell()) setStandGebucht({ saldo: r.data.saldo, stichtag }) })
        kontenApi.saldo(filter.konto_id, resolvedFilter.datum_bis, heute)
          .then((r) => { if (aktuell()) setStandFilterEnde(r.data.saldo) })
      } else {
        setStandGebucht(null)
        setStandFilterEnde(null)
      }
      const jahresende = `${new Date().getFullYear()}-12-31`
      kontenApi.saldo(filter.konto_id, jahresende, heute)
        .then((r) => { if (aktuell()) setStandJahresende(r.data.saldo) })
    } else {
      setKontostand(null)
      setStandGebucht(null)
      setStandFilterEnde(null)
      setStandJahresende(null)
      setPrognose(null)
    }
  }, [filter])

  const load = useCallback(() => {
    const nr = ++ladeNr.current
    const aktuell = () => nr === ladeNr.current
    setLoading(true)
    setAuswahl(new Set())
    const params = { seite, pro_seite: proSeite, ...Object.fromEntries(Object.entries(resolveFilter(filter)).filter(([, v]) => v !== '')) }
    buchungenApi.list(params)
      .then((r) => {
        if (!aktuell()) return
        setItems(r.data.items); setGesamt(r.data.gesamt)
      })
      .finally(() => { if (aktuell()) setLoading(false) })
    ladeSalden()
  }, [seite, filter, ladeSalden])

  // Nach einer einzelnen Aenderung bleibt die Liste stehen (die Buchung soll
  // nicht wegspringen), die Summen im Kopf werden aber neu berechnet.
  const patchItems = (patches) => {
    setItems(prev => prev.map(b => {
      const p = patches.find(u => u.id === b.id)
      return p ? { ...b, ...p } : b
    }))
    ladeSalden()
  }

  const beendeMehrfachModus = () => { setMehrfachModus(false); setAuswahl(new Set()); setAlleGefiltert(false) }

  // Buchen geht ohne Rueckfrage: ein geplanter Posten, der eintrifft, ist der
  // Alltagsfall. Zurueck auf geplant fragt nach - das nimmt den Betrag wieder
  // aus dem Kontostand, und ein Fehlgriff faellt erst beim Abgleich auf.
  const handleStatusUmschalten = async (b) => {
    const zurueck = b.status === 'gebucht'
    if (zurueck && !await confirm('Buchung zurück auf geplant setzen?', { knopf: 'Zurücksetzen', gefahr: false })) return
    const r = await buchungenApi.update(b.id, { status: zurueck ? 'geplant' : 'gebucht' })
    patchItems([r.data])
  }

  useEffect(() => { load() }, [load])

  const handleSave = (updatedBuchung) => {
    setShowForm(false)
    setEditItem(null)
    if (updatedBuchung?.id) patchItems([updatedBuchung])
    else load()
  }
  const handleEdit = (b) => { setEditItem(b); setShowForm(true) }
  const handleDelete = async (id) => {
    const frage = loeschFrage((await buchungenApi.loeschVorschau([id])).data)
    if (!await confirm(frage.text, { knopf: frage.knopf })) return
    await buchungenApi.delete(id)
    load()
  }
  const handleDeleteBulk = async () => {
    const ids = [...auswahl]
    const frage = loeschFrage((await buchungenApi.loeschVorschau(ids)).data)
    if (!await confirm(frage.text, { knopf: frage.knopf })) return
    await buchungenApi.deleteBulk(ids)
    beendeMehrfachModus()
    load()
  }

  const handleAendernBulk = async (felder) => {
    const anzahl = alleGefiltert ? gesamt : auswahl.size
    const was = Object.keys(felder).length === 1 ? 'Feld' : 'Felder'
    if (!await confirm(`${anzahl} Buchung${anzahl !== 1 ? 'en' : ''}: ${Object.keys(felder).length} ${was} ändern?`, { knopf: 'Ändern', gefahr: false })) return
    const body = alleGefiltert
      ? { alle_gefilterten: true, filter: Object.fromEntries(Object.entries(resolveFilter(filter)).filter(([, v]) => v !== '')) }
      : { ids: [...auswahl] }
    const r = await buchungenApi.updateBulk({ ...body, ...felder })
    setAendernOffen(false)
    beendeMehrfachModus()
    load()
    return r.data.geaendert
  }

  const toggleAuswahl = (id) => setAuswahl(prev => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })
  // Gemeinsame Handler fuer Tabellenzeile und Karte
  const kontoNameVon = (id) => konten.find(k => k.id === id)?.name ?? '–'
  const zeilenProps = {
    hhbAktiv,
    kontoNameVon,
    onStatusUmschalten: handleStatusUmschalten,
    onTransfer: setTransferItem,
    onHhb: setHhItem,
    onEdit: handleEdit,
    onDelete: handleDelete,
  }

  const alleAusgewaehlt = items.length > 0 && items.every(b => auswahl.has(b.id))
  const toggleAlle = () => setAuswahl(alleAusgewaehlt ? new Set() : new Set(items.map(b => b.id)))

  const setF = (k, v) => { setFilter((f) => ({ ...f, [k]: v })); setSeite(1) }

  // Hat die gewaehlte Kategorie Kinder? Nur dann ist "nur diese Kategorie"
  // ueberhaupt eine Einschraenkung. Die Liste enthaelt nur aktive Kategorien;
  // hat ein Knoten ausschliesslich deaktivierte Kinder, bleibt der Haken
  // verborgen und es gilt die Vorgabe - die Buchungen zaehlen also mit.
  const hatUnterkategorien = useMemo(
    () => filter.kategorie_id !== ''
      && kategorien.some((k) => String(k.uebergeordnet_id) === String(filter.kategorie_id)),
    [filter.kategorie_id, kategorien],
  )
  const pages = Math.ceil(gesamt / proSeite)

  const monate = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
  const aktiverMonat = (() => {
    if (!filter.datum_von || !filter.datum_bis) return null
    const von = new Date(filter.datum_von)
    const bis = new Date(filter.datum_bis)
    const letzterTag = new Date(von.getFullYear(), von.getMonth() + 1, 0).getDate()
    if (von.getDate() === 1 && bis.getDate() === letzterTag && von.getMonth() === bis.getMonth() && von.getFullYear() === bis.getFullYear())
      return `${von.getFullYear()}-${von.getMonth()}`
    return null
  })()
  const aktivesJahr = filter.datum_von ? new Date(filter.datum_von).getFullYear() : new Date().getFullYear()

  const waehleMonat = (monatIdx, jahr) => {
    const von = `${jahr}-${String(monatIdx + 1).padStart(2, '0')}-01`
    const letzterTag = new Date(jahr, monatIdx + 1, 0).getDate()
    const bis = `${jahr}-${String(monatIdx + 1).padStart(2, '0')}-${letzterTag}`
    setFilter((f) => ({ ...f, datum_von: von, datum_bis: bis }))
    setSeite(1)
  }

  return (
    <div className="p-4 md:p-6 space-y-4">
      {/* Auf dem Handy stehen die Schaltflaechen unter dem Titel: nebeneinander
          passten sie nicht auf die Breite, "+ Neu" lag ausserhalb des Bildes. */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="text-xl font-bold">
            Buchungen <span className="text-gray-400 text-base font-normal">({gesamt})</span>
          </h2>
          <div className="mt-1 space-y-0.5">
            {kontostand !== null && (
              <div className="text-sm">
                <span className="text-gray-500">Kontostand (inkl. Startsaldo): </span>
                <span className="font-semibold text-blue-700">{fmt(kontostand)}</span>
              </div>
            )}
            {standGebucht !== null && (
              <div className="text-sm">
                <span className="text-gray-500">Kontostand (gebucht) am {fmtDatum(standGebucht.stichtag)}: </span>
                <span className="font-semibold text-blue-700">{fmt(standGebucht.saldo)}</span>
              </div>
            )}
            {standFilterEnde !== null && (
              <div className="text-sm">
                <span className="text-gray-500">inkl. geplanter Buchungen bis Filter-Enddatum: </span>
                <span className="font-semibold text-blue-700">{fmt(standFilterEnde)}</span>
              </div>
            )}
            {standJahresende !== null && (
              <div className="text-sm">
                <span className="text-gray-500">inkl. geplanter Buchungen bis Jahresende: </span>
                <span className="font-semibold text-blue-700">{fmt(standJahresende)}</span>
              </div>
            )}
            {prognose !== null && (
              <div className="text-sm">
                <span className="text-gray-500">Prognose (Kontostand + geplante Buchungen des Monats): </span>
                <span className="font-semibold text-violet-700">{fmt(prognose)}</span>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center shrink-0">
          {mehrfachModus ? (
            <>
              {(auswahl.size > 0 || alleGefiltert) && (
                <>
                  <button className="btn-secondary" onClick={() => setAendernOffen(true)}>
                    {alleGefiltert ? `alle ${gesamt}` : auswahl.size} ändern
                  </button>
                  {hhbAktiv && !alleGefiltert && (
                    <button className="btn-secondary" onClick={() => setHhbAnlegenOffen(true)}>
                      Haushaltsbuch-Einträge anlegen
                    </button>
                  )}
                  <button className="btn-danger" onClick={handleDeleteBulk} disabled={alleGefiltert}>
                    {alleGefiltert ? 'löschen' : `${auswahl.size} löschen`}
                  </button>
                </>
              )}
              <button className="btn-secondary" onClick={beendeMehrfachModus}>Abbrechen</button>
            </>
          ) : (
            <>
              <ExportMenu url={(typ) => buchungenApi.exportUrl(typ, resolveFilter(filter))} />
              <button className="btn-secondary" onClick={() => setMehrfachModus(true)}>Mehrfach bearbeiten</button>
              <button className="btn-primary" onClick={() => { setEditItem(filter.konto_id ? { konto_id: Number(filter.konto_id) } : null); setShowForm(true) }}>+ Neu</button>
            </>
          )}
        </div>
      </div>

      {/* Monats-Schnellauswahl */}
      <div className="card py-2 px-3 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1">
          <button className="text-gray-400 hover:text-gray-700 px-1 font-bold" onClick={() => waehleMonat(aktiverMonat ? new Date(filter.datum_von).getMonth() : new Date().getMonth(), aktivesJahr - 1)}>‹</button>
          <span className="text-sm font-semibold text-gray-600 w-10 text-center">{aktivesJahr}</span>
          <button className="text-gray-400 hover:text-gray-700 px-1 font-bold" onClick={() => waehleMonat(aktiverMonat ? new Date(filter.datum_von).getMonth() : new Date().getMonth(), aktivesJahr + 1)}>›</button>
        </div>
        <div className="flex gap-1 flex-wrap">
          {monate.map((m, i) => {
            const key = `${aktivesJahr}-${i}`
            return (
              <button
                key={key}
                onClick={() => waehleMonat(i, aktivesJahr)}
                className={`px-2 py-0.5 rounded text-sm font-medium transition-colors ${aktiverMonat === key ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >{m}</button>
            )
          })}
        </div>
      </div>

      {/* Filter */}
      <div className="card grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <label className="label">Suche</label>
          <input className="input" placeholder="Empfänger, Notiz…" value={filter.suche} onChange={(e) => setF('suche', e.target.value)} />
        </div>
        <div>
          <label className="label">Konto</label>
          {/* Filter zeigt bewusst auch inaktive Konten – die Historie muss durchsuchbar bleiben. */}
          <Auswahl titel="Konto" className="input" value={filter.konto_id} onChange={(e) => setF('konto_id', e.target.value)}>
            <option value="">Alle</option>
            {kontoOptionen(konten)}
          </Auswahl>
        </div>
        <div>
          <label className="label">Kategorie</label>
          <KategorieSelect
            kategorien={kategorien}
            value={filter.kategorie_id}
            onChange={(id) => {
              setFilter((f) => ({ ...f, kategorie_id: id ?? '', nur_diese_kategorie: '' }))
              setSeite(1)
            }}
            placeholder="Alle"
          />
          {/* Nur zeigen, wenn es etwas einzuschraenken gibt. Ohne Haken zaehlen
              die Unterkategorien mit - an einem Knoten mit Kindern haengen
              meist keine Buchungen direkt, der Filter liefe sonst ins Leere. */}
          {hatUnterkategorien && (
            <label className="flex items-center gap-2 mt-1 text-sm text-gray-600">
              <input
                type="checkbox"
                role="switch"
                className="schieber schieber-sm"
                checked={filter.nur_diese_kategorie === '1'}
                onChange={(e) => setF('nur_diese_kategorie', e.target.checked ? '1' : '')}
              />
              nur diese Kategorie
            </label>
          )}
        </div>
        <div>
          <label className="label">Status</label>
          <Auswahl titel="Status" className="input" value={filter.status} onChange={(e) => setF('status', e.target.value)}>
            <option value="">Alle</option>
            <option value="gebucht">Gebucht</option>
            <option value="geplant">Geplant</option>
            {/* Abkuerzung wie gebucht_geplant_mN: resolveFilter macht daraus
                "geplant bis gestern". Die Erinnerung verlinkt hierauf. */}
            <option value="ueberfaellig">Überfällig</option>
            {hhbAktiv && <option value="einkauf_ohne_hhb">Einkauf ohne Haushaltsbuch-Eintrag</option>}
            <option value="gebucht_geplant_m0">Gebucht + Geplant (dieser Monat)</option>
            <option value="gebucht_geplant_m1">Gebucht + Geplant (nächster Monat)</option>
            <option value="gebucht_geplant_m2">Gebucht + Geplant (+2 Monate)</option>
            <option value="gebucht_geplant_m3">Gebucht + Geplant (+3 Monate)</option>
          </Auswahl>
        </div>
        <div>
          <label className="label">Von</label>
          <input className="input" type="date" value={filter.datum_von} onChange={(e) => setF('datum_von', e.target.value)} />
        </div>
        <div>
          <label className="label">Bis</label>
          <input className="input" type="date" value={filter.datum_bis} onChange={(e) => setF('datum_bis', e.target.value)} />
        </div>
        <div className="col-span-2 md:col-span-1 flex items-end">
          <button className="btn-secondary w-full justify-center" onClick={() => { setFilter(filterDefault); setSeite(1) }}>
            Filter zurücksetzen
          </button>
        </div>
      </div>

      {/* Auswahl-Hinweis im Mehrfach-Modus */}
      {mehrfachModus && (
        <div className="card py-2 px-3 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
          {alleGefiltert ? (
            <>
              <span>Alle <b>{gesamt}</b> gefilterten Buchungen sind ausgewählt.</span>
              <button className="text-blue-700 hover:underline" onClick={() => setAlleGefiltert(false)}>Auswahl aufheben</button>
            </>
          ) : (
            <>
              <span><b>{auswahl.size}</b> auf dieser Seite ausgewählt.</span>
              {gesamt > items.length && (
                <button className="text-blue-700 hover:underline" onClick={() => setAlleGefiltert(true)}>
                  Alle {gesamt} gefilterten auswählen
                </button>
              )}
              {auswahl.size > 0 && (
                <button className="text-blue-700 hover:underline" onClick={() => setAuswahl(new Set())}>Auswahl aufheben</button>
              )}
            </>
          )}
        </div>
      )}

      {/* Tabelle (ab md) */}
      <div className="card p-0 overflow-x-auto hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b bg-gray-50 text-xs uppercase tracking-wide">
              {mehrfachModus && (
                <th className="px-3 py-2">
                  <input type="checkbox" checked={alleAusgewaehlt} onChange={toggleAlle} className="haken" />
                </th>
              )}
              <th className="px-3 py-2 font-medium">Datum ↓</th>
              <th className="px-3 py-2 font-medium">Empfänger ↑</th>
              <th className="px-3 py-2 font-medium">Kategorie</th>
              <th className="px-3 py-2 font-medium">Konto</th>
              <th className="px-3 py-2 font-medium text-right">Betrag</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 text-right"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={mehrfachModus ? 8 : 7} className="px-3 py-6 text-center text-gray-400">Lädt…</td></tr>
            )}
            {!loading && items.length === 0 && (
              <tr><td colSpan={mehrfachModus ? 8 : 7} className="px-3 py-6 text-center text-gray-400">Keine Buchungen gefunden</td></tr>
            )}
            {!loading && items.map((b) => {
              const kat = kategorien.find((k) => k.id === b.kategorie_id)
              const konto = konten.find((k) => k.id === b.konto_id)
              return (
                <tr key={b.id} className={`border-b hover:bg-blue-50 ${auswahl.has(b.id) ? 'bg-blue-100' : 'odd:bg-white even:bg-gray-50'}`}>
                  {mehrfachModus && (
                    <td className="px-3 py-2">
                      <input type="checkbox" checked={auswahl.has(b.id)} onChange={() => toggleAuswahl(b.id)} className="haken" />
                    </td>
                  )}
                  <td className="px-3 py-2 text-gray-500 tabular-nums whitespace-nowrap">{fmtDatum(b.datum)}</td>
                  <td className="px-3 py-2 max-w-[260px]">
                    <div className="truncate">
                      {b.empfaenger ?? <span className="text-gray-400">–</span>}
                      {b.notiz && <span className="ml-1 text-gray-400 text-xs">· {b.notiz}</span>}
                    </div>
                    <AmazonArtikel b={b} />
                  </td>
                  <td className="px-3 py-2 text-gray-500">{kat?.name ?? '–'}</td>
                  <td className="px-3 py-2 text-gray-500">{konto?.name ?? '–'}</td>
                  <td className={`px-3 py-2 text-right font-mono font-medium ${b.betrag < 0 ? 'text-red-600' : 'text-green-700'}`}>
                    {fmt(b.betrag)}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadges b={b} {...zeilenProps} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-right">
                    <ZeilenAktionen b={b} {...zeilenProps} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Karten (unter md) */}
      <div className="card p-0 md:hidden">
        {mehrfachModus && (
          <label className="flex items-center gap-2 border-b bg-gray-50 px-3 py-2 text-xs uppercase tracking-wide text-gray-500">
            <input type="checkbox" checked={alleAusgewaehlt} onChange={toggleAlle} className="haken" />
            Alle auf dieser Seite
          </label>
        )}
        {loading && <div className="px-3 py-6 text-center text-gray-400">Lädt…</div>}
        {!loading && items.length === 0 && (
          <div className="px-3 py-6 text-center text-gray-400">Keine Buchungen gefunden</div>
        )}
        {!loading && items.map((b) => (
          <BuchungKarte
            key={b.id}
            b={b}
            katName={kategorien.find((k) => k.id === b.kategorie_id)?.name}
            kontoName={konten.find((k) => k.id === b.konto_id)?.name}
            ausgewaehlt={auswahl.has(b.id)}
            mehrfachModus={mehrfachModus}
            onToggle={toggleAuswahl}
            {...zeilenProps}
          />
        ))}
      </div>

      {/* Paginierung */}
      {pages > 1 && (
        <div className="flex gap-2 items-center justify-center">
          <button className="btn-secondary btn-sm" disabled={seite === 1} onClick={() => setSeite(1)} title="Erste Seite">«</button>
          <button className="btn-secondary btn-sm" disabled={seite === 1} onClick={() => setSeite((p) => p - 1)}>‹</button>
          <span className="text-sm text-gray-600">{seite} / {pages}</span>
          <button className="btn-secondary btn-sm" disabled={seite === pages} onClick={() => setSeite((p) => p + 1)}>›</button>
          <button className="btn-secondary btn-sm" disabled={seite === pages} onClick={() => setSeite(pages)} title="Letzte Seite">»</button>
        </div>
      )}

      {/* Dialoge */}
      {aendernOffen && (
        <MehrfachAendernDialog
          anzahl={alleGefiltert ? gesamt : auswahl.size}
          kategorien={kategorien}
          empfaenger={empfaengerListe}
          onClose={() => setAendernOffen(false)}
          onSave={handleAendernBulk}
        />
      )}
      {hhbAnlegenOffen && (
        <HhbAnlegenDialog
          buchungen={items.filter(b => auswahl.has(b.id))}
          geschaefte={geschaefte}
          onClose={() => setHhbAnlegenOffen(false)}
          onDone={(fertig) => { load(); if (fertig) { setHhbAnlegenOffen(false); beendeMehrfachModus() } }}
        />
      )}
      {transferItem && (
        <TransferDialog
          buchung={transferItem}
          konten={konten}
          kategorien={kategorien}
          onClose={() => setTransferItem(null)}
          onDone={patchItems}
          onZurBuchung={(p) => {
            setFilter({ ...filterDefault, konto_id: String(p.konto_id ?? ''), datum_von: p.datum, datum_bis: p.datum })
            setSeite(1)
          }}
        />
      )}
      {hhItem && (
        <HHDialog
          buchung={hhItem}
          konten={konten}
          geschaefte={geschaefte}
          onClose={() => setHhItem(null)}
          onDone={load}
        />
      )}
      {dialog}
      {showForm && (
        <BuchungForm
          initial={editItem}
          konten={konten}
          kategorien={kategorien}
          projekte={projekte}
          onSave={handleSave}
          onClose={() => { setShowForm(false); setEditItem(null) }}
        />
      )}
    </div>
  )
}
