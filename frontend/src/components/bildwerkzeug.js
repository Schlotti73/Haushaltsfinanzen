// Gemeinsame Werkzeuge fuer Fotos, die vor dem Hochladen im Browser
// verkleinert werden (Zaehlerstand im Gebaeude-Modul, Kassenzettel im
// Haushaltsbuch).
//
// Fotos liegen in der Ablage und wandern in jedes Backup. Ein Handyfoto bringt
// mehrere Megabyte mit, ohne dass die Ziffern dadurch besser zu lesen waeren:
// erst die laengste Kante begrenzen, dann die Qualitaet senken, bis die Datei
// unter der Grenze liegt.
export const FOTO_GRENZE = 1024 * 1024
export const FOTO_KANTE = 2000
const FOTO_STUFEN = [0.9, 0.8, 0.7, 0.6, 0.5]

// Ein verkleinertes Abbild der Leinwand. Faktor 1 gibt das Original zurueck,
// damit ein ohnehin kleines Bild nicht ohne Not neu gezeichnet wird.
export function verkleinert(quelle, faktor) {
  if (faktor >= 1) return quelle
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(quelle.width * faktor))
  c.height = Math.max(1, Math.round(quelle.height * faktor))
  c.getContext('2d').drawImage(quelle, 0, 0, c.width, c.height)
  return c
}

export const alsJpeg = (canvas, guete) =>
  new Promise((fertig) => canvas.toBlob(fertig, 'image/jpeg', guete))

// Erst die Kante, dann die Qualitaet, dann notfalls noch einmal die Kante.
// Reicht auch die letzte Runde nicht, wird das kleinste Ergebnis genommen -
// ein Foto gar nicht zu speichern waere schlechter als ein zu grosses.
export async function unterGrenze(canvas) {
  let c = verkleinert(canvas, Math.min(1, FOTO_KANTE / Math.max(canvas.width, canvas.height)))
  let kleinstes = null
  for (let runde = 0; runde < 4; runde++) {
    for (const guete of FOTO_STUFEN) {
      const blob = await alsJpeg(c, guete)
      if (!blob) return kleinstes
      if (!kleinstes || blob.size < kleinstes.size) kleinstes = blob
      if (blob.size <= FOTO_GRENZE) return blob
    }
    c = verkleinert(c, 0.75)
  }
  return kleinstes
}

// Laedt eine Datei oder URL als Bild. Der Browser wendet dabei die
// EXIF-Drehung an - anders als OpenCV auf dem Server.
export function ladeBild(quelle) {
  return new Promise((fertig, fehler) => {
    const url = typeof quelle === 'string' ? quelle : URL.createObjectURL(quelle)
    const img = new Image()
    img.onload = () => {
      if (typeof quelle !== 'string') URL.revokeObjectURL(url)
      fertig(img)
    }
    img.onerror = () => {
      if (typeof quelle !== 'string') URL.revokeObjectURL(url)
      fehler(new Error('Das Bild konnte nicht gelesen werden.'))
    }
    img.src = url
  })
}

// Das Bild auf eine Leinwand, hoechstens `kante` Pixel lang.
export function alsLeinwand(img, kante = Infinity) {
  const b = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  const f = Math.min(1, kante / Math.max(b, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(b * f))
  c.height = Math.max(1, Math.round(h * f))
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c
}
