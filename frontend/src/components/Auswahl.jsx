import { Children, Fragment, isValidElement, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// Auswahlfeld fuer die ganze App. Verhaelt sich wie ein <select>: dieselben
// <option>- und <optgroup>-Kinder, value, onChange mit e.target.value. So
// genuegt beim Umstellen der Tausch des Tags.
//
// Am Rechner ist es ein echtes <select> - Anfangsbuchstabe, Pfeiltasten,
// Gruppen als Zwischenueberschriften. Auf dem Handy (unter 768 px) waere das
// die Auswahl des Betriebssystems: riesige Zeilen, keine Ordnung, nicht im
// Stil der App. Dort oeffnet sich stattdessen ein Sheet von unten:
//  - Optionen mit leerem Wert am Anfang ("Alle", "– keiner –") stehen
//    abgesetzt oben, ueber allen Gruppen,
//  - <optgroup> werden zu Zwischenueberschriften,
//  - ab SUCHE_AB waehlbaren Eintraegen kommt ein Suchfeld dazu; die
//    Tastatur geht erst auf, wenn man hineintippt,
//  - ein Tipp waehlt und schliesst, Tippen daneben schliesst ohne Aenderung.

const SUCHE_AB = 12
const HANDY = '(max-width: 767px)'

function useIstHandy() {
  const [handy, setHandy] = useState(() => window.matchMedia?.(HANDY).matches ?? false)
  useEffect(() => {
    const mq = window.matchMedia?.(HANDY)
    if (!mq) return
    const aendern = () => setHandy(mq.matches)
    mq.addEventListener('change', aendern)
    return () => mq.removeEventListener('change', aendern)
  }, [])
  return handy
}

function text(kinder) {
  return Children.toArray(kinder).map(k => (
    typeof k === 'string' || typeof k === 'number' ? String(k)
      : isValidElement(k) ? text(k.props.children) : ''
  )).join('')
}

// Kinder in eine flache Liste aus Optionen und Gruppen; Fragmente und
// Arrays (aus .map) werden aufgeloest.
function sammeln(kinder, ziel = []) {
  Children.forEach(kinder, k => {
    if (!isValidElement(k)) return
    if (k.type === Fragment) sammeln(k.props.children, ziel)
    else if (k.type === 'option') {
      const value = k.props.value !== undefined ? String(k.props.value) : text(k.props.children)
      ziel.push({ typ: 'option', value, label: text(k.props.children), disabled: !!k.props.disabled })
    } else if (k.type === 'optgroup') {
      ziel.push({ typ: 'gruppe', label: k.props.label, optionen: sammeln(k.props.children).filter(o => o.typ === 'option') })
    }
  })
  return ziel
}

// Oben: fuehrende Optionen mit leerem Wert. Rest: Gruppen; lose Optionen
// dazwischen werden zu Gruppen ohne Ueberschrift.
function gliedern(eintraege) {
  const oben = []
  let i = 0
  while (i < eintraege.length && eintraege[i].typ === 'option' && eintraege[i].value === '') oben.push(eintraege[i++])
  const gruppen = []
  for (; i < eintraege.length; i++) {
    const e = eintraege[i]
    if (e.typ === 'gruppe') gruppen.push({ label: e.label, optionen: e.optionen })
    else {
      const letzte = gruppen[gruppen.length - 1]
      if (letzte && !letzte.label) letzte.optionen.push(e)
      else gruppen.push({ label: '', optionen: [e] })
    }
  }
  return { oben, gruppen }
}

function Haken() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  )
}

function Zeile({ option, gewaehlt, onWahl }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={gewaehlt}
      disabled={option.disabled}
      onClick={() => onWahl(option.value)}
      className={`w-full h-10 px-4 flex items-center justify-between gap-3 text-left text-sm border-t border-gray-100 first:border-t-0 hover:bg-gray-50 disabled:opacity-50 ${
        gewaehlt ? 'text-blue-600 font-semibold' : 'text-gray-800'
      }`}
    >
      <span className="truncate">{option.label}</span>
      {gewaehlt && <Haken />}
    </button>
  )
}

function Sheet({ titel, eintraege, wert, onWahl, onSchliessen }) {
  const [suche, setSuche] = useState('')
  const { oben, gruppen } = gliedern(eintraege)
  const anzahl = gruppen.reduce((n, g) => n + g.optionen.length, 0)
  const q = suche.trim().toLowerCase()
  const sichtbar = q
    ? gruppen.map(g => ({ ...g, optionen: g.optionen.filter(o => o.label.toLowerCase().includes(q)) })).filter(g => g.optionen.length)
    : gruppen

  // Seite dahinter nicht mitscrollen lassen
  useEffect(() => {
    const vorher = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = vorher }
  }, [])

  // Chrome auf Android verkleinert beim Oeffnen der Tastatur nur den
  // sichtbaren Bereich, nicht das Layout - ein Sheet an "bottom: 0" laege
  // dann samt Suchfeld unter der Tastatur. Darum am visualViewport ausrichten.
  const [bereich, setBereich] = useState(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const anpassen = () => setBereich({ top: vv.offsetTop, height: vv.height })
    anpassen()
    vv.addEventListener('resize', anpassen)
    vv.addEventListener('scroll', anpassen)
    return () => {
      vv.removeEventListener('resize', anpassen)
      vv.removeEventListener('scroll', anpassen)
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-x-0 top-0 h-full z-[70] flex flex-col justify-end"
      style={bereich ? { top: bereich.top, height: bereich.height } : undefined}
    >
      <div className="absolute inset-0 bg-black/50" onClick={onSchliessen} />
      <div role="listbox" aria-label={titel} className="relative mx-3 mb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white rounded-xl shadow-xl max-h-[85%] flex flex-col pb-1.5 overflow-hidden">
        <div className="w-9 h-1 rounded-full bg-gray-300 mx-auto mt-2 mb-1" aria-hidden="true" />
        <div className="px-4 pt-1 pb-2 font-semibold text-gray-900">{titel}</div>
        {anzahl >= SUCHE_AB && (
          <label className="mx-4 mb-2 flex items-center gap-2 rounded border border-gray-300 px-3 py-1.5">
            <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={suche}
              onChange={e => setSuche(e.target.value)}
              placeholder="Suchen…"
              aria-label="Suchen"
              className="flex-1 min-w-0 bg-transparent text-sm outline-none text-gray-900"
            />
          </label>
        )}
        <div className="overflow-y-auto overscroll-contain">
          {!q && oben.length > 0 && (
            <div className="border-b border-gray-200 pb-1.5 mb-0.5">
              {oben.map(o => <Zeile key={'o' + o.value + o.label} option={o} gewaehlt={wert === o.value} onWahl={onWahl} />)}
            </div>
          )}
          {sichtbar.map((g, i) => (
            <div key={i}>
              {g.label && (
                <div className="px-4 pt-3 pb-1 text-xs text-gray-500 uppercase tracking-wider">{g.label}</div>
              )}
              {g.optionen.map(o => <Zeile key={o.value} option={o} gewaehlt={wert === o.value} onWahl={onWahl} />)}
            </div>
          ))}
          {q && !sichtbar.length && <div className="px-4 py-4 text-sm text-gray-500">Kein Treffer.</div>}
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default function Auswahl({ value, onChange, children, titel, className = 'input', name, id, disabled, ...rest }) {
  const handy = useIstHandy()
  const [offen, setOffen] = useState(false)

  if (!handy) {
    return (
      <select value={value} onChange={onChange} className={className} name={name} id={id} disabled={disabled} {...rest}>
        {children}
      </select>
    )
  }

  const eintraege = sammeln(children)
  const alle = eintraege.flatMap(e => (e.typ === 'gruppe' ? e.optionen : [e]))
  const wert = value === undefined || value === null ? '' : String(value)
  const aktuell = alle.find(o => o.value === wert) ?? alle[0]

  const waehlen = (neu) => {
    setOffen(false)
    if (neu !== wert) onChange?.({ target: { value: neu, name }, currentTarget: { value: neu, name } })
  }

  return (
    <>
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-label={rest['aria-label'] ?? titel}
        title={rest.title}
        onClick={() => setOffen(true)}
        className={`${className} flex items-center justify-between gap-2 text-left`}
      >
        <span className="truncate">{aktuell?.label ?? ''}</span>
        <svg className="w-4 h-4 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {offen && (
        <Sheet
          titel={titel || rest['aria-label'] || 'Auswahl'}
          eintraege={eintraege}
          wert={wert}
          onWahl={waehlen}
          onSchliessen={() => setOffen(false)}
        />
      )}
    </>
  )
}
