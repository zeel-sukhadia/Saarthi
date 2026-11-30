import { motion } from 'motion/react'
import { RevealText, Rise } from '@/components/ui/RevealText'
import { EASE_OUT } from '@/lib/utils'

/*
 * "Listens. Never answers." The safety promises, with a line drawing of where Saarthi sits:
 * the voice call runs straight from caller to call taker, Saarthi hears a copy, and the only
 * thing it sends anywhere is text to the call taker's screen.
 */

const PROMISES = [
  {
    title: 'A human answers every call.',
    body: 'Saarthi sits beside the call taker, outside the audio path. It adds no delay, and if it stops, the call goes on.',
  },
  {
    title: 'It explains itself.',
    body: 'No bare scores. Every flag and every field carries the words and the second they came from. An alert nobody trusts is an alert nobody uses.',
  },
  {
    title: 'Audio stays in India.',
    body: 'Speech is transcribed by Gnani, an Indian speech company. Only the text of the call goes on to the language model.',
  },
]

const draw = (delay: number) => ({
  initial: { pathLength: 0 },
  whileInView: { pathLength: 1 },
  viewport: { once: true, margin: '0px 0px -20% 0px' },
  transition: { duration: 0.9, ease: EASE_OUT, delay },
})

function AudioPath() {
  const label = { fontFamily: 'var(--font-mono)', fontSize: 10.5, letterSpacing: '0.14em', fill: 'var(--color-ink-2)' } as const
  return (
    <svg viewBox="0 0 520 290" className="w-full" role="img" aria-label="Diagram: the voice call runs directly between caller and call taker. Saarthi hears a copy of the audio and sends only text to the call taker's screen. It has no line back to the caller.">
      {/* the call itself */}
      <motion.path d="M84 70 H436" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" {...draw(0)} />
      <text x="260" y="54" textAnchor="middle" {...label}>VOICE CALL · UNTOUCHED</text>

      <circle cx="60" cy="70" r="23" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth="2" />
      <circle cx="60" cy="70" r="7" fill="var(--color-siren)" />
      <text x="60" y="118" textAnchor="middle" {...label}>CALLER</text>

      <circle cx="460" cy="70" r="23" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth="2" />
      <circle cx="460" cy="70" r="7" fill="var(--color-ink)" />
      <text x="460" y="30" textAnchor="middle" {...label}>CALL TAKER</text>

      {/* the copy of the audio */}
      <motion.path d="M260 72 V168" stroke="var(--color-ink)" strokeWidth="2" strokeDasharray="5 6" {...draw(0.35)} />
      <text x="272" y="124" {...label}>COPY OF THE AUDIO</text>

      {/* Saarthi */}
      <rect x="184" y="170" width="152" height="58" rx="14" fill="var(--color-ink)" />
      <path d="M216 190.500 C216 187.800 207.500 187.600 207.500 191.700 C207.500 195.800 216 194.800 216 198.900 C216 203 207.500 202.800 207.500 200.100" fill="none" stroke="var(--color-paper)" strokeWidth="2.600" strokeLinecap="round" />
      <circle cx="216" cy="190.500" r="2.200" fill="var(--color-siren)" />
      <circle cx="207.500" cy="200.100" r="2.200" fill="var(--color-marigold)" />
      <text x="232" y="204" fontFamily="var(--font-display)" fontWeight="700" fontSize="19" letterSpacing="-0.02em" fill="var(--color-paper)">Saarthi</text>

      {/* text to the call taker's screen */}
      <motion.path d="M338 199 H460 V100" stroke="var(--color-calm)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" {...draw(0.7)} />
      <path d="M453 108 L460 96 L467 108" stroke="var(--color-calm)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <text x="399" y="218" textAnchor="middle" {...label}>TEXT ONLY</text>

      {/* no line back to the caller */}
      <path d="M182 199 H60 V100" stroke="var(--color-siren)" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" fill="none" opacity="0.55" />
      <g transform="translate(121 199)">
        <circle r="11" fill="var(--color-sand)" stroke="var(--color-siren)" strokeWidth="2" />
        <path d="M-4.500 -4.500 L4.500 4.500 M4.500 -4.500 L-4.500 4.500" stroke="var(--color-siren)" strokeWidth="2.200" strokeLinecap="round" />
      </g>
      <text x="121" y="232" textAnchor="middle" {...label}>NEVER SPEAKS</text>
      <text x="121" y="247" textAnchor="middle" {...label}>TO THE CALLER</text>
    </svg>
  )
}

export function Promise() {
  return (
    <section id="promise" className="bg-sand py-28" aria-labelledby="promise-title">
      <div className="mx-auto grid max-w-[1320px] gap-14 px-6 lg:grid-cols-2 lg:gap-20">
        <div>
          <Rise>
            <p className="eyebrow text-ink-3">Where Saarthi sits</p>
          </Rise>
          <div id="promise-title">
            <RevealText className="mt-5 text-[clamp(44px,6.2vw,96px)]" lines={[{ text: 'Listens.' }, { text: 'Never answers.', italic: true }]} />
          </div>
          <Rise delay={0.15} className="mt-12 max-w-[540px]">
            <AudioPath />
          </Rise>
        </div>
        <ol className="lg:pt-10">
          {PROMISES.map((p, n) => (
            <Rise key={p.title} delay={n * 0.08}>
              <li className="rule grid grid-cols-[44px_1fr] gap-x-4 py-8 last:border-b last:border-ink/15">
                <span className="pt-2 font-mono text-[12px] tabular-nums tracking-[0.14em] text-siren">{String(n + 1).padStart(2, '0')}</span>
                <div>
                  <h3 className="display text-[clamp(28px,3vw,42px)]">{p.title}</h3>
                  <p className="mt-3 max-w-[520px] text-[17.5px] leading-[1.55] text-ink-2">{p.body}</p>
                </div>
              </li>
            </Rise>
          ))}
        </ol>
      </div>
    </section>
  )
}
