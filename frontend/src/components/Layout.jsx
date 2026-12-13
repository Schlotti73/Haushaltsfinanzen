import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { Fragment, useEffect, useState } from 'react'
import { HilfeProvider } from '../HilfeContext'
import HilfePanel from './HilfePanel'
import HilfeKnopf from './HilfeKnopf'
import ThemeSchalter from './ThemeSchalter'
import MenueBearbeiten from './MenueBearbeiten'
import { PencilIcon } from './icons'
import { systemApi, updateApi } from '../api'
import { tabellenBeobachten } from './tabelleMobil'
import { ALLE_EINTRAEGE, DASHBOARD, HILFE, eintrag, gruppenLabel } from '../menue'

function GruppenKopf({ children }) {
  return <div className="pt-3 pb-1 px-1 text-xs text-gray-400 uppercase tracking-wider">{children}</div>
}

function NavItem({ to, label, end, onClick }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      className={({ isActive }) =>
        `block px-3 py-2 rounded text-sm transition-colors ${
          isActive
            ? 'bg-blue-600 text-white'
            : 'text-gray-300 hover:bg-gray-700 hover:text-white'
        }`
      }
    >
      {label}
    </NavLink>
  )
}

export default function Layout() {
  const { user, logout, menue, menueSpeichern } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [bearbeiten, setBearbeiten] = useState(false)
  const [version, setVersion] = useState('')
  const [neueVersion, setNeueVersion] = useState('')

  // Die Version kommt aus der VERSION-Datei des Pakets, nicht aus dem
  // Frontend-Build: nur so stimmt die Anzeige nach einem Update sofort.
  // Der Update-Hinweis daneben ist bewusst eine zweite, stillschweigend
  // scheiternde Abfrage - ohne hinterlegtes Token oder ohne Netz soll die
  // Versionsanzeige trotzdem stehen.
  useEffect(() => {
    let abgebrochen = false
    systemApi.version()
      .then(r => { if (!abgebrochen) setVersion(r.data?.version || '') })
      .catch(() => {})
    updateApi.status()
      .then(r => { if (!abgebrochen && r.data?.neuer) setNeueVersion(r.data.neuere_version) })
      .catch(() => {})
    return () => { abgebrochen = true }
  }, [])

  useEffect(() => {
    const item = ALLE_EINTRAEGE.find(n =>
      n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)
    )
    document.title = item ? `${item.label} · Haushaltsfinanzen` : 'Haushaltsfinanzen'
  }, [location.pathname])

  useEffect(() => {
    setMenuOpen(false)
    setBearbeiten(false)
  }, [location.pathname])

  const menueSchliessen = () => {
    setMenuOpen(false)
    setBearbeiten(false)
  }

  const istAdmin = user?.rolle === 'admin'

  // Handy-Karten: Spaltenüberschriften an die Zellen (siehe tabelleMobil.js).
  useEffect(() => tabellenBeobachten(), [])

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const sidebarContent = (closeOnClick) => {
    const schliessen = closeOnClick ? () => setMenuOpen(false) : undefined
    return (
    <>
      <div className="px-4 py-3 border-b border-gray-700 flex items-center justify-between">
        <h1 className="font-bold text-white text-sm leading-tight">Haushalts-<br/>finanzen</h1>
        {closeOnClick && (
          <button
            onClick={menueSchliessen}
            className="text-gray-400 hover:text-white p-1 -mr-1"
            aria-label="Menü schließen"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
      {bearbeiten ? (
        <MenueBearbeiten
          menue={menue}
          admin={istAdmin}
          onAendern={menueSpeichern}
          onZuruecksetzen={() => menueSpeichern(null)}
          onFertig={() => setBearbeiten(false)}
        />
      ) : (
      <>
      <nav className="flex-1 py-2 space-y-0.5 px-2 overflow-y-auto">
        <NavItem {...DASHBOARD} onClick={schliessen} />
        {/* Eine Gruppe ohne sichtbaren Eintrag faellt samt Ueberschrift weg */}
        {menue.gruppen.map(gid => {
          const sichtbar = menue.eintraege[gid].filter(to => !menue.versteckt.includes(to))
          if (!sichtbar.length) return null
          return (
            <Fragment key={gid}>
              <GruppenKopf>{gruppenLabel(gid)}</GruppenKopf>
              {sichtbar.map(to => <NavItem key={to} {...eintrag(to)} onClick={schliessen} />)}
            </Fragment>
          )
        })}
        {istAdmin && (
          <>
            <GruppenKopf>Admin</GruppenKopf>
            {menue.admin.map(to => <NavItem key={to} {...eintrag(to)} onClick={schliessen} />)}
          </>
        )}
      </nav>
      <div className="p-3 border-t border-gray-700 shrink-0">
        <NavLink
          to={HILFE.to}
          onClick={schliessen}
          className={({ isActive }) =>
            `flex items-center gap-1.5 text-xs mb-2 transition-colors ${isActive ? 'text-white' : 'text-gray-300 hover:text-white'}`
          }
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" />
          </svg>
          {HILFE.label}
        </NavLink>
        <div className="mb-1">
          <div className="text-xs text-gray-400 truncate">{user?.name} ({user?.rolle})</div>
          {version && (
            <div className="text-[11px] text-gray-500 truncate">Version {version}</div>
          )}
          {neueVersion && (
            user?.rolle === 'admin' ? (
              <NavLink
                to="/einstellungen/allgemein"
                onClick={closeOnClick ? () => setMenuOpen(false) : undefined}
                className="block text-[11px] text-blue-400 hover:text-blue-300 truncate"
              >
                {neueVersion} verfügbar
              </NavLink>
            ) : (
              /* Herunterladen darf nur ein Administrator - fuer alle anderen
                 waere ein Link auf die Einstellungen eine Sackgasse. */
              <div className="text-[11px] text-blue-400 truncate">{neueVersion} verfügbar</div>
            )
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <button onClick={handleLogout} className="text-xs text-gray-400 hover:text-white transition-colors">
            Abmelden
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setBearbeiten(true)}
              title="Menü anpassen"
              aria-label="Menü anpassen"
              className="text-gray-400 hover:text-white transition-colors"
            >
              <PencilIcon className="w-4 h-4" />
            </button>
            <ThemeSchalter />
          </div>
        </div>
      </div>
      </>
      )}
    </>
    )
  }

  return (
    <HilfeProvider>
    <div className="flex flex-col md:flex-row h-screen overflow-hidden">
      {/* Mobile Topbar */}
      <header className="navflaeche md:hidden flex items-center justify-between px-3 py-2.5 text-white shrink-0 border-b border-gray-700">
        <button
          onClick={() => setMenuOpen(true)}
          className="p-1.5 -ml-1.5 text-gray-200 hover:text-white"
          aria-label="Menü öffnen"
        >
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <span className="font-bold text-sm">Haushaltsfinanzen</span>
        <HilfeKnopf variante="topbar" />
      </header>

      {/* Desktop Sidebar */}
      {/* Beim Anpassen breiter: Griff, Pfeile und Auge brauchen Platz neben dem Namen */}
      <aside className={`navflaeche hidden md:flex ${bearbeiten ? 'w-64' : 'w-44'} text-gray-200 flex-col shrink-0`}>
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={menueSchliessen}
          />
          <aside className="navflaeche relative w-64 max-w-[80vw] text-gray-200 flex flex-col h-full shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Hauptbereich */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>

      <HilfeKnopf />
      <HilfePanel />
    </div>
    </HilfeProvider>
  )
}
