/*
 * The paper city: a fine street grid turned a few degrees, the way a printed city map sits on the page.
 * This file is pure geometry and simulation: nothing here touches the page. CityStage.tsx draws it.
 *
 * The approach (rotated grid, toned blocks, wide avenues, vehicles that walk the grid) follows the
 * "paper city" style in the design references; the code, the Indian street life and the dispatch logic are ours.
 */

export type GridNode = { i: number; j: number }
export type Point = { x: number; y: number }

export const CITY = {
  spacing: 46,
  spacingSmall: 36,
  /** Degrees the grid is turned. */
  angle: -12,
  /** Every fourth street is a wide avenue. */
  avenueEvery: 4,
  /** Where the grid is centred, as a fraction of the stage's height. */
  centerY: 0.55,
  /** Blocks per second. */
  cruise: 0.8,
  patrol: 0.45,
  dispatch: 2.6,
  /** Vehicles keep left, as on Indian roads. Pixels from the centre line. */
  lane: 3.5,
}

/** A steady pseudo-random 0–1 per block, so the paper tones never reshuffle between renders. */
export const tone = (i: number, j: number) => {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
  return n - Math.floor(n)
}

export function createCity(width: number, height: number, spacing: number) {
  const angle = (CITY.angle * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const center = { x: width / 2, y: height * CITY.centerY }
  const reach = Math.ceil(Math.hypot(width, height) / spacing / 2) + 2

  /** Grid position (may be fractional) → stage pixels. */
  const toWorld = (i: number, j: number): Point => ({
    x: center.x + i * spacing * cos - j * spacing * sin,
    y: center.y + i * spacing * sin + j * spacing * cos,
  })

  const nearestNode = (x: number, y: number): GridNode => {
    const dx = x - center.x
    const dy = y - center.y
    return { i: Math.round((dx * cos + dy * sin) / spacing), j: Math.round((-dx * sin + dy * cos) / spacing) }
  }

  const inside = (node: GridNode, margin = spacing) => {
    const p = toWorld(node.i, node.j)
    return p.x > -margin && p.x < width + margin && p.y > -margin && p.y < height + margin
  }

  return { width, height, spacing, angle, cos, sin, center, reach, toWorld, nearestNode, inside }
}

export type City = ReturnType<typeof createCity>

const STEPS: GridNode[] = [
  { i: 1, j: 0 },
  { i: -1, j: 0 },
  { i: 0, j: 1 },
  { i: 0, j: -1 },
]

/** Every crossing from a to b along the grid (a excluded, b included). Goes along the longer leg first. */
export function walk(a: GridNode, b: GridNode): GridNode[] {
  const steps: GridNode[] = []
  const cursor = { ...a }
  const alongI = () => {
    while (cursor.i !== b.i) {
      cursor.i += Math.sign(b.i - cursor.i)
      steps.push({ ...cursor })
    }
  }
  const alongJ = () => {
    while (cursor.j !== b.j) {
      cursor.j += Math.sign(b.j - cursor.j)
      steps.push({ ...cursor })
    }
  }
  if (Math.abs(b.i - a.i) >= Math.abs(b.j - a.j)) {
    alongI()
    alongJ()
  } else {
    alongJ()
    alongI()
  }
  return steps
}

export type VehicleKind = 'car' | 'auto' | 'amb'

export type Vehicle = {
  id: number
  kind: VehicleKind
  /** Which paint a car wears (0–2). */
  tint: number
  i: number
  j: number
  di: number
  dj: number
  /** Progress along the current block, 0–1. */
  t: number
  speed: number
  mode: 'cruise' | 'dispatch' | 'scene'
  path: GridNode[]
  /** Drawn position and heading, smoothed. */
  x: number
  y: number
  heading: number
  ox: number
  oy: number
}

const shortestTurn = (from: number, to: number) => {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

/**
 * Traffic on the grid: cars and auto-rickshaws cruising at random, and ambulances on slow patrol,
 * one of which can be sent to an incident. The stage steps it every frame and reads positions from it.
 */
export function createFleet(city: City, counts: { cars: number; autos: number; ambs: number }) {
  const vehicles: Vehicle[] = []
  let arrive: ((v: Vehicle) => void) | null = null

  const randomNode = (): GridNode => {
    for (let n = 0; n < 60; n++) {
      const x = city.width * (0.04 + Math.random() * 0.92)
      const y = city.height * (0.06 + Math.random() * 0.88)
      const node = city.nearestNode(x, y)
      if (city.inside(node, -city.spacing * 0.4)) return node
    }
    return { i: 0, j: 0 }
  }

  const pick = (v: Vehicle) => {
    const options = STEPS.filter(
      (s) => !(s.i === -v.di && s.j === -v.dj) && city.inside({ i: v.i + s.i, j: v.j + s.j }, -city.spacing * 0.3),
    )
    if (options.length === 0) {
      v.di = -v.di
      v.dj = -v.dj
      return
    }
    const straight = options.find((s) => s.i === v.di && s.j === v.dj)
    const next = straight && Math.random() < 0.72 ? straight : options[Math.floor(Math.random() * options.length)]
    v.di = next.i
    v.dj = next.j
  }

  const add = (kind: VehicleKind, id: number) => {
    const node = randomNode()
    const start = STEPS[Math.floor(Math.random() * 4)]
    const v: Vehicle = {
      id,
      kind,
      tint: id % 3,
      ...node,
      di: start.i,
      dj: start.j,
      t: Math.random(),
      speed: kind === 'amb' ? CITY.patrol : CITY.cruise * (0.75 + Math.random() * 0.5),
      mode: 'cruise',
      path: [],
      x: 0,
      y: 0,
      heading: 0,
      ox: 0,
      oy: 0,
    }
    pick(v)
    vehicles.push(v)
  }

  let id = 0
  for (let n = 0; n < counts.ambs; n++) add('amb', id++)
  for (let n = 0; n < counts.cars; n++) add('car', id++)
  for (let n = 0; n < counts.autos; n++) add('auto', id++)

  const place = (v: Vehicle, ease: number) => {
    const p = city.toWorld(v.i + v.di * v.t, v.j + v.dj * v.t)
    if (v.di !== 0 || v.dj !== 0) {
      // The travel direction in stage pixels, and the lane to its left.
      const hx = v.di * city.cos - v.dj * city.sin
      const hy = v.di * city.sin + v.dj * city.cos
      v.heading += shortestTurn(v.heading, Math.atan2(hy, hx)) * ease
      v.ox += (hy * CITY.lane - v.ox) * ease
      v.oy += (-hx * CITY.lane - v.oy) * ease
    }
    v.x = p.x + v.ox
    v.y = p.y + v.oy
  }

  const step = (dt: number) => {
    const ease = dt === 0 ? 1 : Math.min(1, dt * 9)
    for (const v of vehicles) {
      if (v.mode !== 'scene') {
        v.t += v.speed * dt
        while (v.t >= 1) {
          v.i += v.di
          v.j += v.dj
          v.t -= 1
          if (v.mode === 'dispatch') {
            const next = v.path.shift()
            if (!next) {
              v.mode = 'scene'
              v.t = 0
              arrive?.(v)
              break
            }
            v.di = next.i - v.i
            v.dj = next.j - v.j
          } else {
            pick(v)
          }
        }
      }
      place(v, ease)
    }
  }

  /** Sends the best-placed free ambulance to a crossing. Returns it with the crossings it will pass. */
  const dispatch = (target: GridNode) => {
    const free = vehicles.filter((v) => v.kind === 'amb' && v.mode === 'cruise')
    if (free.length === 0) return null
    const cost = (v: Vehicle) => Math.abs(v.i + v.di - target.i) + Math.abs(v.j + v.dj - target.j)
    // Prefer one that is a real drive away, so the dispatch can be seen.
    const ranked = [...free].sort((a, b) => cost(a) - cost(b))
    const v = ranked.find((a) => cost(a) >= 4) ?? ranked[ranked.length - 1]
    const next = { i: v.i + v.di, j: v.j + v.dj }
    const path = walk(next, target)
    const from = city.toWorld(v.i + v.di * v.t, v.j + v.dj * v.t)
    const route = [from, city.toWorld(next.i, next.j), ...path.map((n) => city.toWorld(n.i, n.j))]
    v.mode = 'dispatch'
    v.path = path
    v.speed = Math.max(CITY.dispatch, (path.length + 1) / 3.4)
    return { vehicle: v, route, blocks: path.length + 1 }
  }

  /** Puts ambulances that are at a scene back on patrol. */
  const release = () => {
    for (const v of vehicles) {
      if (v.kind === 'amb' && v.mode !== 'cruise') {
        v.mode = 'cruise'
        v.path = []
        v.speed = CITY.patrol
        if (v.di === 0 && v.dj === 0) v.di = 1
        pick(v)
      }
    }
  }

  step(0)

  return {
    vehicles,
    step,
    dispatch,
    release,
    onArrive: (fn: ((v: Vehicle) => void) | null) => {
      arrive = fn
    },
  }
}

export type Fleet = ReturnType<typeof createFleet>
