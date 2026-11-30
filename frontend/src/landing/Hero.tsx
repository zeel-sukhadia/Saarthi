import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useInView, useReducedMotion } from 'motion/react'
import { CityStage, type StageRect } from '@/components/city/CityStage'
import { CtaButton } from '@/components/ui/CtaButton'
import { RevealText, Rise } from '@/components/ui/RevealText'
import { useNarrow } from '@/lib/hooks'
import { scrollToId } from '@/lib/smooth-scroll'
import { BEATS, CALL_CLOCK, HERO_CALLS } from './calls'
import { CallConsole } from './CallConsole'

/*
 * The hero is the product at work. A city, seen from above. A call comes in from somewhere in it, in the
 * caller's own language. Saarthi's console fills in beside it, the call taker dispatches, and the nearest
 * ambulance drives there through the streets. Then the next call, in another language.
 */

const clampInt = (v: number, max: number) => Math.max(0, Math.min(max, Math.floor(v)))

export function Hero() {
  const ref = useRef<HTMLElement>(null)
  const inView = useInView(ref, { margin: '0px 0px -20% 0px' })
  const reduce = useReducedMotion()
  const narrow = useNarrow(1024)

  const [n, setN] = useState(0)
  const [t, setT] = useState(0)
  const [arrived, setArrived] = useState(false)
  const [blocks, setBlocks] = useState<number | null>(null)

  useEffect(() => {
    if (!inView || reduce) return
    // Advance by real elapsed time, so the story keeps its pace even when the browser slows timers down.
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const dt = Math.min(1.2, (now - last) / 1000)
      last = now
      setT((s) => s + dt)
    }, 100)
    return () => window.clearInterval(id)
  }, [inView, reduce])

  useEffect(() => {
    if (t < BEATS.end) return
    setN((k) => (k + 1) % HERO_CALLS.length)
    setT(0)
    setArrived(false)
    setBlocks(null)
  }, [t])

  // Under reduced motion the first call is shown finished, and nothing loops.
  const now = reduce ? BEATS.end - 0.1 : t
  const call = HERO_CALLS[reduce ? 0 : n]
  // (where each call sits on the map is worked out further down, once the layout is measured)
  const heard = clampInt((now - BEATS.speakFrom) / BEATS.perPiece + 1, call.said.length)
  const filled = clampInt((now - BEATS.fieldsFrom) / BEATS.perField + 1, call.fields.length)
  const askOn = now >= BEATS.askAt
  const dispatched = now >= BEATS.dispatchAt
  const clock = Math.min(38, now * CALL_CLOCK)

  // On wide screens the copy and the console card lie over the map. Measure where they are, so that
  // every call is placed on open map and its bubble is never tucked behind the card.
  const stageRef = useRef<HTMLDivElement>(null)
  const copyRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{ w: number; h: number; copy: StageRect; card: StageRect } | null>(null)
  useLayoutEffect(() => {
    if (narrow) {
      setLayout(null)
      return
    }
    const measure = () => {
      const stage = stageRef.current?.getBoundingClientRect()
      const copy = copyRef.current?.getBoundingClientRect()
      const card = cardRef.current?.getBoundingClientRect()
      if (!stage || !copy || !card || stage.width === 0) return
      const within = (r: DOMRect): StageRect => ({
        left: Math.round(r.left - stage.left),
        top: Math.round(r.top - stage.top),
        right: Math.round(r.right - stage.left),
        bottom: Math.round(r.bottom - stage.top),
      })
      const next = { w: Math.round(stage.width), h: Math.round(stage.height), copy: within(copy), card: within(card) }
      setLayout((prev) => {
        // The card grows by a line now and then as a call plays. Keep its tallest size, so the calls
        // on the map stay where they are instead of shifting in the middle of a dispatch.
        if (prev && prev.w === next.w && prev.h === next.h) {
          next.card.bottom = Math.max(prev.card.bottom, next.card.bottom)
          next.copy.bottom = Math.max(prev.copy.bottom, next.copy.bottom)
        }
        return prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    for (const el of [stageRef.current, copyRef.current, cardRef.current]) if (el) ro.observe(el)
    return () => ro.disconnect()
  }, [narrow])

  const avoid = useMemo(() => (layout ? [layout.card, layout.copy] : []), [layout])

  // Open spots on the map, one per call: between the copy and the card, under the card, and beside it.
  const spots = useMemo(() => {
    if (!layout) return null
    const { w, h, copy, card } = layout
    const gap = card.left - copy.right
    const under = h - card.bottom
    const beside = w - card.right
    const cardWidth = card.right - card.left
    const open: { x: number; y: number }[] = []
    if (gap >= 200) open.push({ x: copy.right + gap * 0.5, y: h * 0.38 })
    if (under >= 170) open.push({ x: card.left + cardWidth * 0.3, y: card.bottom + under * 0.72 })
    if (gap >= 200) open.push({ x: copy.right + gap * 0.42, y: h * 0.68 })
    if (beside >= 300) open.push({ x: card.right + beside * 0.5, y: h * 0.46 })
    if (under >= 170) open.push({ x: card.left + cardWidth * 0.82, y: card.bottom + under * 0.6 })
    if (gap >= 200) open.push({ x: copy.right + gap * 0.6, y: h * 0.9 })
    if (open.length === 0) return null
    return HERO_CALLS.map((_, k) => {
      const p = open[k % open.length]
      return { x: p.x / w, y: p.y / h }
    })
  }, [layout])
  const placeOf = (k: number) => (narrow ? HERO_CALLS[k].atNarrow : (spots?.[k] ?? HERO_CALLS[k].at))
  const callIndex = reduce ? 0 : n

  const landmarks = useMemo(
    () => [
      ...HERO_CALLS.map((c, k) => ({ name: c.landmark, at: placeOf(k) })),
      { name: 'District Hospital', at: narrow ? { x: 0.8, y: 0.3 } : { x: 0.92, y: 0.93 } },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [narrow, spots],
  )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const incident = useMemo(() => ({ key: call.id, at: placeOf(callIndex) }), [call, callIndex, narrow, spots])

  const bubble = (
    <div className="w-max max-w-[min(280px,70vw)] rounded-[18px] border-[1.5px] border-ink bg-paper px-3.5 py-2.5 shadow-[0_14px_28px_-16px_rgba(20,22,27,0.6)]">
      <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-3">
        <span className="size-1.5 rounded-full bg-siren" aria-hidden="true" /> Caller · {call.code}
      </p>
      <p lang={call.lang} className="indic mt-0.5 text-[16.5px] font-medium leading-[1.5]">
        {heard === 0 && <span className="text-ink-3">…</span>}
        {call.said.slice(0, heard).map((s, i) => (
          <span key={i} className={s.hot ? 'font-bold text-siren' : undefined}>
            {s.t}
          </span>
        ))}
        {heard < call.said.length && <span className="caret ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.15em] bg-ink" aria-hidden="true" />}
      </p>
    </div>
  )

  return (
    <section ref={ref} className="relative isolate overflow-hidden" aria-labelledby="hero-title">
      {/* the copy */}
      <div className="pointer-events-none relative z-10 mx-auto max-w-[1320px] px-6 pb-10 pt-[124px] lg:min-h-[max(100svh,860px)] lg:pb-24 lg:pt-[150px]">
        <div ref={copyRef} className="pointer-events-auto max-w-[580px]">
          <Rise immediate>
            <p className="eyebrow text-ink-2">
              <span className="text-siren">108</span> · Emergency call copilot
            </p>
          </Rise>
          <div id="hero-title">
            <RevealText
              as="h1"
              immediate
              delay={0.08}
              className="mt-5 text-[clamp(56px,7.4vw,116px)]"
              lines={[{ text: 'They panic.' }, { text: 'Saarthi listens.', italic: true }]}
            />
          </div>
          <Rise immediate delay={0.4} className="mt-6 max-w-[500px] text-[18px] leading-[1.5] text-ink-2">
            A silent copilot for India&rsquo;s 108 ambulance call takers. It turns a frightened call, in whatever language it comes, into a
            complete dispatch form while the caller is still talking. It never turns a real caller away.
          </Rise>
          <Rise immediate delay={0.52} className="mt-8 flex flex-wrap items-center gap-3">
            <CtaButton to="/demo" hoverLabel="Pick a demo call">
              Try a live call
            </CtaButton>
            <CtaButton variant="ghost" href="#minutes" onClick={() => scrollToId('#minutes')} hoverLabel="Scroll the story">
              See the first 3 minutes
            </CtaButton>
          </Rise>
          <Rise immediate delay={0.64}>
            <dl className="mt-10 max-w-[500px] text-[14.5px]">
              {[
                { k: 'Languages', v: 'हिंदी · English · తెలుగు · தமிழ் · ಕನ್ನಡ · বাংলা', indic: true },
                { k: 'Answers the call', v: 'A human, always' },
                { k: 'Turns a caller away', v: 'Never' },
              ].map((r) => (
                <div key={r.k} className="rule flex items-center justify-between gap-4 py-2.5">
                  <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-3">{r.k}</dt>
                  <dd className={r.indic ? 'indic text-right text-[15px] font-medium leading-[1.5]' : 'text-right font-medium'}>{r.v}</dd>
                </div>
              ))}
            </dl>
          </Rise>
        </div>
      </div>

      {/* the city */}
      <div ref={stageRef} className="relative z-0 h-[470px] lg:absolute lg:inset-0 lg:h-auto">
        <CityStage
          className="absolute inset-0"
          incident={incident}
          dispatched={dispatched}
          onRoute={setBlocks}
          onArrive={() => setArrived(true)}
          bubble={bubble}
          landmarks={landmarks}
          avoid={avoid}
        />
        {/* keeps the copy on clean paper, and the navbar readable */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden lg:block"
          style={{ background: 'linear-gradient(90deg, var(--color-paper) 0%, var(--color-paper) 27%, rgba(251,246,236,0) 50%)' }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-paper to-transparent" />
      </div>

      {/* Saarthi's console */}
      <div ref={cardRef} className="relative z-10 -mt-20 px-4 pb-12 lg:absolute lg:right-[max(24px,calc((100vw-1320px)/2+24px))] lg:top-[132px] lg:mt-0 lg:w-[380px] lg:p-0">
        <CallConsole
          call={call}
          heard={heard}
          filled={filled}
          askOn={askOn}
          dispatched={dispatched}
          arrived={arrived || (!!reduce && dispatched)}
          clock={clock}
          etaMin={blocks ? Math.max(3, Math.round(blocks * 0.7)) : null}
        />
        <p className="mt-3 text-center lg:text-right">
          <span className="rounded-full bg-paper px-2.5 py-1 font-mono text-[11px] tracking-[0.04em] text-ink-2">
            Scripted example calls · no real callers
          </span>
        </p>
      </div>
    </section>
  )
}
