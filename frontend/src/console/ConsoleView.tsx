import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CallDetails, Decision, Prompts, type Act } from './Guide'
import { Report } from './Report'
import { Transcript } from './Transcript'
import type { CallState } from './types'

/*
 * The dispatcher's desk, shared by scripted demo calls and live calls.
 *
 * During a call it shows only what is needed to handle it: the conversation on the left, with
 * Saarthi's prompt popping up under it when something needs asking; on the right the call details
 * and the Dispatch button.
 * When the call ends, the desk gives way to the call report.
 */

export function ConsoleView({
  state,
  act,
  strip,
  composer,
  reportActions,
  emptyText,
}: {
  state: CallState
  act: Act
  /** The row under the top bar: call title, clock and so on. */
  strip: ReactNode
  /** Shown under the conversation on a live call: the microphone's status. */
  composer?: ReactNode
  /** Buttons shown at the top of the report (new call, replay). */
  reportActions?: ReactNode
  emptyText?: string
}) {
  // Clicking a value in the call details, or a timestamp, shows the line it came from.
  const [highlight, setHighlight] = useState<number | null>(null)
  const clear = useRef<number | undefined>(undefined)
  const lines = state.lines
  const jump = useCallback(
    ({ lineId, t }: { lineId?: number | null; t?: number | null }) => {
      let id = lineId ?? null
      if (id === null && t != null) {
        const before = lines.filter((l) => l.t_start <= t + 0.01)
        id = before.length ? before[before.length - 1].id : null
      }
      if (id === null) return
      setHighlight(id)
      window.clearTimeout(clear.current)
      clear.current = window.setTimeout(() => setHighlight(null), 2600)
    },
    [lines],
  )
  useEffect(() => () => window.clearTimeout(clear.current), [])

  // Once the call is over the report takes the screen; the dispatcher can flip back to the conversation.
  const over = state.status === 'ended' || state.status === 'dropped'
  const [showCall, setShowCall] = useState(false)
  useEffect(() => {
    setHighlight(null)
    setShowCall(false)
  }, [state.meta?.call_id])

  const toggle = (
    <button
      type="button"
      onClick={() => setShowCall((v) => !v)}
      className="rounded-[12px] border-[1.5px] border-ink/25 bg-paper px-3.5 py-2 text-[14px] font-semibold hover:border-ink"
    >
      {showCall ? 'Show the report' : 'Back to the call screen'}
    </button>
  )

  if (over && state.report && !showCall) {
    return (
      <Report
        report={state.report}
        actions={
          <>
            {toggle}
            {reportActions}
          </>
        }
      />
    )
  }

  return (
    <>
      <div className="border-b border-ink/12 bg-paper">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2.5">
          {strip}
          {over && state.report && <span className="ml-auto">{toggle}</span>}
        </div>
      </div>

      {state.status === 'error' && (
        <p className="mx-5 mt-4 rounded-[14px] border-[1.5px] border-siren bg-siren-tint px-4 py-3 text-[15px]" role="alert">
          {state.error}
        </p>
      )}

      <main className="mx-auto grid min-h-0 w-full max-w-[1400px] flex-1 gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_430px]">
        <section className="flex min-h-[380px] flex-col rounded-[18px] border border-ink/12 bg-paper lg:min-h-0" aria-label="Conversation">
          <h2 className="eyebrow px-4 pb-1 pt-3.5 text-ink-3">Conversation</h2>
          <div className="min-h-0 flex-1">
            <Transcript lines={state.lines} tags={state.tags} highlight={highlight} empty={emptyText} />
          </div>
          {/* Saarthi speaks up here, right under the words the dispatcher is reading, and only when it has something to say. */}
          <div className="px-3 pb-3 empty:hidden">
            <Prompts state={state} act={act} jump={jump} />
          </div>
          {composer && <div className="border-t border-ink/12 px-4 py-2.5">{composer}</div>}
        </section>

        <aside className="quiet-scroll flex min-h-0 flex-col gap-4 overflow-y-auto" aria-label="Call details and decision">
          <CallDetails form={state.form} jump={jump} />
          <Decision state={state} act={act} />
        </aside>
      </main>
    </>
  )
}
