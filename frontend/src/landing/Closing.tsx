import { motion } from 'motion/react'
import { CtaButton } from '@/components/ui/CtaButton'
import { RevealText, Rise } from '@/components/ui/RevealText'
import { EASE_OUT } from '@/lib/utils'

/*
 * The closing line, over a three-minute bar. The bar is drawn to scale: three minutes is the national
 * target for call-to-dispatch, and the filled part is how long the prototype's scripted demo call A
 * takes to reach dispatch (0:38). Both numbers are stated as what they are.
 */

const TARGET = 180
const MOMENTS = [
  { t: '0:08', text: 'Danger words heard' },
  { t: '0:19', text: 'Location on the map' },
  { t: '0:38', text: 'Ambulance dispatched' },
]

export function Closing() {
  const at = (38 / TARGET) * 100
  return (
    <section className="py-32" aria-labelledby="closing-title">
      <div className="mx-auto max-w-[1320px] px-6">
        <Rise>
          <p className="eyebrow text-ink-3">Why it matters</p>
        </Rise>
        <div id="closing-title">
          <RevealText
            className="mt-5 max-w-[1100px] text-[clamp(44px,7vw,112px)]"
            lines={[{ text: 'In an emergency, the first' }, { text: 'three minutes matter most.', italic: true }]}
          />
        </div>

        <div className="mt-16" role="img" aria-label="A bar from 0 to 3 minutes. In the scripted demo call, the ambulance is dispatched at 38 seconds.">
          <div className="relative h-12">
            <motion.div
              className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: `${at}%` }}
              initial={{ opacity: 0, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '0px 0px -15% 0px' }}
              transition={{ duration: 0.5, ease: EASE_OUT, delay: 1.1 }}
            >
              <span className="whitespace-nowrap rounded-full bg-ink px-3 py-1 text-[13px] font-semibold text-paper">0:38 · dispatched</span>
              <span className="h-3 w-[2px] bg-ink" />
            </motion.div>
          </div>
          <div className="relative h-3 overflow-hidden rounded-full bg-ink/10">
            <motion.div
              className="absolute inset-y-0 left-0 rounded-full bg-siren"
              initial={{ width: 0 }}
              whileInView={{ width: `${at}%` }}
              viewport={{ once: true, margin: '0px 0px -15% 0px' }}
              transition={{ duration: 1.2, ease: EASE_OUT }}
            />
            {[1, 2].map((m) => (
              <span key={m} className="absolute inset-y-0 w-px bg-ink/25" style={{ left: `${(m * 60 * 100) / TARGET}%` }} />
            ))}
          </div>
          <div className="mt-2 flex justify-between font-mono text-[11.5px] tabular-nums tracking-[0.08em] text-ink-3">
            <span>0:00 CALL ANSWERED</span>
            <span className="hidden sm:inline">1:00</span>
            <span className="hidden sm:inline">2:00</span>
            <span>3:00 NATIONAL TARGET</span>
          </div>
        </div>

        <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <ul className="flex flex-wrap gap-x-8 gap-y-2 text-[16px]">
              {MOMENTS.map((m) => (
                <li key={m.t} className="flex items-baseline gap-2">
                  <span className="font-mono text-[13px] tabular-nums text-siren">{m.t}</span>
                  {m.text}
                </li>
              ))}
            </ul>
            <p className="mt-5 max-w-[640px] text-[19px] leading-[1.5] text-ink-2">
              Saarthi makes sure none of those minutes are spent typing, guessing or doubting a real caller.
            </p>
            <p className="mt-3 font-mono text-[11px] leading-[1.6] text-ink-3">
              Timings are from the prototype&rsquo;s scripted demo call. The 3-minute target is from the National Ambulance Services guidelines.
            </p>
          </div>
          <Rise className="flex flex-wrap gap-3">
            <CtaButton to="/demo" hoverLabel="Pick a demo call">
              Try a live call
            </CtaButton>
            <CtaButton variant="ghost" to="/console" hoverLabel="Open the console">
              See the call taker&rsquo;s screen
            </CtaButton>
          </Rise>
        </div>
      </div>
    </section>
  )
}
