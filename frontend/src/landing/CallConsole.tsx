import { AnimatePresence, motion } from 'motion/react'
import { EASE_OUT, cn, fmtTime } from '@/lib/utils'
import type { HeroCall } from './calls'

/*
 * The small console in the hero. The caller's own words appear on the map, at the place they are calling from.
 * This card shows what Saarthi makes of them: the meaning, the form filling in, the next question in the
 * caller's language, and the flag. It is a simplified picture of the real call taker's screen.
 */

type Props = {
  call: HeroCall
  /** How many pieces of the caller's speech have been heard so far. */
  heard: number
  /** How many form fields are filled so far. */
  filled: number
  askOn: boolean
  dispatched: boolean
  arrived: boolean
  /** The call's own clock, in seconds. */
  clock: number
  etaMin: number | null
  className?: string
}

export function CallConsole({ call, heard, filled, askOn, dispatched, arrived, clock, etaMin, className }: Props) {
  const glossWords = call.gloss.split(' ')
  const glossShown = Math.ceil((glossWords.length * heard) / call.said.length)
  const danger = call.said.slice(0, heard).some((s) => s.hot)

  return (
    <div
      className={cn(
        'overflow-hidden rounded-[22px] border-[1.5px] border-ink bg-paper shadow-[0_34px_60px_-38px_rgba(20,22,27,0.65)]',
        className,
      )}
      aria-label="A simplified view of the call taker's screen during a demo call"
    >
      <div className="flex items-center gap-3 bg-ink px-4 py-3 text-paper">
        <span className="relative grid size-2.5 place-items-center">
          <span className={cn('ping-ring absolute size-2.5 rounded-full', dispatched ? 'bg-calm' : 'bg-siren')} />
          <span className={cn('relative size-2.5 rounded-full', dispatched ? 'bg-calm' : 'bg-siren')} />
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.14em]">108 · Demo call</span>
        <AnimatePresence mode="wait">
          <motion.span
            key={call.id}
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -8, opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE_OUT }}
            lang={call.lang}
            className="indic rounded-md bg-paper/15 px-2 py-0.5 text-[13px] leading-[1.4]"
          >
            {call.language}
          </motion.span>
        </AnimatePresence>
        <span className="ml-auto font-mono text-[13px] tabular-nums">{fmtTime(clock)}</span>
      </div>

      <div className="px-4 pb-4 pt-3.5">
        <p className="eyebrow text-ink-3">Heard</p>
        <p className="mt-1 min-h-[63px] text-[14px] leading-[1.5] text-ink-2">
          {glossShown === 0 ? <span className="text-ink-3">Listening…</span> : glossWords.slice(0, glossShown).join(' ')}
        </p>

        <dl className="mt-2">
          {call.fields.map((f, i) => (
            <div key={f.k} className="rule flex min-h-[38px] items-center justify-between gap-3">
              <dt className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">{f.k}</dt>
              <dd className="text-right text-[14.5px] font-medium">
                {i < filled ? (
                  <motion.span
                    key={`${call.id}-${f.k}`}
                    initial={{ y: 8, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ duration: 0.45, ease: EASE_OUT }}
                    className={cn('inline-block', f.urgent && 'text-siren')}
                  >
                    {f.v}
                  </motion.span>
                ) : (
                  <span className="inline-block h-[3px] w-12 rounded-full bg-ink/10" aria-hidden="true" />
                )}
              </dd>
            </div>
          ))}
        </dl>

        <div className={cn('mt-3 rounded-[14px] border-[1.5px] p-3 transition-colors duration-500', askOn ? 'border-ink bg-marigold-tint' : 'border-ink/10 bg-transparent')}>
          <p className="eyebrow text-ink-3">Ask next</p>
          <div className="min-h-[50px]">
            {askOn && (
              <motion.div key={call.id} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, ease: EASE_OUT }}>
                <p lang={call.lang} className="indic text-[18px] font-semibold leading-[1.45]">
                  {call.ask.native}
                </p>
                <p className="text-[13px] text-ink-2">{call.ask.gloss}</p>
              </motion.div>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <span
            className={cn(
              'inline-flex items-center gap-2 rounded-full border-[1.5px] px-3 py-1 text-[13px] font-semibold transition-colors duration-300',
              danger ? 'border-siren bg-siren text-paper' : 'border-siren text-siren',
            )}
          >
            <span className={cn('size-2 rounded-full', danger ? 'bg-paper' : 'bg-siren')} aria-hidden="true" />
            Emergency{danger ? '' : ' · by default'}
          </span>
          <span className={cn('text-right text-[13px] font-medium', dispatched ? 'text-calm' : 'text-ink-3')}>
            {arrived ? 'Ambulance on scene' : dispatched ? `Ambulance sent${etaMin ? ` · ETA ${etaMin} min` : ''}` : 'Call taker decides'}
          </span>
        </div>
      </div>
    </div>
  )
}
