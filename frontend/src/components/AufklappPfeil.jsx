// Ein Aufklapp-Pfeil für alle Listen und Abschnitte, die auf- und zuklappen.
// Vorher stand an diesen Stellen ein kleines Textzeichen (▸/▾): auf dem Handy
// kaum zu treffen, und ihm war nicht anzusehen, dass es klickbar ist.

// Nur das Zeichen – für Stellen, an denen schon ein Knopf drumherum steht.
export function ChevronIcon({ offen, className = 'w-4 h-4' }) {
  return (
    <svg
      className={`${className} shrink-0 transition-transform ${offen ? 'rotate-90' : ''}`}
      viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      <path d="M7.5 4.5 13 10l-5.5 5.5" />
    </svg>
  )
}

// Ein eigener Knopf mit Trefferfläche (44 px auf dem Handy, 32 px sonst). Die
// ganze Zeile darf trotzdem klickbar bleiben: der Klick hier geht nicht weiter
// an sie, sonst klappte die Zeile auf und gleich wieder zu.
export default function AufklappPfeil({ offen, onClick, label, className = '' }) {
  return (
    <button
      type="button"
      aria-expanded={offen}
      aria-label={`${label} ${offen ? 'zuklappen' : 'aufklappen'}`}
      title={offen ? 'Zuklappen' : 'Aufklappen'}
      className={`inline-flex items-center justify-center w-11 h-11 md:w-8 md:h-8 -my-1.5 rounded text-gray-500 hover:bg-gray-100 hover:text-gray-700 shrink-0 ${className}`}
      onClick={(e) => { e.stopPropagation(); onClick() }}
    >
      <ChevronIcon offen={offen} />
    </button>
  )
}
