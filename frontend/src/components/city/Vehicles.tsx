/*
 * Vehicles seen from above, nose pointing right, centred on the origin so they can be turned in place.
 * They are drawn inside an <svg>; use <AmbulanceTopIcon> when you need one on its own.
 */
import type { VehicleKind } from '@/lib/city'
import { cn } from '@/lib/utils'

const INK = 'var(--color-ink)'
const CAR_PAINT = ['#FFFFFF', '#2A2D34', '#E9E2D2']

function Car({ tint }: { tint: number }) {
  const dark = tint === 1
  return (
    <>
      <rect x="-10" y="-5.5" width="20" height="11" rx="4.2" fill={CAR_PAINT[tint]} stroke={INK} strokeOpacity={dark ? 0.5 : 0.28} />
      <path d="M3.4 -4h2c1.4 0 2.4 1.8 2.4 4s-1 4-2.4 4h-2c.5-1.2.8-2.6.8-4s-.3-2.8-.8-4Z" fill={dark ? '#6A7180' : INK} />
      <path d="M-6.6 -3.6h1.5c-.4 1.1-.6 2.3-.6 3.6s.2 2.5.6 3.6h-1.5c-.6-1-.9-2.3-.9-3.6s.3-2.6.9-3.6Z" fill={dark ? '#6A7180' : INK} fillOpacity="0.8" />
      <rect x="8.6" y="-4.4" width="1.1" height="2.2" rx="0.5" fill="var(--color-marigold)" />
      <rect x="8.6" y="2.2" width="1.1" height="2.2" rx="0.5" fill="var(--color-marigold)" />
    </>
  )
}

/** An auto-rickshaw: yellow canopy, dark tapered nose, a single front wheel. */
function Auto() {
  return (
    <>
      <path d="M-7.5 -4.6h8.4l5 2.4v4.4l-5 2.4h-8.4a1.6 1.6 0 0 1-1.6-1.6v-6a1.6 1.6 0 0 1 1.6-1.6Z" fill="var(--color-marigold)" stroke={INK} strokeOpacity="0.4" />
      <path d="M1.4 -3.9l3.9 1.9v4l-3.9 1.9Z" fill={INK} />
      <rect x="-7" y="-3.2" width="5.6" height="6.4" rx="1" fill={INK} fillOpacity="0.16" />
      <rect x="6.2" y="-1" width="2.4" height="2" rx="1" fill={INK} />
    </>
  )
}

/** A 108 ambulance: white roof, red cross, a light bar that flashes when it is on a call. */
function Amb({ live }: { live: boolean }) {
  return (
    <g transform="scale(1.2)">
      <rect x="-13" y="-6.2" width="26" height="12.4" rx="3.2" fill="#FFFFFF" stroke={INK} strokeWidth="1.1" />
      <path d="M7.4 -4.7h1.9c1.3 0 2.3 2 2.3 4.7s-1 4.7-2.3 4.7H7.4c.4-1.5.6-3 .6-4.7s-.2-3.200-.6-4.700Z" fill={INK} />
      <rect x="3.3" y="-5.2" width="2.5" height="10.4" rx="1.2" fill="var(--color-siren)" className={live ? 'siren-light' : undefined} />
      <rect x="-6.300" y="-4.2" width="2.6" height="8.4" rx="0.5" fill="var(--color-siren)" />
      <rect x="-9.200" y="-1.300" width="8.4" height="2.6" rx="0.5" fill="var(--color-siren)" />
      <rect x="-13" y="-6.2" width="1.800" height="12.4" rx="0.9" fill="var(--color-siren)" fillOpacity="0.85" />
    </g>
  )
}

export function VehicleShape({ kind, tint = 0, live = false }: { kind: VehicleKind; tint?: number; live?: boolean }) {
  if (kind === 'amb') return <Amb live={live} />
  if (kind === 'auto') return <Auto />
  return <Car tint={tint} />
}

/** A single ambulance as its own small picture, for use outside the map. */
export function AmbulanceTopIcon({ className, live = true }: { className?: string; live?: boolean }) {
  return (
    <svg viewBox="-18 -10 36 20" className={cn('h-8 w-auto', className)} role="img" aria-label="108 ambulance, seen from above">
      <Amb live={live} />
    </svg>
  )
}
