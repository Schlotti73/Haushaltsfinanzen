import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { authApi } from './api'
import { abgleichen } from './menue'

const AuthContext = createContext(null)

// Frueher lagen die ausgeblendeten Module nur im Browser. Hat der Benutzer
// noch keine Anordnung in der Datenbank, wird der alte Wert einmalig
// uebernommen; danach ist der localStorage-Eintrag weg.
async function altesMenueUebernehmen(user) {
  const alt = localStorage.getItem('versteckte_module')
  if (!alt) return user
  localStorage.removeItem('versteckte_module')
  if (user.menue) return user
  let versteckt = []
  try { versteckt = JSON.parse(alt) } catch { /* unlesbar: dann eben nichts */ }
  if (!Array.isArray(versteckt) || !versteckt.length) return user
  try {
    const r = await authApi.menueSpeichern({ ...abgleichen(null), versteckt: abgleichen({ versteckt }).versteckt })
    return r.data
  } catch {
    return user
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined = noch nicht geprüft

  useEffect(() => {
    authApi.me()
      .then((r) => altesMenueUebernehmen(r.data))
      .then(setUser)
      .catch(() => setUser(null))
  }, [])

  const login = async (name, passwort, code) => {
    const r = await authApi.login(name, passwort, code)
    const u = await altesMenueUebernehmen(r.data)
    setUser(u)
    return u
  }

  const logout = async () => {
    await authApi.logout()
    setUser(null)
    sessionStorage.removeItem('buchungen_filter')
  }

  // Die Anordnung gilt sofort; gespeichert wird im Hintergrund. Schlaegt das
  // fehl, bleibt die Anzeige trotzdem - beim naechsten Laden gilt dann
  // wieder der gespeicherte Stand. Die Aufrufe laufen nacheinander, damit
  // bei schnellem Klicken nicht ein aelterer Stand zuletzt ankommt.
  const speicherKette = useRef(Promise.resolve())
  const menueSpeichern = (anordnung) => {
    setUser(u => (u ? { ...u, menue: anordnung } : u))
    speicherKette.current = speicherKette.current
      .then(() => authApi.menueSpeichern(anordnung))
      .catch(() => {})
  }

  const menue = useMemo(() => abgleichen(user?.menue), [user?.menue])

  return (
    <AuthContext.Provider value={{ user, login, logout, menue, menueSpeichern }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
