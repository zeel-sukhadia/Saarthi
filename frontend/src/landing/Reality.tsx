import { CountUp } from '@/components/ui/CountUp'
import { Marquee } from '@/components/ui/Marquee'
import { RevealText, Rise } from '@/components/ui/RevealText'

/*
 * The night panel: three sourced numbers and the one story that explains why Saarthi never rejects a call.
 * Every number comes from the CAG audit of Karnataka 108 (Report No. 3 of 2020); nothing here is invented.
 * Below them, the first words of real kinds of calls, in the languages they arrive in.
 */

const STATS = [
  { n: 47, suffix: '%', text: 'of dispatches took more than three minutes just to choose an ambulance.' },
  { n: 3, suffix: '%', text: 'of dropped calls were ever called back.' },
  { n: 18, suffix: '', text: 'follow-up calls for a single incident, because no one could see where the ambulance was.' },
]

type Phrase = { t: string; lang: string; hot?: boolean }

const PHRASES_A: Phrase[] = [
  { t: 'Bhaiya jaldi aao', lang: 'hi-Latn' },
  { t: 'सांस नहीं ले रहे', lang: 'hi', hot: true },
  { t: 'త్వరగా రండి', lang: 'te' },
  { t: 'ரத்தப்போக்கு இருக்கு', lang: 'ta', hot: true },
  { t: 'flyover ke neeche', lang: 'hi-Latn' },
  { t: 'ಉಸಿರಾಡುತ್ತಿಲ್ಲ', lang: 'kn', hot: true },
  { t: 'তাড়াতাড়ি আসুন', lang: 'bn' },
  { t: 'woh hil nahi raha', lang: 'hi-Latn', hot: true },
]
const PHRASES_B: Phrase[] = [
  { t: 'ambulance kahan hai?', lang: 'hi-Latn' },
  { t: 'बेहोश हो गए', lang: 'hi', hot: true },
  { t: 'రైల్వే స్టేషన్ దగ్గర', lang: 'te' },
  { t: 'সাপে কেটেছে', lang: 'bn', hot: true },
  { t: 'school ke peeche wala ghar', lang: 'hi-Latn' },
  { t: 'ఛాతీలో నొప్పి', lang: 'te', hot: true },
  { t: 'ಬೇಗ ಬನ್ನಿ', lang: 'kn' },
  { t: 'பிரசவ வலி', lang: 'ta', hot: true },
]

function PhraseRow({ items, reverse }: { items: Phrase[]; reverse?: boolean }) {
  return (
    <Marquee reverse={reverse} duration={52}>
      {items.map((p, i) => (
        <span key={i} className="flex items-center">
          <span
            lang={p.lang}
            className={
              p.hot
                ? 'display indic px-7 text-[clamp(30px,4.2vw,60px)] font-bold leading-[1.6] text-siren'
                : 'display indic px-7 text-[clamp(30px,4.2vw,60px)] font-light leading-[1.6] text-paper/40'
            }
          >
            {p.t}
          </span>
          <span className="size-2 rounded-full bg-paper/25" aria-hidden="true" />
        </span>
      ))}
    </Marquee>
  )
}

export function Reality() {
  return (
    <section className="relative z-10 overflow-hidden bg-night pb-24 pt-28 text-paper" aria-labelledby="reality-title">
      <div className="mx-auto max-w-[1320px] px-6">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
          <div>
            <Rise>
              <p className="eyebrow text-marigold">From the audit reports</p>
            </Rise>
            <div id="reality-title">
              <RevealText
                className="mt-5 text-[clamp(42px,6vw,92px)]"
                lines={[{ text: 'Behind every number,' }, { text: 'a caller still on the line.', italic: true }]}
              />
            </div>
          </div>
          <Rise className="font-mono text-[11.5px] uppercase leading-[1.9] tracking-[0.14em] text-paper/50 lg:text-right">
            Source · CAG audit of Karnataka 108
            <br />
            Report No. 3 of 2020 · covers 2014–19
          </Rise>
        </div>

        <div className="mt-16 grid md:grid-cols-3">
          {STATS.map((s, i) => (
            <Rise key={s.n} delay={i * 0.08} className="rule py-8 md:pr-10">
              <div className="display text-[clamp(72px,9vw,132px)] text-marigold">
                <CountUp to={s.n} suffix={s.suffix} />
              </div>
              <p className="mt-3 max-w-[320px] text-[17px] leading-[1.5] text-paper/80">{s.text}</p>
            </Rise>
          ))}
        </div>

        <Rise className="rule mt-4 pt-10">
          <blockquote className="max-w-[900px]">
            <p className="display text-[clamp(28px,3.4vw,48px)] leading-[1.08]">
              A genuine call about an unconscious patient was logged as <span className="text-siren">&ldquo;nuisance&rdquo;</span>.{' '}
              <span className="it">Six calls in 78 minutes. The patient died.</span>
            </p>
          </blockquote>
        </Rise>
      </div>

      <div className="mt-20" aria-label="The first words of emergency calls, in Hindi, Hinglish, Telugu, Tamil, Kannada and Bengali">
        <PhraseRow items={PHRASES_A} />
        <PhraseRow items={PHRASES_B} reverse />
      </div>
    </section>
  )
}
