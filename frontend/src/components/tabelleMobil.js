// Setzt in jeder <table class="tabelle-mobil"> an die Zellen ein data-label
// mit der Spaltenüberschrift – die Beschriftung der Handy-Karte (index.css).
// Einmal im Rahmen beobachtet statt in jeder Tabelle von Hand gepflegt: rund
// zwanzig Listen müssten sonst jede Überschrift zweimal führen, und eine neue
// Spalte bekäme ihre Beschriftung nur, wenn jemand daran denkt.

const AKTIONEN = new Set(['', 'aktionen', 'aktion'])

function beschriften(tabelle) {
  const koepfe = [...tabelle.querySelectorAll('thead tr:last-child th')]
    .map(th => th.textContent.replace(/[↑↓]/g, '').trim())
  if (!koepfe.length) return
  for (const tr of tabelle.querySelectorAll('tbody tr, tfoot tr')) {
    let spalte = 0
    for (const td of tr.children) {
      const breite = Number(td.getAttribute('colspan') || 1)
      if (breite === 1) {
        const kopf = koepfe[spalte] ?? ''
        if (td.getAttribute('data-label') !== kopf) td.setAttribute('data-label', kopf)
        const aktion = spalte === koepfe.length - 1 && AKTIONEN.has(kopf.toLowerCase())
        if (aktion) td.setAttribute('data-aktionen', '')
      }
      spalte += breite
    }
  }
}

export function tabellenBeobachten(wurzel = document.body) {
  let geplant = false
  const lauf = () => {
    geplant = false
    wurzel.querySelectorAll('table.tabelle-mobil').forEach(beschriften)
  }
  const beob = new MutationObserver(() => {
    if (!geplant) { geplant = true; requestAnimationFrame(lauf) }
  })
  beob.observe(wurzel, { childList: true, subtree: true })
  lauf()
  return () => beob.disconnect()
}
