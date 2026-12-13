import { Fragment, useRef, useState } from 'react'
import { eintrag, gruppenLabel, tauschen, verschieben } from '../menue'
import { EyeIcon, EyeOffIcon } from './icons'

// Bearbeitungsmodus des Seitenmenues (aufgerufen ueber den Stift unten im
// Menue). Verschoben wird per Ziehen oder mit den Pfeilen - die Pfeile sind
// fuer Handy und Tastatur, dort klappt natives Drag-and-Drop nicht. Ein
// Eintrag bleibt immer in seiner Gruppe; jede Aenderung wird sofort
// gespeichert, "Fertig" schliesst nur den Modus.

function Griff() {
  return (
    <span className="text-gray-500 cursor-grab flex p-0.5" aria-hidden="true">
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" />
        <circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" />
        <circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
      </svg>
    </span>
  )
}

function Schloss() {
  return (
    <span className="text-gray-500 flex p-0.5" aria-hidden="true">
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
        <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
    </span>
  )
}

function Knopf({ label, onClick, unsichtbar, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      tabIndex={unsichtbar ? -1 : undefined}
      className={`w-6 h-6 shrink-0 flex items-center justify-center rounded text-gray-400 hover:text-white hover:bg-gray-700 ${unsichtbar ? 'invisible' : ''}`}
    >
      {children}
    </button>
  )
}

const Hoch = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M6 15l6-6 6 6" /></svg>
)
const Runter = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
)

export default function MenueBearbeiten({ menue, admin, onAendern, onZuruecksetzen, onFertig }) {
  // Was gerade gezogen wird: { liste, id }. liste = Gruppen-Id, 'admin' oder
  // '*' fuer die Gruppen selbst. Abgelegt wird nur in derselben Liste.
  const zug = useRef(null)
  const [ziel, setZiel] = useState(null)

  const liste = (key) => key === '*' ? menue.gruppen : key === 'admin' ? menue.admin : menue.eintraege[key]

  const setzeListe = (key, neu) => {
    if (key === '*') onAendern({ ...menue, gruppen: neu })
    else if (key === 'admin') onAendern({ ...menue, admin: neu })
    else onAendern({ ...menue, eintraege: { ...menue.eintraege, [key]: neu } })
  }

  const ziehbar = (key, id) => ({
    draggable: true,
    onDragStart: (e) => {
      zug.current = { liste: key, id }
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', id)
      e.stopPropagation()
    },
    onDragOver: (e) => {
      const z = zug.current
      if (!z || z.liste !== key) return
      e.preventDefault()
      e.stopPropagation()
      if (ziel !== id) setZiel(id)
    },
    onDrop: (e) => {
      const z = zug.current
      if (!z || z.liste !== key) return
      e.preventDefault()
      e.stopPropagation()
      setzeListe(key, verschieben(liste(key), z.id, id))
    },
    onDragEnd: () => { zug.current = null; setZiel(null) },
  })

  const pfeile = (key, i, n, name) => (
    <>
      <Knopf label={`${name} nach oben`} unsichtbar={i === 0} onClick={() => setzeListe(key, tauschen(liste(key), i, -1))}><Hoch /></Knopf>
      <Knopf label={`${name} nach unten`} unsichtbar={i === n - 1} onClick={() => setzeListe(key, tauschen(liste(key), i, 1))}><Runter /></Knopf>
    </>
  )

  const umschalten = (to) => onAendern({
    ...menue,
    versteckt: menue.versteckt.includes(to) ? menue.versteckt.filter(x => x !== to) : [...menue.versteckt, to],
  })

  const zeile = (key, to, i, n, ausblendbar) => {
    const { label } = eintrag(to)
    const versteckt = menue.versteckt.includes(to)
    return (
      <div
        key={to}
        {...ziehbar(key, to)}
        className={`menue-zeile flex items-center gap-0.5 py-0.5 pr-0.5 rounded text-sm ${ziel === to ? 'ziel' : ''}`}
      >
        <Griff />
        <span className={`flex-1 min-w-0 truncate pl-0.5 ${versteckt ? 'text-gray-400 line-through' : 'text-gray-200'}`}>{label}</span>
        {pfeile(key, i, n, label)}
        {ausblendbar ? (
          <Knopf label={versteckt ? `${label} einblenden` : `${label} ausblenden`} onClick={() => umschalten(to)}>
            {versteckt ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
          </Knopf>
        ) : <span className="w-6 shrink-0" />}
      </div>
    )
  }

  const kopfKlasse = 'menue-kopf flex items-center gap-0.5 mt-2.5 mb-0.5 py-0.5 pr-0.5 rounded text-xs text-gray-400 uppercase tracking-wider'

  return (
    <>
      <nav className="flex-1 py-2 px-2 overflow-y-auto">
        <p className="mx-0.5 mb-1.5 text-xs leading-snug text-gray-400">
          Ziehen oder mit den Pfeilen verschieben, das Auge blendet aus.
        </p>
        <div className="flex items-center gap-0.5 py-0.5 text-sm text-gray-400">
          <Schloss /><span className="pl-0.5">Dashboard</span>
        </div>

        {menue.gruppen.map((gid, gi) => (
          <Fragment key={gid}>
            <div {...ziehbar('*', gid)} className={`${kopfKlasse} ${ziel === gid ? 'ziel' : ''}`}>
              <Griff />
              <span className="flex-1 min-w-0 truncate pl-0.5">{gruppenLabel(gid)}</span>
              {pfeile('*', gi, menue.gruppen.length, `Gruppe ${gruppenLabel(gid)}`)}
              <span className="w-6 shrink-0" />
            </div>
            {menue.eintraege[gid].map((to, i, alle) => zeile(gid, to, i, alle.length, true))}
          </Fragment>
        ))}

        {admin && (
          <>
            <div className={kopfKlasse}>
              <Schloss /><span className="pl-0.5">Admin</span>
            </div>
            {menue.admin.map((to, i, alle) => zeile('admin', to, i, alle.length, false))}
          </>
        )}
      </nav>
      <div className="p-3 border-t border-gray-700 shrink-0 flex gap-2">
        <button
          type="button"
          onClick={onZuruecksetzen}
          className="flex-1 px-2 py-1.5 rounded border border-gray-600 text-xs text-gray-200 hover:bg-gray-700"
        >
          Zurücksetzen
        </button>
        <button
          type="button"
          onClick={onFertig}
          className="flex-1 px-2 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
        >
          Fertig
        </button>
      </div>
    </>
  )
}
