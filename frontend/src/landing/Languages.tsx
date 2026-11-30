import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { RevealText, Rise } from '@/components/ui/RevealText'
import { EASE_OUT, cn } from '@/lib/utils'

/*
 * "One desk. Every language the city speaks."
 * The same emergency said seven ways on the left. One form on the right, which does not change:
 * only the "ask next" question does, because it is asked in the caller's own language.
 *
 * NOTE: the sentences outside Hindi and Hinglish are short everyday lines written for this page.
 * Have a native speaker check them before a public launch.
 */

const SAYS = [
  { code: 'hi', name: 'हिंदी', lang: 'hi', text: 'मेरे पिताजी सांस नहीं ले पा रहे हैं', ask: 'क्या वे होश में हैं?' },
  { code: 'hi-en', name: 'Hinglish', lang: 'hi-Latn', text: 'Papa saans nahi le pa rahe, jaldi aao', ask: 'Kya woh hosh mein hain?' },
  { code: 'te', name: 'తెలుగు', lang: 'te', text: 'మా నాన్నకు ఊపిరి ఆడటం లేదు', ask: 'ఆయన స్పృహలో ఉన్నారా?' },
  { code: 'ta', name: 'தமிழ்', lang: 'ta', text: 'எங்க அப்பாவால மூச்சு விட முடியல', ask: 'அவர் சுயநினைவோட இருக்காரா?' },
  { code: 'kn', name: 'ಕನ್ನಡ', lang: 'kn', text: 'ನಮ್ಮ ತಂದೆಗೆ ಉಸಿರಾಡಲು ಆಗುತ್ತಿಲ್ಲ', ask: 'ಅವರಿಗೆ ಪ್ರಜ್ಞೆ ಇದೆಯಾ?' },
  { code: 'bn', name: 'বাংলা', lang: 'bn', text: 'আমার বাবা শ্বাস নিতে পারছেন না', ask: 'উনার কি জ্ঞান আছে?' },
  { code: 'en', name: 'English', lang: 'en', text: 'My father can’t breathe, please come fast', ask: 'Is he conscious?' },
]

const FORM = [
  { k: 'Breathing', v: 'Abnormal', urgent: true },
  { k: 'Triage', v: 'Life-threatening', urgent: true },
  { k: 'Patient', v: '1 adult · caller’s father' },
]

export function Languages() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { margin: '-25% 0px -25% 0px' })
  const reduce = useReducedMotion()
  const [i, setI] = useState(0)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (!inView || touched || reduce) return
    const id = window.setInterval(() => setI((n) => (n + 1) % SAYS.length), 2400)
    return () => window.clearInterval(id)
  }, [inView, touched, reduce])

  const pick = (n: number) => {
    setI(n)
    setTouched(true)
  }
  const s = SAYS[i]

  return (
    <section id="languages" className="py-28" aria-labelledby="languages-title">
      <div className="mx-auto max-w-[1320px] px-6">
        <Rise>
          <p className="eyebrow text-ink-3">Built for how India calls</p>
        </Rise>
        <div id="languages-title">
          <RevealText
            className="mt-5 text-[clamp(44px,6.2vw,96px)]"
            lines={[{ text: 'One desk.' }, { text: 'Every language the city speaks.', italic: true }]}
          />
        </div>

        <div ref={ref} className="mt-14 grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:gap-16">
          <ul aria-label="The same emergency, said in seven ways">
            {SAYS.map((row, n) => {
              const on = n === i
              return (
                <li key={row.code} className="rule last:border-b last:border-ink/15">
                  <button
                    type="button"
                    onClick={() => pick(n)}
                    onMouseEnter={() => pick(n)}
                    onFocus={() => pick(n)}
                    aria-pressed={on}
                    className="relative grid w-full grid-cols-[52px_1fr] items-baseline gap-x-4 py-4 pl-4 text-left md:grid-cols-[52px_110px_1fr]"
                  >
                    {on && <motion.span layoutId="say-marker" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-siren" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                    <span className={cn('font-mono text-[11.5px] uppercase tracking-[0.12em]', on ? 'text-siren' : 'text-ink-3')}>{row.code}</span>
                    <span lang={row.lang} className={cn('indic hidden text-[17px] md:block', on ? 'text-ink' : 'text-ink-3')}>
                      {row.name}
                    </span>
                    <span
                      lang={row.lang}
                      className={cn(
                        'indic col-span-2 text-[clamp(21px,2.5vw,34px)] leading-[1.4] transition-colors duration-300 md:col-span-1',
                        on ? 'font-semibold text-ink' : 'font-normal text-ink-3',
                      )}
                    >
                      {row.text}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="lg:sticky lg:top-28 lg:h-fit">
            <div className="rounded-[26px] border-[1.5px] border-ink bg-paper-2 p-6 md:p-7">
              <p className="eyebrow text-ink-3">What the call taker sees</p>
              <p className="mt-2 text-[15px] text-ink-2">Heard: &ldquo;My father can&rsquo;t breathe&rdquo;</p>
              <dl className="mt-4">
                {FORM.map((f) => (
                  <div key={f.k} className="rule flex items-center justify-between gap-4 py-3">
                    <dt className="font-mono text-[11.5px] uppercase tracking-[0.12em] text-ink-3">{f.k}</dt>
                    <dd className={cn('text-[16.5px] font-semibold', f.urgent && 'text-siren')}>{f.v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 rounded-[16px] border-[1.5px] border-ink bg-marigold-tint p-4">
                <p className="eyebrow text-ink-3">Ask next · in the caller&rsquo;s language</p>
                <div className="mt-1 min-h-[72px]">
                  <AnimatePresence mode="wait">
                    <motion.div key={s.code} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
                      <p lang={s.lang} className="indic text-[24px] font-semibold leading-[1.45]">
                        {s.ask}
                      </p>
                      {s.code !== 'en' && <p className="text-[14px] text-ink-2">Is he conscious?</p>}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
            <p className="mt-4 text-[15px] leading-[1.5] text-ink-2">
              Seven ways to say it. <b className="font-semibold text-ink">One form.</b> The call taker reads the same fields whichever language the
              caller is speaking.
            </p>
            <p className="mt-2 font-mono text-[11px] leading-[1.6] text-ink-3">Example sentences. The prototype&rsquo;s scripted demo calls are in Hinglish.</p>
          </div>
        </div>

        <div className="mt-24 grid gap-x-10 gap-y-12 md:grid-cols-3">
          <Rise className="rule pt-6">
            <p className="font-mono text-[12px] tracking-[0.14em] text-siren">01</p>
            <h3 className="display mt-3 text-[clamp(26px,2.6vw,36px)]">Landmarks, not addresses.</h3>
            <p className="mt-3 text-[16.5px] leading-[1.55] text-ink-2">
              Callers say &ldquo;Ghanta Ghar ke saamne&rdquo;, not a street address. Saarthi picks the landmark out of the sentence and puts it in
              the form&rsquo;s landmark field, a field audits found was often left blank.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-[14px]">
              <span className="rounded-[10px] bg-paper-2 px-2.5 py-1">&ldquo;flyover ke neeche, Ghanta Ghar ke saamne&rdquo;</span>
              <span className="font-mono text-ink-3" aria-hidden="true">→</span>
              <span className="rounded-[10px] border-[1.5px] border-ink px-2.5 py-1 font-semibold">Opp. Ghanta Ghar</span>
            </div>
          </Rise>

          <Rise delay={0.08} className="rule pt-6">
            <p className="font-mono text-[12px] tracking-[0.14em] text-siren">02</p>
            <h3 className="display mt-3 text-[clamp(26px,2.6vw,36px)]">Honest about what it missed.</h3>
            <p className="mt-3 text-[16.5px] leading-[1.55] text-ink-2">
              Phone audio is noisy. Words Saarthi isn&rsquo;t sure about stay highlighted with their confidence, so the call taker confirms them instead
              of trusting blindly.
            </p>
            <p className="mt-5 text-[15.5px]">
              MG Road flyover ke neeche, <span className="border-b-2 border-dashed border-marigold bg-marigold-tint px-1">Ghanta Ghar</span> ke saamne
            </p>
            <div className="mt-2 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand">
                <motion.div className="h-full rounded-full bg-marigold" initial={{ width: 0 }} whileInView={{ width: '58%' }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE_OUT }} />
              </div>
              <span className="font-mono text-[12.5px] tabular-nums text-ink-2">confidence 0.58</span>
            </div>
          </Rise>

          <Rise delay={0.16} className="rule pt-6">
            <p className="font-mono text-[12px] tracking-[0.14em] text-siren">03</p>
            <h3 className="display mt-3 text-[clamp(26px,2.6vw,36px)]">Every field has a receipt.</h3>
            <p className="mt-3 text-[16.5px] leading-[1.55] text-ink-2">
              Click any field to jump to the second it was said. The post-call report keeps that evidence for audits, training and callbacks.
            </p>
            <div className="mt-5 flex items-stretch gap-2 text-[14px]">
              <div className="rounded-[12px] border-[1.5px] border-ink px-3 py-2">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-3">Landmark</p>
                <p className="font-semibold">Opp. Ghanta Ghar</p>
              </div>
              <div className="grid place-items-center font-mono text-ink-3" aria-hidden="true">←</div>
              <div className="rounded-[12px] bg-linked-tint px-3 py-2">
                <p className="font-mono text-[10.5px] tracking-[0.06em] text-ink-2">0:19 · caller said</p>
                <p>&ldquo;…Ghanta Ghar ke saamne&rdquo;</p>
              </div>
            </div>
          </Rise>
        </div>
      </div>
    </section>
  )
}
