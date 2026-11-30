import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, useInView, useReducedMotion } from 'motion/react'
import { CITY, createCity, createFleet, tone, type Fleet, type GridNode, type Point } from '@/lib/city'
import { cn } from '@/lib/utils'
import { VehicleShape } from './Vehicles'

/*
 * The paper city, drawn to fill its parent. Cars and auto-rickshaws cruise the grid, keeping left.
 * When an incident is set, a pin appears at the nearest crossing; when `dispatched` turns true the
 * best-placed ambulance drives there along the streets, and its route is drawn.
 * The traffic pauses while the stage is off screen and stands still under reduced motion.
 */

export type StageIncident = {
  /** Changes whenever a new incident starts. */
  key: string
  /** Where it is, as fractions of the stage (0–1). */
  at: Point
}

export type StageLandmark = { name: string; at: Point }

/** An area of the stage that something else is drawn over (the hero's copy, the console card), in pixels. */
export type StageRect = { left: number; top: number; right: number; bottom: number }

// Room kept for the caller's bubble: its largest size, and how far it sits from the pin.
const BUBBLE = { w: 280, h: 150, lift: 22, margin: 12 }

/**
 * Where the caller's bubble goes: above the pin if there is room, otherwise below, and slid sideways
 * so that it never sits under anything in `avoid`.
 */
function placeBubble(pin: Point, w: number, h: number, avoid: StageRect[]) {
  const width = Math.min(BUBBLE.w, w * 0.7)
  const attempt = (above: boolean) => {
    const top = above ? pin.y - BUBBLE.lift - BUBBLE.h : pin.y + BUBBLE.lift
    const bottom = top + BUBBLE.h
    let min = 8
    let max = w - 8 - width
    for (const r of avoid) {
      if (r.bottom <= top || r.top >= bottom) continue // not level with the bubble
      if ((r.left + r.right) / 2 > pin.x) max = Math.min(max, r.left - BUBBLE.margin - width)
      else min = Math.max(min, r.right + BUBBLE.margin)
    }
    return { above, min, max, fits: top >= 64 && bottom <= h - 8 && min <= max }
  }
  const tries = [attempt(true), attempt(false)]
  const best = tries.find((t) => t.fits) ?? tries.find((t) => t.min <= t.max) ?? tries[0]
  // With no clear spot at all, stay clear of whatever is on the right (the console card).
  const left = best.min <= best.max ? Math.max(best.min, Math.min(best.max, pin.x - 24)) : Math.max(8, best.max)
  return { left, above: best.above }
}

type Props = {
  className?: string
  incident: StageIncident | null
  dispatched: boolean
  /** Called with the length of the drive, in blocks, when an ambulance sets off. */
  onRoute?: (blocks: number) => void
  onArrive?: () => void
  /** Shown beside the incident pin (the caller's words). */
  bubble?: ReactNode
  landmarks?: StageLandmark[]
  /** Areas the bubble must stay out of, because something is drawn over the stage there. */
  avoid?: StageRect[]
}

const ROADS = ['MG Road', 'Station Rd', 'Temple St', 'Gandhi Marg', 'Ring Road', 'Lake Rd', 'Market Rd']
const DISTRICTS = [
  { name: 'Old City', x: 0.52, y: 0.2 },
  { name: 'Shivaji Nagar', x: 0.84, y: 0.16 },
  { name: 'Gandhi Chowk', x: 0.66, y: 0.54 },
  { name: 'Lake View', x: 0.9, y: 0.7 },
  { name: 'Civil Lines', x: 0.46, y: 0.86 },
  { name: 'Cantonment', x: 0.2, y: 0.5 },
]
const PARKS = [
  { x: 0.6, y: 0.38 },
  { x: 0.86, y: 0.84 },
  { x: 0.42, y: 0.66 },
  { x: 0.76, y: 0.1 },
  { x: 0.16, y: 0.26 },
]

const range = (reach: number) => Array.from({ length: reach * 2 + 1 }, (_, k) => k - reach)

const NOTHING_TO_AVOID: StageRect[] = []

export function CityStage({ className, incident, dispatched, onRoute, onArrive, bubble, landmarks = [], avoid = NOTHING_TO_AVOID }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const inView = useInView(wrap, { margin: '10% 0px 10% 0px' })
  const reduce = useReducedMotion()

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => setSize({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { w, h } = size
  const spacing = w < 700 ? CITY.spacingSmall : CITY.spacing
  const city = useMemo(() => (w > 0 && h > 0 ? createCity(w, h, spacing) : null), [w, h, spacing])

  /* ---- the printed plan: blocks, parks, river, streets (drawn once per size) ---- */
  const plan = useMemo(() => {
    if (!city) return null
    const lines = range(city.reach)
    const gap = spacing * 0.09
    const far = city.reach * spacing
    const blocks = lines.flatMap((i) =>
      lines
        .map((j) => ({ i, j, shade: tone(i, j) }))
        .filter(({ i: bi, j: bj, shade }) => {
          const c = city.toWorld(bi + 0.5, bj + 0.5)
          return shade > 0.26 && c.x > -spacing && c.x < w + spacing && c.y > -spacing && c.y < h + spacing
        }),
    )
    const parks = PARKS.map((p) => city.nearestNode(p.x * w, p.y * h))
    const avenues = lines.filter((k) => k % CITY.avenueEvery === 0 && Math.abs(k) < city.reach - 1)
    const river = `M ${w * 0.6} -80 C ${w * 0.5} ${h * 0.25}, ${w * 0.7} ${h * 0.45}, ${w * 0.58} ${h * 0.7} S ${w * 0.52} ${h * 1.02}, ${w * 0.5} ${h + 90}`
    return { lines, gap, far, blocks, parks, avenues, river }
  }, [city, spacing, w, h])

  /* ---- traffic ---- */
  const fleetRef = useRef<Fleet | null>(null)
  const els = useRef(new Map<number, SVGGElement>())
  const [roster, setRoster] = useState<{ id: number; kind: 'car' | 'auto' | 'amb'; tint: number }[]>([])
  const nodeRef = useRef<GridNode | null>(null)
  const [pin, setPin] = useState<Point | null>(null)
  const [route, setRoute] = useState<string | null>(null)
  const [liveId, setLiveId] = useState<number | null>(null)
  const [arrived, setArrived] = useState(false)
  const callbacks = useRef({ onRoute, onArrive })
  callbacks.current = { onRoute, onArrive }

  const draw = () => {
    const fleet = fleetRef.current
    if (!fleet) return
    for (const v of fleet.vehicles) {
      els.current.get(v.id)?.setAttribute('transform', `translate(${v.x.toFixed(1)} ${v.y.toFixed(1)}) rotate(${((v.heading * 180) / Math.PI).toFixed(1)})`)
    }
  }

  useEffect(() => {
    if (!city) return
    const total = Math.max(6, Math.min(18, Math.round((w * h) / 70000)))
    const autos = Math.floor(total * 0.4)
    const fleet = createFleet(city, { cars: total - autos, autos, ambs: 3 })
    fleetRef.current = fleet
    setRoster(fleet.vehicles.map((v) => ({ id: v.id, kind: v.kind, tint: v.tint })))
    return () => {
      fleetRef.current = null
    }
  }, [city, w, h])

  useLayoutEffect(draw, [roster])

  useEffect(() => {
    const fleet = fleetRef.current
    if (!fleet || !inView || reduce) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      fleet.step(Math.min(0.05, (now - last) / 1000))
      last = now
      draw()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [inView, reduce, roster])

  /* ---- the incident and the dispatch ---- */
  const incidentKey = incident?.key ?? null
  const atX = incident?.at.x ?? 0
  const atY = incident?.at.y ?? 0

  useEffect(() => {
    const fleet = fleetRef.current
    setRoute(null)
    setLiveId(null)
    setArrived(false)
    if (!fleet || !city || incidentKey === null) {
      nodeRef.current = null
      setPin(null)
      return
    }
    fleet.release()
    const node = city.nearestNode(atX * w, atY * h)
    nodeRef.current = node
    setPin(city.toWorld(node.i, node.j))
  }, [incidentKey, atX, atY, city, w, h, roster])

  useEffect(() => {
    const fleet = fleetRef.current
    if (!dispatched || !fleet || !nodeRef.current) return
    const sent = fleet.dispatch(nodeRef.current)
    if (!sent) return
    setRoute(sent.route.map((p, n) => `${n ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '))
    setLiveId(sent.vehicle.id)
    callbacks.current.onRoute?.(sent.blocks)
    if (reduce) {
      setArrived(true)
      callbacks.current.onArrive?.()
      return
    }
    fleet.onArrive((v) => {
      if (v.id !== sent.vehicle.id) return
      setArrived(true)
      callbacks.current.onArrive?.()
    })
    return () => fleet.onArrive(null)
  }, [dispatched, incidentKey, roster, reduce])

  const spot = pin ? placeBubble(pin, w, h, avoid) : null

  return (
    <div ref={wrap} className={cn('overflow-hidden', className)}>
      {city && plan && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" className="absolute inset-0 block" aria-hidden="true">
          <defs>
            <pattern id="park-dots" width="7" height="7" patternUnits="userSpaceOnUse">
              <circle cx="3.5" cy="3.5" r="0.9" fill="var(--color-ink)" fillOpacity="0.16" />
            </pattern>
          </defs>

          <g transform={`translate(${city.center.x} ${city.center.y}) rotate(${CITY.angle})`}>
            {plan.blocks.map((b) => (
              <rect
                key={`${b.i}:${b.j}`}
                x={b.i * spacing + plan.gap}
                y={b.j * spacing + plan.gap}
                width={spacing - plan.gap * 2}
                height={spacing - plan.gap * 2}
                rx="2.5"
                fill="var(--color-map-block)"
                fillOpacity={0.35 + b.shade * 0.65}
              />
            ))}
            {plan.parks.map((p) => (
              <g key={`park-${p.i}:${p.j}`}>
                <rect x={p.i * spacing + plan.gap} y={p.j * spacing + plan.gap} width={spacing * 2 - plan.gap * 2} height={spacing - plan.gap * 2} rx="4" fill="var(--color-map-park)" />
                <rect x={p.i * spacing + plan.gap} y={p.j * spacing + plan.gap} width={spacing * 2 - plan.gap * 2} height={spacing - plan.gap * 2} rx="4" fill="url(#park-dots)" />
              </g>
            ))}
          </g>

          <path d={plan.river} stroke="var(--color-map-water)" strokeWidth={spacing * 0.8} strokeLinecap="round" />

          {DISTRICTS.map((d) => (
            <text
              key={d.name}
              x={d.x * w}
              y={d.y * h}
              transform={`rotate(${CITY.angle} ${d.x * w} ${d.y * h})`}
              textAnchor="middle"
              fontFamily="var(--font-display)"
              fontWeight="700"
              fontSize={Math.max(26, Math.min(56, w * 0.036))}
              letterSpacing="-0.03em"
              fill="var(--color-ink)"
              fillOpacity="0.07"
            >
              {d.name}
            </text>
          ))}

          <g transform={`translate(${city.center.x} ${city.center.y}) rotate(${CITY.angle})`}>
            {plan.lines.map((k) => {
              const avenue = k % CITY.avenueEvery === 0
              return (
                <g key={k} stroke={avenue ? 'var(--color-map-road)' : 'var(--color-ink)'} strokeOpacity={avenue ? 1 : 0.07} strokeWidth={avenue ? spacing * 0.2 : 1}>
                  <line x1={k * spacing} x2={k * spacing} y1={-plan.far} y2={plan.far} />
                  <line x1={-plan.far} x2={plan.far} y1={k * spacing} y2={k * spacing} />
                </g>
              )
            })}
            {plan.avenues.map((k, n) => (
              <g key={`name-${k}`} fill="var(--color-ink)" fillOpacity="0.34" fontFamily="var(--font-mono)" fontSize={spacing * 0.17} fontWeight="600" letterSpacing="0.18em">
                <text x={k * spacing} y={(n % 2 ? 1.5 : -2.5) * spacing} transform={`rotate(-90 ${k * spacing} ${(n % 2 ? 1.5 : -2.5) * spacing})`} textAnchor="middle" dominantBaseline="central">
                  {ROADS[n % ROADS.length].toUpperCase()}
                </text>
                <text x={(n % 2 ? -1.5 : 2.5) * spacing} y={k * spacing} textAnchor="middle" dominantBaseline="central">
                  {ROADS[(n + 3) % ROADS.length].toUpperCase()}
                </text>
              </g>
            ))}
          </g>

          {/* landmarks callers name: a small map marker with its label */}
          {landmarks.map((l) => {
            const n = city.nearestNode(l.at.x * w, l.at.y * h)
            const p = city.toWorld(n.i + 0.5, n.j - 0.5)
            return (
              <g key={l.name} transform={`translate(${p.x} ${p.y})`}>
                <rect x="-5" y="-5" width="10" height="10" rx="2.5" fill="var(--color-ink)" transform={`rotate(${CITY.angle})`} />
                <text
                  x="10"
                  y="0.5"
                  dominantBaseline="central"
                  fontFamily="var(--font-mono)"
                  fontSize="10.5"
                  fontWeight="600"
                  letterSpacing="0.1em"
                  fill="var(--color-ink)"
                  stroke="var(--color-paper)"
                  strokeWidth="4"
                  paintOrder="stroke"
                >
                  {l.name.toUpperCase()}
                </text>
              </g>
            )
          })}

          {/* the ambulance's route */}
          {route && (
            <motion.path
              key={route}
              d={route}
              stroke={arrived ? 'var(--color-calm)' : 'var(--color-siren)'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: reduce ? 1 : 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
          )}

          {/* traffic */}
          {roster.map((v) => (
            <g
              key={v.id}
              ref={(el) => {
                if (el) els.current.set(v.id, el)
                else els.current.delete(v.id)
              }}
            >
              <VehicleShape kind={v.kind} tint={v.tint} live={v.id === liveId && !arrived} />
            </g>
          ))}

          {/* the incident */}
          {pin && (
            <g transform={`translate(${pin.x} ${pin.y})`}>
              {!arrived && (
                <circle r="9" fill="var(--color-siren)" className="ping-ring" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
              )}
              <circle r="8" fill={arrived ? 'var(--color-calm)' : 'var(--color-siren)'} stroke="var(--color-paper)" strokeWidth="3" />
              {arrived && <path d="M-3.4 0.200l2.300 2.400 4.400-4.800" stroke="var(--color-paper)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          )}
        </svg>
      )}

      {pin && spot && bubble && (
        <div
          className="pointer-events-none absolute z-10"
          style={{
            left: spot.left,
            top: pin.y,
            transform: `translateY(${spot.above ? `calc(-100% - ${BUBBLE.lift}px)` : `${BUBBLE.lift}px`})`,
          }}
        >
          {bubble}
        </div>
      )}
    </div>
  )
}
