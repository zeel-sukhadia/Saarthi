import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { RevealText, Rise } from '@/components/ui/RevealText'
import { EASE_OUT, cn } from '@/lib/utils'

/*
 * Four flags, never a rejection. Pick a flag on the left; the right side shows the flag card the call
 * taker would see for it, with the words and the seconds behind every reason. It steps through the four
 * on its own until someone picks one.
 */

function Ts({ children }: { children: ReactNode }) {
  return <span className="shrink-0 rounded-md border border-ink/15 bg-paper px-1.5 py-px font-mono text-[11px] tabular-nums text-ink-2">{children}</span>
}

type Flag = {
  id: string
  name: string
  when: string
  /** Tailwind classes for the picker row when active, and for the card's accent. */
  active: string
  dot: string
  caller: { text: string; lang: string; code: string }
  verdict: string
  why: { text: ReactNode; t?: string }[]
  next: { label: string; text: ReactNode }
}

const FLAGS: Flag[] = [
  {
    id: 'emergency',
    name: 'Emergency',
    when: 'Any danger signal, or not sure yet',
    active: 'bg-siren text-paper',
    dot: 'bg-siren',
    caller: { text: 'Ek aadmi saans nahi le raha theek se… do log road pe pade hain', lang: 'hi-Latn', code: 'Hinglish' },
    verdict: 'Emergency · dispatch an ambulance',
    why: [
      { text: <>Critical words: &ldquo;saans nahi le raha&rdquo;, &ldquo;accident&rdquo;</>, t: '0:08' },
      { text: <>&ldquo;do log road pe pade hain&rdquo; · 2 patients</>, t: '0:14' },
      { text: 'Number has prank history: dispatch anyway' },
    ],
    next: { label: 'Ask next', text: <>&ldquo;Kya kisi ka bahut khoon beh raha hai?&rdquo;</> },
  },
  {
    id: 'non-emergency',
    name: 'Non-emergency',
    when: 'Clear other intent and no danger signals',
    active: 'bg-marigold text-ink',
    dot: 'bg-marigold',
    caller: { text: 'जिला अस्पताल का OPD टाइमिंग क्या है? कल सुबह दिखाना है, इमरजेंसी नहीं है।', lang: 'hi', code: 'हिंदी' },
    verdict: 'Non-emergency · redirect',
    why: [
      { text: <>Caller intent: information request (&ldquo;OPD टाइमिंग क्या है&rdquo;)</>, t: '0:03' },
      { text: <>Caller says &ldquo;इमरजेंसी नहीं है&rdquo;</>, t: '0:08' },
      { text: 'No danger words heard' },
    ],
    next: { label: 'Suggested', text: 'Transfer to the 104 health helpline' },
  },
  {
    id: 'verify',
    name: 'Verify',
    when: 'The story keeps changing, or the line is silent',
    active: 'bg-verify text-ink',
    dot: 'bg-verify',
    caller: { text: 'Sector 5 mein… nahi nahi, station ke paas… mall ke paas hai actually', lang: 'hi-Latn', code: 'Hinglish' },
    verdict: 'Verify · look closer before deciding',
    why: [
      { text: 'Location changed 3 times (Sector 5 → station → mall)', t: '0:35' },
      { text: 'Laughter in the background', t: '0:42' },
      { text: 'Number has 4 earlier prank calls (counts for 3 at most)' },
    ],
    next: { label: 'Shown', text: 'What doesn’t add up, and when it was said · still unclear? Dispatch anyway.' },
  },
  {
    id: 'linked',
    name: 'Linked',
    when: 'A follow-up about an incident that is already open',
    active: 'bg-linked text-paper',
    dot: 'bg-linked',
    caller: { text: 'Maine abhi accident ke liye call kiya tha, ambulance kahan hai?', lang: 'hi-Latn', code: 'Hinglish' },
    verdict: 'Linked · follow-up on incident #108-4821',
    why: [
      { text: 'Same number as the call at 9:42 pm', t: '0:03' },
      { text: 'Ambulance KA-01-G-1234 · en route · ETA 4 min' },
      { text: <>New fact added: &ldquo;ab woh hosh mein aa gaya hai&rdquo; (now conscious)</>, t: '0:09' },
    ],
    next: { label: 'Tell the caller', text: 'The ambulance is 4 minutes away' },
  },
]

const RULES = [
  'Every call starts as an emergency.',
  'It never steps down from red on its own; the call taker must confirm.',
  'A child, a crying or a confused caller lowers suspicion. It never raises it.',
  'A confirmed prank goes on a 24-hour watchlist, never a permanent block.',
]

export function Flags() {
  const ref = useRef<HTMLElement>(null)
  const inView = useInView(ref, { margin: '-30% 0px -30% 0px' })
  const reduce = useReducedMotion()
  const [i, setI] = useState(0)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (!inView || touched || reduce) return
    const id = window.setInterval(() => setI((n) => (n + 1) % FLAGS.length), 4200)
    return () => window.clearInterval(id)
  }, [inView, touched, reduce])

  const f = FLAGS[i]
  const pick = (n: number) => {
    setI(n)
    setTouched(true)
  }

  return (
    <section id="flags" ref={ref} className="bg-ink py-28 text-paper" aria-labelledby="flags-title">
      <div className="mx-auto max-w-[1320px] px-6">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
          <div id="flags-title">
            <RevealText className="text-[clamp(44px,6.2vw,96px)]" lines={[{ text: 'Four flags.' }, { text: 'Never a rejection.', italic: true }]} />
          </div>
          <Rise className="max-w-[440px] text-[18px] leading-[1.55] text-paper/70">
            Saarthi only suggests. The call taker decides, and every flag shows the exact words and the second behind it.
          </Rise>
        </div>

        <div className="mt-16 grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
          <div role="tablist" aria-label="Call flags" aria-orientation="vertical" className="flex flex-col">
            {FLAGS.map((flag, n) => {
              const on = n === i
              return (
                <button
                  key={flag.id}
                  role="tab"
                  type="button"
                  id={`flag-tab-${flag.id}`}
                  aria-selected={on}
                  aria-controls="flag-panel"
                  onClick={() => pick(n)}
                  className={cn(
                    'group flex items-center gap-5 border-t border-paper/15 px-4 py-6 text-left transition-colors duration-300 last:border-b focus-visible:outline-marigold',
                    on ? flag.active : 'hover:bg-paper/[0.06]',
                  )}
                >
                  <span className="w-7 font-mono text-[12px] tabular-nums opacity-60">{String(n + 1).padStart(2, '0')}</span>
                  <span className={cn('size-3.5 shrink-0 rounded-full border-2', on ? 'border-current bg-current' : `border-transparent ${flag.dot}`)} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="display block text-[clamp(28px,3.2vw,44px)]">{flag.name}</span>
                    <span className={cn('mt-1 block text-[15px]', on ? 'opacity-85' : 'text-paper/55')}>{flag.when}</span>
                  </span>
                </button>
              )
            })}
          </div>

          <div id="flag-panel" role="tabpanel" aria-labelledby={`flag-tab-${f.id}`} className="min-h-[430px] rounded-[26px] bg-paper p-6 text-ink md:p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={f.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.4, ease: EASE_OUT }}
              >
                <p className="eyebrow flex items-center gap-2 text-ink-3">
                  Caller <span lang={f.caller.lang} className="indic rounded bg-ink px-1.5 py-px text-[11px] normal-case leading-[1.5] tracking-normal text-paper">{f.caller.code}</span>
                </p>
                <p lang={f.caller.lang} className="indic mt-2 text-[clamp(20px,2vw,26px)] font-medium leading-[1.45]">
                  &ldquo;{f.caller.text}&rdquo;
                </p>

                <div className="mt-6 flex items-center gap-3 rounded-[14px] border-[1.5px] border-ink px-4 py-3">
                  <span className={cn('size-3.5 shrink-0 rounded-full border-[1.5px] border-ink', f.dot)} aria-hidden="true" />
                  <p className="text-[17px] font-semibold">{f.verdict}</p>
                </div>

                <p className="eyebrow mt-6 text-ink-3">Why</p>
                <ul className="mt-1">
                  {f.why.map((w, n) => (
                    <li key={n} className="rule flex items-center justify-between gap-4 py-2.5 text-[15.5px]">
                      <span className="indic leading-[1.5]" style={{ fontFamily: 'var(--font-sans)' }}>
                        {w.text}
                      </span>
                      {w.t && <Ts>{w.t}</Ts>}
                    </li>
                  ))}
                </ul>

                <div className="mt-5 rounded-[14px] bg-paper-2 px-4 py-3">
                  <p className="eyebrow text-ink-3">{f.next.label}</p>
                  <p className="mt-0.5 text-[16.5px] font-semibold">{f.next.text}</p>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <Rise className="mt-20 grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <p className="display text-[clamp(30px,3.6vw,52px)] leading-[1.04]">
            Saarthi never calls a caller fake. <span className="it">Doubt leads to a question, never to a denial.</span>
          </p>
          <ul className="text-[16px] text-paper/80">
            {RULES.map((r, n) => (
              <li key={r} className="flex gap-4 border-t border-paper/15 py-3 last:border-b">
                <span className="font-mono text-[12px] tabular-nums text-marigold">{String(n + 1).padStart(2, '0')}</span>
                {r}
              </li>
            ))}
          </ul>
        </Rise>
      </div>
    </section>
  )
}
