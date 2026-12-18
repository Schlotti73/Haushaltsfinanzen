import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { belegeApi } from '../api'
import Modal from './Modal'
import { DrehenIcon } from './icons'
import { alsJpeg, alsLeinwand, FOTO_KANTE, ladeBild, unterGrenze } from './bildwerkzeug'

// ── Kassenzettel zuschneiden ────────────────────────────────────────────────
// Die Automatik schlaegt vier Ecken vor (Backend: services/zuschnitt.py), der
// Benutzer korrigiert und bestaetigt. Gespeichert wird nur ein Zuschnitt, den
// er gesehen hat - wer den Dialog schliesst, entscheidet ueber den Aufrufer
// (neues Foto: ganzes Foto; Galerie: nichts aendern).
//
// Das Foto wird hier einmal neu gezeichnet: der Browser wendet dabei die
// EXIF-Drehung an, OpenCV auf dem Server nicht. So meinen Browser und Server
// mit denselben relativen Ecken dieselbe Stelle. Fuer Vorschlag und Vorschau
// geht nur eine verkleinerte Kopie ueber die Leitung.

const VORSCHLAG_KANTE = 1200
const LUPE = 120          // Durchmesser der Lupe in Pixeln
const LUPE_ZOOM = 3       // Vergroesserung gegenueber der Anzeige
const ECKEN_NAMEN = ['Ecke oben links', 'Ecke oben rechts', 'Ecke unten rechts', 'Ecke unten links']

const klemme = (v) => Math.min(1, Math.max(0, v))

export default function BelegZuschnitt({
  quelle,               // File/Blob (neues Foto) oder URL des gespeicherten Originals
  startZuschnitt,       // vorhandener Zuschnitt { ecken, drehung, von_hand_gedreht } oder null
  onUebernehmen,        // ({ zuschnitt, vorschauUrl, datei }) - datei nur bei neuem Foto
  onGanzesFoto,         // ({ datei })
  onNeuAufnehmen,       // optional: Foto verwerfen, Kamera wieder oeffnen
  onSchliessen,         // ({ datei }) - Wegklicken, Escape, ×
}) {
  const [bild, setBild] = useState(null)          // { klein: canvas, kleinBlob, url, b, h }
  const [ecken, setEcken] = useState(null)
  const [drehung, setDrehung] = useState(0)
  const [vonHand, setVonHand] = useState(false)
  const [erkannt, setErkannt] = useState(true)
  const [zieht, setZieht] = useState(null)
  const [arbeitet, setArbeitet] = useState('sucht') // 'sucht' | 'rechnet' | null
  const [fehler, setFehler] = useState(null)
  const flaecheRef = useRef(null)
  const lupeRef = useRef(null)
  const grossRef = useRef(null)    // volle Leinwand (nur neues Foto), fuer den Upload
  const neuesFoto = typeof quelle !== 'string'

  useEffect(() => {
    let verworfen = false
    let url = null
    ;(async () => {
      try {
        const img = await ladeBild(quelle)
        if (verworfen) return
        if (neuesFoto) grossRef.current = alsLeinwand(img, FOTO_KANTE)
        const klein = alsLeinwand(img, VORSCHLAG_KANTE)
        const kleinBlob = await alsJpeg(klein, 0.85)
        url = URL.createObjectURL(kleinBlob)
        if (verworfen) return
        setBild({ klein, kleinBlob, url, b: klein.width, h: klein.height })
        if (startZuschnitt) {
          setEcken(startZuschnitt.ecken)
          setDrehung(startZuschnitt.drehung || 0)
          setVonHand(!!startZuschnitt.von_hand_gedreht)
          setErkannt(true)
        } else {
          const r = await belegeApi.zuschnittVorschlag(kleinBlob)
          if (verworfen) return
          setEcken(r.data.ecken)
          setDrehung(r.data.drehung)
          setVonHand(false)
          setErkannt(r.data.erkannt)
        }
        setArbeitet(null)
      } catch (e) {
        if (verworfen) return
        setFehler(e.response?.data?.detail ?? e.message ?? 'Das Bild konnte nicht gelesen werden.')
        setArbeitet(null)
      }
    })()
    return () => {
      verworfen = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [quelle, startZuschnitt, neuesFoto])

  // Das Foto fuer den Upload: verkleinert und unter der Dateigroessen-Grenze.
  const uploadDatei = useCallback(async () => {
    if (!neuesFoto) return null
    if (!grossRef.current) return quelle
    const blob = await unterGrenze(grossRef.current)
    return blob ? new File([blob], 'kassenzettel.jpg', { type: 'image/jpeg' }) : quelle
  }, [neuesFoto, quelle])

  const zeigerAnteil = (e) => {
    const r = flaecheRef.current.getBoundingClientRect()
    return [klemme((e.clientX - r.left) / r.width), klemme((e.clientY - r.top) / r.height)]
  }

  const greifen = (i) => (e) => {
    e.preventDefault()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* aeltere Browser */ }
    setZieht(i)
  }
  const ziehen = (e) => {
    if (zieht === null) return
    const p = zeigerAnteil(e)
    setEcken((alt) => alt.map((q, i) => (i === zieht ? p : q)))
  }
  const loslassen = () => setZieht(null)
  const taste = (i) => (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const schritt = e.shiftKey ? 0.02 : 0.005
    setEcken((alt) => alt.map((q, k) => (k === i ? [klemme(q[0] + d[0] * schritt), klemme(q[1] + d[1] * schritt)] : q)))
  }

  // Lupe: der Finger verdeckt genau die Ecke, die er setzt.
  useEffect(() => {
    const c = lupeRef.current
    if (zieht === null || !c || !bild || !ecken || !flaecheRef.current) return
    const anzeigeBreite = flaecheRef.current.getBoundingClientRect().width || bild.b
    const proPixel = bild.b / anzeigeBreite             // Leinwand-Pixel je Anzeige-Pixel
    const seite = (LUPE / LUPE_ZOOM) * proPixel         // gezeigter Ausschnitt in Leinwand-Pixeln
    const [px, py] = [ecken[zieht][0] * bild.b, ecken[zieht][1] * bild.h]
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#111827'
    ctx.fillRect(0, 0, LUPE, LUPE)
    ctx.drawImage(bild.klein, px - seite / 2, py - seite / 2, seite, seite, 0, 0, LUPE, LUPE)
    const f = LUPE / seite
    const nachLupe = ([x, y]) => [(x * bild.b - px) * f + LUPE / 2, (y * bild.h - py) * f + LUPE / 2]
    ctx.strokeStyle = '#3b82f6'
    ctx.lineWidth = 2
    ctx.beginPath()
    ecken.forEach((q, i) => { const [x, y] = nachLupe(q); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
    ctx.closePath()
    ctx.stroke()
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(LUPE / 2 - 14, LUPE / 2); ctx.lineTo(LUPE / 2 + 14, LUPE / 2)
    ctx.moveTo(LUPE / 2, LUPE / 2 - 14); ctx.lineTo(LUPE / 2, LUPE / 2 + 14)
    ctx.stroke()
  }, [zieht, ecken, bild])

  // Die Kante, die nach der Drehung oben liegt: bei 90° im Uhrzeigersinn die linke.
  const oben = useMemo(() => {
    if (!ecken || !bild) return null
    const k = (4 - drehung / 90) % 4
    const a = ecken[k]
    const b = ecken[(k + 1) % 4]
    const px = (q) => [q[0] * bild.b, q[1] * bild.h]
    const [ax, ay] = px(a)
    const [bx, by] = px(b)
    const mitte = ecken.map(px).reduce((s, q) => [s[0] + q[0] / 4, s[1] + q[1] / 4], [0, 0])
    const [mx, my] = [(ax + bx) / 2, (ay + by) / 2]
    const len = Math.hypot(mitte[0] - mx, mitte[1] - my) || 1
    const abstand = Math.min(bild.b, bild.h) * 0.07
    return {
      a: [ax, ay], b: [bx, by],
      etikett: [(mx + ((mitte[0] - mx) / len) * abstand) / bild.b, (my + ((mitte[1] - my) / len) * abstand) / bild.h],
    }
  }, [ecken, drehung, bild])

  const zuschnitt = () => ({ ecken, drehung, von_hand_gedreht: vonHand })

  const uebernehmen = async () => {
    if (!ecken || arbeitet) return
    setArbeitet('rechnet')
    setFehler(null)
    try {
      const z = zuschnitt()
      const r = await belegeApi.zuschnittVorschau(bild.kleinBlob, z)
      const datei = await uploadDatei()
      onUebernehmen({ zuschnitt: z, vorschauUrl: URL.createObjectURL(r.data), datei })
    } catch (e) {
      // Bei responseType blob steckt die Fehlermeldung als Blob in der Antwort.
      let text = 'Der Zuschnitt konnte nicht berechnet werden.'
      try { text = JSON.parse(await e.response.data.text()).detail ?? text } catch { /* bleibt */ }
      setFehler(text)
      setArbeitet(null)
    }
  }

  const mitDatei = (fn) => async () => {
    if (arbeitet === 'rechnet') return
    fn({ datei: await uploadDatei() })
  }

  const linksLupe = zieht !== null && ecken && ecken[zieht][0] >= 0.5
  const seitenverh = bild ? bild.b / bild.h : 3 / 4

  return (
    <Modal
      onClose={mitDatei(onSchliessen)}
      title="Zettel zuschneiden"
      maxWidth="max-w-lg"
      footer={
        <div className="space-y-2">
          <div className={`grid gap-2 ${onNeuAufnehmen ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {onNeuAufnehmen && (
              <button type="button" className="btn-secondary justify-center min-h-[44px]" disabled={arbeitet === 'rechnet'} onClick={onNeuAufnehmen}>
                Neu aufnehmen
              </button>
            )}
            <button type="button" className="btn-secondary justify-center min-h-[44px]" disabled={arbeitet === 'rechnet'} onClick={mitDatei(onGanzesFoto)}>
              Ganzes Foto
            </button>
          </div>
          <button type="button" className="btn-primary w-full justify-center min-h-[44px]" disabled={!ecken || !!arbeitet} onClick={uebernehmen}>
            {arbeitet === 'rechnet' ? 'Zuschnitt wird berechnet…' : 'Übernehmen'}
          </button>
        </div>
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-gray-600">Ecken auf die Zettelkanten ziehen</span>
        <button
          type="button"
          className="btn-secondary min-h-[44px]"
          aria-label={`Um 90 Grad drehen, jetzt ${drehung} Grad`}
          disabled={!ecken}
          onClick={() => { setDrehung((d) => (d + 90) % 360); setVonHand(true) }}
        >
          <DrehenIcon className="w-4 h-4" /> {drehung}°
        </button>
      </div>

      {!erkannt && arbeitet !== 'sucht' && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
          Kein Zettel erkannt – Rahmen bitte von Hand auf die Kanten ziehen.
        </div>
      )}
      {fehler && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{fehler}</div>}

      <div className="bg-gray-900 rounded flex items-center justify-center">
        <div
          ref={flaecheRef}
          className="relative select-none"
          style={{
            width: `min(100%, calc(58vh * ${seitenverh}))`,
            aspectRatio: `${seitenverh}`,
            touchAction: 'none',
          }}
          onPointerMove={ziehen}
          onPointerUp={loslassen}
          onPointerCancel={loslassen}
        >
          {bild && <img src={bild.url} alt="Foto zum Zuschneiden" className="absolute inset-0 w-full h-full" draggable={false} />}
          {bild && ecken && (
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${bild.b} ${bild.h}`} preserveAspectRatio="none" aria-hidden="true">
              <path
                d={`M0 0H${bild.b}V${bild.h}H0Z M${ecken.map(([x, y]) => `${x * bild.b} ${y * bild.h}`).join(' L')} Z`}
                fill="#000" fillOpacity="0.5" fillRule="evenodd"
              />
              <polygon
                points={ecken.map(([x, y]) => `${x * bild.b},${y * bild.h}`).join(' ')}
                fill="none" stroke="#3b82f6" strokeWidth="2" vectorEffect="non-scaling-stroke"
              />
              {oben && (
                <line x1={oben.a[0]} y1={oben.a[1]} x2={oben.b[0]} y2={oben.b[1]}
                      stroke="#3b82f6" strokeWidth="6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
          )}
          {oben && (
            <span
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none bg-blue-600 text-white text-xs font-semibold rounded px-1.5 py-0.5"
              style={{ left: `${oben.etikett[0] * 100}%`, top: `${oben.etikett[1] * 100}%` }}
            >
              oben
            </span>
          )}
          {ecken && ecken.map(([x, y], i) => (
            <button
              key={i}
              type="button"
              aria-label={ECKEN_NAMEN[i]}
              className="absolute w-11 h-11 -ml-[22px] -mt-[22px] flex items-center justify-center cursor-grab focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
              style={{ left: `${x * 100}%`, top: `${y * 100}%`, touchAction: 'none' }}
              onPointerDown={greifen(i)}
              onKeyDown={taste(i)}
            >
              <span className="w-5 h-5 rounded-full bg-white border-[3px] border-blue-600 shadow" />
            </button>
          ))}
          {zieht !== null && (
            <canvas
              ref={lupeRef}
              width={LUPE}
              height={LUPE}
              aria-hidden="true"
              className="absolute top-2 rounded-full border-[3px] border-white shadow-lg pointer-events-none"
              style={linksLupe ? { left: 8 } : { right: 8 }}
            />
          )}
          {arbeitet === 'sucht' && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-white bg-gray-900/60" style={{ minHeight: 200 }}>
              Zettel wird gesucht …
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
