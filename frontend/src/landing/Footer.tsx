import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { Link } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { EASE_OUT } from '@/lib/utils'

/*
 * The footer. The name is set as large as the page allows and changes script every couple of seconds:
 * the same word, the way each caller would read it.
 */

const NAMES = [
  { t: 'Saarthi', lang: 'en' },
  { t: 'सारथी', lang: 'hi' },
  { t: 'సారథి', lang: 'te' },
  { t: 'சாரதி', lang: 'ta' },
  { t: 'ಸಾರಥಿ', lang: 'kn' },
  { t: 'সারথি', lang: 'bn' },
]

const COLUMNS = [
  { h: 'Try it', links: [{ t: 'Demo calls', to: '/demo' }, { t: 'Call taker console', to: '/console' }] },
  { h: 'On this page', links: [{ t: 'The first 3 minutes', to: '/#minutes' }, { t: 'Four flags', to: '/#flags' }, { t: 'Languages', to: '/#languages' }, { t: 'Safety', to: '/#promise' }] },
  {
    h: 'Sources',
    links: [
      { t: 'CAG audit, Karnataka 108', href: 'https://cag.gov.in/webroot/uploads/download_audit_report/2020/5.Chapter%20II-05fd1cdd9ce5711.66448512.pdf' },
      { t: 'National Ambulance guidelines', href: 'https://nhm.gov.in/New-Update-2025-26/NAS-Guidline/NAS-guidline-June-2026.pdf' },
    ],
  },
]

// One heartbeat, 300 units wide: flat, a small bump, the sharp spike, a rounder bump, flat again.
const BEAT = 'h90 q8 -9 16 0 h14 l6 6 l9 -46 l9 58 l7 -18 h16 q12 -16 24 0 h109'
const TRACE = `M0 50 ${Array.from({ length: 4 }, () => BEAT).join(' ')}`

/** A heartbeat trace across the page. A bright pulse travels along a faint line; it stands still when not `running`. */
function Lifeline({ running }: { running: boolean }) {
  return (
    <div className="mt-10 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]" aria-hidden="true">
      <svg viewBox="0 0 1200 80" preserveAspectRatio="none" className="block h-[clamp(44px,6vw,84px)] w-full" fill="none">
        <path d={TRACE} stroke="var(--color-ink)" strokeOpacity="0.14" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path
          d={TRACE}
          pathLength={1}
          stroke="var(--color-siren)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className={running ? 'lifeline-pulse' : 'lifeline-pulse paused'}
        />
      </svg>
    </div>
  )
}

export function Footer() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref)
  const reduce = useReducedMotion()
  const [i, setI] = useState(0)

  useEffect(() => {
    if (!inView || reduce) return
    const id = window.setInterval(() => setI((n) => (n + 1) % NAMES.length), 2200)
    return () => window.clearInterval(id)
  }, [inView, reduce])

  const name = NAMES[i]

  return (
    <footer className="overflow-hidden border-t border-ink/12 bg-paper pt-16" aria-label="Footer">
      <div className="mx-auto grid max-w-[1320px] gap-10 px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-[340px] text-[15px] leading-[1.55] text-ink-2">
            A silent copilot for India&rsquo;s 108 desk. A hackathon prototype: every demo call is scripted and every number on this page is sourced.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.h}>
            <p className="eyebrow text-ink-3">{col.h}</p>
            <ul className="mt-4 space-y-2 text-[15px]">
              {col.links.map((l) => (
                <li key={l.t}>
                  {'to' in l ? (
                    <Link to={l.to} className="rounded text-ink-2 underline-offset-4 hover:text-ink hover:underline">
                      {l.t}
                    </Link>
                  ) : (
                    <a href={l.href} target="_blank" rel="noreferrer" className="rounded text-ink-2 underline-offset-4 hover:text-ink hover:underline">
                      {l.t}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mx-auto mt-14 flex max-w-[1320px] flex-wrap items-center justify-between gap-3 border-t border-ink/12 px-6 pt-5 font-mono text-[11.5px] tracking-[0.06em] text-ink-3">
        <span>SAARTHI · THE ONE WHO GUIDES</span>
        <span>DEMO DATA ONLY · NOT CONNECTED TO ANY REAL 108 CENTRE</span>
      </div>

      {/* The lifeline: a heartbeat running across the page, above the name. */}
      <Lifeline running={inView && !reduce} />

      {/* The name sits in the middle of a box with room below it, so that the parts of Indian scripts
          that hang under the line (as in సారథి and சாரதி) are not cut off at the bottom of the page. */}
      <div ref={ref} className="relative mx-auto h-[36vw] max-w-[1500px] px-4" aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={name.t}
            lang={name.lang}
            className="display absolute inset-x-4 bottom-[6.5vw] whitespace-nowrap text-center text-[23vw] leading-[1.25] tracking-[-0.04em]"
            style={{ fontFamily: 'var(--font-display)' }}
            initial={{ y: '18%', opacity: 0, filter: 'blur(10px)' }}
            animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
            exit={{ y: '-12%', opacity: 0, filter: 'blur(10px)' }}
            transition={{ duration: 0.55, ease: EASE_OUT }}
          >
            {name.t}
          </motion.p>
        </AnimatePresence>
      </div>
    </footer>
  )
}
