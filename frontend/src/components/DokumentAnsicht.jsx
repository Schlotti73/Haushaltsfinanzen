import { useState } from 'react'
import Modal from './Modal'

// Eine Anzeige für alle Dokumente: Belege an Verträgen, Fahrzeugen, Gebäuden,
// Zählerfotos und Kontoauszüge. Bilder als <img>, PDFs im eingebauten Anzeiger
// des Browsers per <iframe> – dafür liefert das Backend sie "inline" aus.
//
// Auf dem Handy zeigt ein <iframe> kein PDF (Chrome unter Android lädt es
// herunter oder bleibt leer). Dort öffnet ein PDF darum gleich in einem neuen
// Tab, im PDF-Anzeiger des Geräts.

const BILD = /\.(jpe?g|png|gif|webp|bmp)$/i
const PDF = /\.pdf$/i

export const istHandy = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(max-width: 767px), (pointer: coarse)').matches

// doc: { url, dateiname, info? }. `children` ersetzt die Anzeige, wenn eine
// Seite eine Datei selbst zeichnet (CSV-Auszug im Import).
export default function DokumentAnsicht({ doc, onClose, children }) {
  const { url, dateiname, info } = doc
  return (
    <Modal
      onClose={onClose}
      title={dateiname}
      maxWidth="max-w-5xl"
      footer={
        <div className="flex justify-between items-center gap-3 flex-wrap">
          <span className="text-xs text-gray-500">{info}</span>
          <div className="flex gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">In neuem Tab</a>
            <a href={url} download={dateiname} className="btn-secondary btn-sm">Herunterladen</a>
          </div>
        </div>
      }
    >
      {children ?? (
        BILD.test(dateiname) ? (
          <img src={url} alt={dateiname} className="max-w-full max-h-[70vh] mx-auto rounded border" />
        ) : PDF.test(dateiname) ? (
          <iframe src={url} title={dateiname} className="w-full h-[70vh] border rounded" />
        ) : (
          <p className="text-sm text-gray-500 py-8 text-center">
            Diese Datei kann der Browser nicht selbst anzeigen. Über „Herunterladen“ lässt sie sich öffnen.
          </p>
        )
      )}
    </Modal>
  )
}

// Zustand und Öffnen an einer Stelle: `zeige(doc)` öffnet den Dialog oder –
// auf dem Handy bei PDFs – einen neuen Tab. `ansicht` gehört ins JSX.
export function useDokumentAnsicht() {
  const [doc, setDoc] = useState(null)
  const zeige = (d) => {
    if (PDF.test(d.dateiname) && istHandy()) {
      window.open(d.url, '_blank', 'noopener')
      return
    }
    setDoc(d)
  }
  const ansicht = doc ? <DokumentAnsicht doc={doc} onClose={() => setDoc(null)} /> : null
  return { zeige, ansicht }
}
