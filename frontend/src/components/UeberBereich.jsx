import { useEffect, useState } from 'react'
import { updateApi } from '../api'

// Spendenziel. Bewusst die GET-Adresse des gehosteten PayPal-Knopfes und nicht
// das HTML-Formular, das PayPal dazu ausgibt: jenes laedt ein Knopfbild *und*
// einen 1x1-Zaehlpixel von paypal.com, womit diese Seite bei jedem Aufruf nach
// aussen funken wuerde - in einer Anwendung, die sonst vollstaendig auf dem
// eigenen Rechner laeuft. Die Knopf-Id traegt weder Namen noch Adresse noch
// Mailadresse und ist damit das einzige Spendenziel, das die Pruefung auf
// Personenbezug in scripts\prod\veroeffentlichen.ps1 passiert.
//
// Leer lassen blendet die Zeile aus - eine Fassung ohne Spendenziel ist damit
// eine Zeile Arbeit, kein Umbau.
const SPENDEN_URL = 'https://www.paypal.com/donate/?hosted_button_id=LEUUMF69P98JN'

export default function UeberBereich() {
  const [stand, setStand] = useState(null)

  useEffect(() => {
    // Dieselbe Quelle wie der Update-Bereich: die laufende Version steht lokal
    // im Paket, der Aufruf braucht dafuer kein Netz. Scheitert er doch, bleibt
    // die Karte stehen und nennt nur die Version nicht.
    updateApi.status().then(r => setStand(r.data)).catch(() => {})
  }, [])

  const repo = stand?.repo

  return (
    <div className="card p-5 space-y-3">
      <h3 className="font-semibold text-gray-700">Über diese Anwendung</h3>
      <dl className="text-sm text-gray-600 space-y-1">
        <div className="flex gap-2">
          <dt className="w-28 text-gray-400 shrink-0">Name</dt>
          <dd className="font-medium text-gray-700">Haushaltsfinanzen</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-28 text-gray-400 shrink-0">Version</dt>
          <dd className="font-medium text-gray-700">{stand?.aktuelle_version || '–'}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-28 text-gray-400 shrink-0">Lizenz</dt>
          <dd>
            EUPL 1.2 – Nutzung, Änderung und Weitergabe erlaubt; weitergegebene Änderungen bleiben
            unter offener Lizenz. Ohne Gewährleistung.
            {/* Kopien aus dem Frontend-Bau (vite.config.js), nicht GitHub: sie
                gehen ohne Internet und passen zur installierten Version. */}
            <span className="block mt-0.5">
              <a
                className="text-blue-600 hover:underline"
                href="/lizenz.txt"
                target="_blank"
                rel="noopener noreferrer"
              >
                Lizenztext
              </a>
              {' · '}
              <a
                className="text-blue-600 hover:underline"
                href="/fremdlizenzen.txt"
                target="_blank"
                rel="noopener noreferrer"
              >
                Fremdlizenzen
              </a>
            </span>
          </dd>
        </div>
        {repo && (
          <div className="flex gap-2">
            <dt className="w-28 text-gray-400 shrink-0">Quelltext</dt>
            <dd>
              <a
                className="text-blue-600 hover:underline"
                href={`https://github.com/${repo}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {repo}
              </a>
            </dd>
          </div>
        )}
      </dl>

      {SPENDEN_URL && (
        <div className="pt-1 border-t border-gray-100">
          <p className="text-sm text-gray-600 pt-3">
            Die App ist kostenlos und bleibt es. Wenn sie dir nützt, kannst du die Arbeit daran mit
            einer Spende unterstützen – freiwillig, und ohne Einfluss auf den Funktionsumfang.
          </p>
          <a
            className="btn btn-secondary btn-sm mt-2 inline-flex"
            href={SPENDEN_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Mit PayPal spenden
          </a>
        </div>
      )}
    </div>
  )
}
