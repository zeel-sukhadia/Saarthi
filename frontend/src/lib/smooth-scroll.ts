import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

let lenis: Lenis | null = null

/**
 * Starts Lenis smooth scrolling and drives it from GSAP's ticker, so ScrollTrigger
 * and Motion's useScroll both see the same scroll position. Skipped entirely when
 * the visitor prefers reduced motion. Returns a cleanup function.
 */
export function startSmoothScroll() {
  if (typeof window === 'undefined') return () => {}
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}

  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true })
  lenis.on('scroll', ScrollTrigger.update)
  const tick = (time: number) => lenis?.raf(time * 1000)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)

  return () => {
    gsap.ticker.remove(tick)
    lenis?.destroy()
    lenis = null
  }
}

/** Smoothly scrolls to an in-page anchor such as "#flags", with a fallback when Lenis is off. */
export function scrollToId(id: string) {
  const el = document.querySelector(id)
  if (!el) return
  if (lenis) lenis.scrollTo(el as HTMLElement, { offset: -80, duration: 1.4 })
  else el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
