import { useRef, type ReactNode } from 'react'
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react'
import { AlertTriangle, Check, Headset, Phone, X } from 'lucide-react'
import { LogoMark } from '@/components/brand/Logo'
import { AmbulanceTopIcon } from '@/components/city/Vehicles'
import { RevealText } from '@/components/ui/RevealText'
import { useNarrow } from '@/lib/hooks'
import { cn, clamp } from '@/lib/utils'

/*
 * "The first three minutes": one card per moment of Call A, dealt onto a sticky stage as you scroll.
 * Each card rises from below, tilted back and blurred, and settles flat. The card it covers lifts,
 * tilts a little and dims. Under reduced motion the cards are a simple list.
 */

function Ts({ children, tone = 'light' }: { children: ReactNode; tone?: 'light' | 'dark' }) {
  return (
    <span
      className={cn(
        'rounded-md border px-1.5 py-px font-mono text-[11px] tabular-nums',
        tone === 'light' ? 'border-ink/15 bg-paper text-ink-2' : 'border-paper/20 bg-paper/10 text-paper/80',
      )}
    >
      {children}
    </span>
  )
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-[22px] border-[1.6px] border-ink bg-paper p-5 md:p-6', className)}>{children}</div>
}

const VisualListen = (
  <Panel className="flex h-full flex-col items-center justify-center gap-5">
    <div className="flex w-full items-center justify-between gap-3">
      <div className="flex flex-col items-center gap-2">
        <span className="grid size-14 place-items-center rounded-2xl border-[1.6px] border-ink bg-marigold">
          <Phone className="size-6" aria-hidden="true" />
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Caller</span>
      </div>
      <div className="relative h-[3px] flex-1 rounded-full bg-ink">
        <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] text-ink-3">direct voice line</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <span className="grid size-14 place-items-center rounded-2xl border-[1.6px] border-ink bg-paper-2">
          <Headset className="size-6" aria-hidden="true" />
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Call taker</span>
      </div>
    </div>
    <div className="h-10 w-[3px] border-l-[3px] border-dashed border-ink/40" />
    <div className="flex items-center gap-3 rounded-2xl border-[1.6px] border-ink bg-paper-2 py-2.5 pl-2.5 pr-4">
      <LogoMark className="size-10" />
      <div>
        <p className="text-[15px] font-semibold leading-tight">Saarthi</p>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Copy of the audio · text only</p>
      </div>
    </div>
    <p className="text-center text-[14px] text-ink-2">It hears a copy of the call. If Saarthi stops, the call carries on.</p>
  </Panel>
)

const VisualHear = (
  <Panel className="flex h-full flex-col gap-3">
    <div className="flex items-center gap-2 self-start rounded-full bg-siren px-3 py-1.5 text-[13px] font-semibold text-paper">
      <AlertTriangle className="size-4" aria-hidden="true" /> Critical: &ldquo;saans nahi le raha&rdquo; <Ts tone="dark">0:08</Ts>
    </div>
    {[
      { t: '0:03', who: 'Caller', body: <>Bhaiya jaldi aao, <b className="rounded bg-siren-tint px-1 text-siren">accident</b> ho gaya hai!</> },
      { t: '0:08', who: 'Caller', body: <>Ek aadmi <b className="rounded bg-siren-tint px-1 text-siren">saans nahi le raha</b> theek se</> },
      { t: '0:14', who: 'Caller', body: <>Do log hain, dono road pe pade hain</> },
    ].map((l) => (
      <div key={l.t} className="grid grid-cols-[44px_1fr] gap-2 text-[15px] leading-snug">
        <Ts>{l.t}</Ts>
        <div>
          <span className="mr-2 font-mono text-[11px] uppercase tracking-[0.1em] text-siren">{l.who}</span>
          {l.body}
        </div>
      </div>
    ))}
  </Panel>
)

const VisualForm = (
  <Panel className="flex h-full flex-col">
    <div className="flex items-center justify-between">
      <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Dispatch form</span>
      <span className="rounded-full bg-calm/15 px-2.5 py-0.5 text-[12px] font-semibold text-calm">80% filled · 0 keys typed</span>
    </div>
    <dl className="mt-3 divide-y divide-ink/10 text-[15px]">
      {[
        { k: 'Category', v: 'Road traffic injury', t: '0:03' },
        { k: 'Triage', v: <span className="font-semibold text-siren">Life-threatening</span>, t: '0:08' },
        { k: 'Patients', v: '2 · adults', t: '0:14' },
        {
          k: 'Landmark',
          v: (
            <span>
              Opp.{' '}
              <span className="border-b-2 border-dashed border-marigold bg-marigold-tint px-0.5" title="Speech-to-text confidence 0.58">
                Ghanta Ghar
              </span>{' '}
              <span className="font-mono text-[11px] text-ink-3">0.58</span>
            </span>
          ),
          t: '0:19',
        },
      ].map((r) => (
        <div key={r.k} className="flex items-center justify-between gap-3 py-2.5">
          <dt className="text-ink-3">{r.k}</dt>
          <dd className="flex items-center gap-2 text-right">
            {r.v} <Ts>{r.t}</Ts>
          </dd>
        </div>
      ))}
    </dl>
    <p className="mt-auto pt-2 text-[13px] text-ink-3">Every field links back to the words it came from.</p>
  </Panel>
)

const VisualAsk = (
  <Panel className="flex h-full flex-col gap-4">
    <div className="rounded-2xl border-2 border-ink bg-marigold-tint p-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Ask next</p>
      <p className="display mt-1 text-[28px] text-ink">&ldquo;Kya koi behosh hai?&rdquo;</p>
      <p className="text-[14px] text-ink-2">Is anyone unconscious?</p>
    </div>
    <ul className="space-y-1.5 text-[15px]">
      {[
        { ok: true, t: 'Exact location', v: 'MG Road flyover' },
        { ok: true, t: 'Number of patients', v: '2' },
        { ok: false, t: 'Conscious?' },
        { ok: false, t: 'Breathing normally?' },
        { ok: false, t: 'Heavy bleeding?' },
      ].map((c) => (
        <li key={c.t} className="flex items-center gap-2.5">
          <span className={cn('grid size-5 place-items-center rounded-md', c.ok ? 'bg-calm text-paper' : 'border-[1.6px] border-siren text-siren')}>
            {c.ok ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : <X className="size-3" strokeWidth={3} aria-hidden="true" />}
          </span>
          <span className={c.ok ? 'text-ink-2 line-through decoration-ink/30' : 'font-medium text-ink'}>{c.t}</span>
          {c.v && <span className="ml-auto text-[13px] text-ink-3">{c.v}</span>}
        </li>
      ))}
    </ul>
  </Panel>
)

const VisualDispatch = (
  <div className="flex h-full flex-col gap-4">
    <div className="rounded-[22px] border-[1.6px] border-siren bg-siren/15 p-5">
      <p className="flex items-center gap-2 text-[17px] font-semibold text-paper">
        <span className="size-3 rounded-full bg-siren" aria-hidden="true" /> Emergency · dispatch now
      </p>
      <ul className="mt-2 space-y-1 text-[14px] text-paper/80">
        <li className="flex items-center justify-between gap-2">Critical words: saans nahi, accident <Ts tone="dark">0:08</Ts></li>
        <li className="flex items-center justify-between gap-2">1 unconscious, breathing slow <Ts tone="dark">0:31</Ts></li>
        <li className="flex items-center justify-between gap-2">Suspicion score 0 of 5 <Ts tone="dark">live</Ts></li>
      </ul>
    </div>
    <div className="flex flex-1 flex-col justify-center rounded-[22px] border-[1.6px] border-paper/20 bg-paper/5 p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-paper/50">Brief sent to crew and doctor</p>
      <p className="mt-1 text-[18px] font-semibold text-paper">KA-01-G-1234 · en route</p>
      <div className="relative mt-5 h-8" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-paper/15" />
        <div className="absolute left-0 top-1/2 h-[3px] w-[42%] -translate-y-1/2 rounded-full bg-siren" />
        <AmbulanceTopIcon className="absolute left-[42%] top-1/2 h-7 -translate-x-1/2 -translate-y-1/2" />
        <span className="absolute right-0 top-1/2 size-3.5 -translate-y-1/2 rounded-full border-[3px] border-paper bg-siren" />
      </div>
      <div className="mt-2 flex justify-between font-mono text-[11px] uppercase tracking-[0.12em] text-paper/50">
        <span>District Hospital</span>
        <span className="text-marigold">ETA 8 min</span>
        <span>Opp. Ghanta Ghar</span>
      </div>
    </div>
  </div>
)

const CARDS = [
  {
    t: '0:00',
    title: 'It joins the call silently.',
    body: '108 rules say a human must answer. Saarthi never speaks to the caller. It listens beside the call taker and works only on their screen.',
    bg: 'bg-sand',
    visual: VisualListen,
  },
  {
    t: '0:08',
    title: 'It hears what matters.',
    body: 'Hindi, Telugu, Tamil, English, and the mix of them people really speak, through traffic and tears. Danger words like “saans nahi” light up the moment they are said.',
    bg: 'bg-paper-2',
    visual: VisualHear,
  },
  {
    t: '0:19',
    title: 'The form fills itself.',
    body: 'Category, triage, patients and the spoken landmark land in the form the centre already uses. Words it isn’t sure about stay highlighted until confirmed.',
    bg: 'bg-marigold-tint',
    visual: VisualForm,
  },
  {
    t: '0:27',
    title: 'It asks what’s missing.',
    body: 'One question at a time, life-threatening first, in the caller’s own language. Once something is answered, it is never asked again.',
    bg: 'bg-paper',
    visual: VisualAsk,
  },
  {
    t: '0:38',
    title: 'Dispatch, with the proof attached.',
    body: 'The call taker decides. Saarthi hands the crew and the doctor a one-screen brief, and every reason carries the second it was heard.',
    bg: 'bg-night text-paper',
    visual: VisualDispatch,
    dark: true,
  },
]

function CardInner({ card, index }: { card: (typeof CARDS)[number]; index: number }) {
  return (
    <div
      className={cn(
        'grid h-full gap-6 rounded-[32px] border-[1.6px] border-ink p-6 shadow-[0_30px_60px_-40px_rgba(22,19,15,0.55)] md:grid-cols-[1fr_1.05fr] md:gap-10 md:p-10',
        card.bg,
      )}
    >
      <div className="flex flex-col">
        <div className="flex items-center gap-3">
          <span className={cn('font-mono text-[13px] tabular-nums', card.dark ? 'text-marigold' : 'text-siren')}>{card.t}</span>
          <span className={cn('h-px flex-1', card.dark ? 'bg-paper/20' : 'bg-ink/15')} />
          <span className={cn('font-mono text-[11px] tracking-[0.12em]', card.dark ? 'text-paper/50' : 'text-ink-3')}>
            {String(index + 1).padStart(2, '0')} / {String(CARDS.length).padStart(2, '0')}
          </span>
        </div>
        <h3 className="display mt-6 text-[clamp(34px,4vw,56px)]">{card.title}</h3>
        <p className={cn('mt-5 max-w-[420px] text-[17px] leading-[1.55]', card.dark ? 'text-paper/75' : 'text-ink-2')}>{card.body}</p>
      </div>
      <div className="min-h-[260px]">{card.visual}</div>
    </div>
  )
}

function DeckCard({ card, index, t }: { card: (typeof CARDS)[number]; index: number; t: MotionValue<number> }) {
  const enter = useTransform(t, (v) => (index === 0 ? 1 : clamp(v - (index - 1))))
  const cover = useTransform(t, (v) => clamp(v - index))
  const y = useTransform([enter, cover], ([e, c]: number[]) => `${(1 - e) * 108 - c * 5}svh`)
  const rotateX = useTransform([enter, cover], ([e, c]: number[]) => -30 * (1 - e) + 5 * c)
  const scale = useTransform([enter, cover], ([e, c]: number[]) => 0.9 + 0.1 * e - 0.05 * c)
  const filter = useTransform([enter, cover], ([e, c]: number[]) => `blur(${(1 - e) * 12}px) brightness(${1 - 0.15 * c})`)
  return (
    <motion.div
      className="absolute inset-0"
      style={{ y, rotateX, scale, filter, zIndex: index, transformOrigin: '50% 100%' }}
      aria-hidden={false}
    >
      <CardInner card={card} index={index} />
    </motion.div>
  )
}

export function FirstThreeMinutes() {
  const ref = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  // Below 768px a full card doesn't fit in one screen height, so the cards become a plain list.
  const narrow = useNarrow(768)
  const reduce = reducedMotion || narrow
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const smooth = useSpring(scrollYProgress, { stiffness: 380, damping: 48, mass: 0.35 })
  const t = useTransform(smooth, (p) => p * (CARDS.length - 0.6))

  const heading = (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <RevealText className="text-[clamp(40px,5.4vw,76px)]" lines={[{ text: 'The first' }, { text: 'three minutes.', italic: true }]} />
      <p className="max-w-[380px] text-[17px] text-ink-2">
        One real call from our demo, Call A: a road accident in Hinglish. Watch what the call taker sees, second by second.
      </p>
    </div>
  )

  if (reduce) {
    return (
      <section id="minutes" className="mx-auto max-w-[1180px] px-6 py-28" aria-label="The first three minutes">
        {heading}
        <div className="mt-12 space-y-6">
          {CARDS.map((c, i) => (
            <CardInner key={c.t} card={c} index={i} />
          ))}
        </div>
      </section>
    )
  }

  return (
    <section id="minutes" ref={ref} className="relative" style={{ height: `${CARDS.length * 100}svh` }} aria-label="The first three minutes">
      <div className="sticky top-0 flex h-svh flex-col overflow-hidden px-6 pb-8 pt-28">
        <div className="mx-auto w-full max-w-[1180px]">{heading}</div>
        <div className="relative mx-auto mt-8 w-full max-w-[1120px] flex-1" style={{ perspective: 1800 }}>
          {CARDS.map((c, i) => (
            <DeckCard key={c.t} card={c} index={i} t={t} />
          ))}
        </div>
      </div>
    </section>
  )
}
