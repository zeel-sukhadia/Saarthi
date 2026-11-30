import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import { AppBar } from '@/components/AppBar'
import { ConsoleView } from '@/console/ConsoleView'
import { FlagChip } from '@/console/Guide'
import type { ActionName } from '@/console/types'
import { useCall } from '@/console/useCall'
import { cn, fmtTime } from '@/lib/utils'

/* A scripted demo call on the call taker's console. The buttons work exactly as they do on a live call. */

const SPEEDS = [1, 2, 4]

/** The call's own clock: it runs at the playback speed and stops when the call ends. */
export function useCallClock(startedAt: number | null, speed: number, endedAt: number | null, duration: number) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (startedAt === null) {
      setNow(0)
      return
    }
    if (endedAt !== null) {
      setNow(endedAt)
      return
    }
    const tick = () => {
      const t = ((performance.now() - startedAt) / 1000) * speed
      setNow(duration > 0 ? Math.min(duration, t) : t)
    }
    tick()
    const id = window.setInterval(tick, 200)
    return () => window.clearInterval(id)
  }, [startedAt, speed, endedAt, duration])
  return now
}

export function LiveDot({ live }: { live: boolean }) {
  return (
    <span className="relative grid size-2.5 place-items-center">
      {live && <span className="ping-ring absolute size-2.5 rounded-full bg-siren" />}
      <span className={cn('relative size-2.5 rounded-full', live ? 'bg-siren' : 'bg-ink-3')} />
    </span>
  )
}

export default function Console() {
  const { callId = '' } = useParams()
  const [speed, setSpeed] = useState(1)
  const [run, setRun] = useState(0)
  const { state, send } = useCall(`/ws/call/${encodeURIComponent(callId)}?speed=${speed}`, speed, run)
  const clock = useCallClock(state.startedAt, state.speed, state.endedAt, state.duration)
  const live = state.status === 'live'
  const meta = state.meta
  const act = (action: ActionName, reason?: string) => send({ type: 'action', action, reason })

  return (
    <div className="flex h-svh min-h-[620px] flex-col bg-paper-2">
      <AppBar>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          Speed
          <span className="flex overflow-hidden rounded-lg border border-ink/20">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                aria-pressed={speed === s}
                className={cn('px-2.5 py-1 font-mono text-[12.5px] tabular-nums', speed === s ? 'bg-ink text-paper' : 'bg-paper text-ink-2 hover:text-ink')}
              >
                {s}×
              </button>
            ))}
          </span>
        </label>
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className="flex items-center gap-1.5 rounded-lg border border-ink/20 bg-paper px-3 py-1.5 text-[13.5px] font-medium hover:border-ink"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" /> Replay
        </button>
      </AppBar>

      <ConsoleView
        state={state}
        act={act}
        strip={
          <>
            <Link to="/demo" className="flex items-center gap-1.5 rounded text-[13.5px] text-ink-2 hover:text-ink">
              <ArrowLeft className="size-4" aria-hidden="true" /> All calls
            </Link>
            <h1 className="text-[17px] font-semibold">{meta ? `Call ${meta.letter} · ${meta.title}` : 'Connecting…'}</h1>
            <span className="flex items-center gap-2 font-mono text-[14px] tabular-nums">
              <LiveDot live={live} />
              {fmtTime(clock)}
            </span>
            {meta && <span className="font-mono text-[13.5px] tabular-nums text-ink-2">{meta.caller_phone}</span>}
            <FlagChip state={state} />
          </>
        }
      />
    </div>
  )
}
