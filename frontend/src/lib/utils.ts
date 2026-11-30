import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Joins class names and lets later Tailwind classes win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Shared easing for every entrance on the site (see design/landing-art-direction.md). */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v))

/** Formats seconds as m:ss, the way timestamps appear across Saarthi. */
export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
