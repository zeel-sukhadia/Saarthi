import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Ambulance, Ban, MessageCircleQuestion, PhoneCall, PhoneForwarded, ShieldQuestion } from 'lucide-react'
import { EASE_OUT, cn, fmtTime } from '@/lib/utils'
import { FLAG_LABEL, type ActionName, type CallState, type FlagName, type FormField } from './types'

/*
 * The right-hand side of the console, kept to three things:
 *   1. A prompt, only when Saarthi has something to say (a question left unasked, a doubt, a follow-up).
 *   2. The call details, filling in as the caller speaks.
 *   3. The decision: one button.
 * Saarthi only suggests. Every button here is the dispatcher's decision.
 */

export type Jump = (target: { lineId?: number | null; t?: number | null }) => void
export type Act = (action: ActionName, reason?: string) => void

export function TimeChip({ t, onClick, dark }: { t: number; onClick?: () => void; dark?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Show where this was said"
      className={cn(
        'shrink-0 rounded-md border px-1.5 py-px font-mono text-[11px] tabular-nums transition-colors',
        dark ? 'border-paper/25 bg-paper/10 text-paper hover:bg-paper/20' : 'border-ink/15 bg-paper text-ink-2 hover:border-ink/50',
      )}
    >
      {fmtTime(t)}
    </button>
  )
}

export const FLAG_DOT: Record<FlagName, string> = {
  EMERGENCY: 'bg-siren',
  NON_EMERGENCY: 'bg-marigold',
  VERIFY: 'bg-ink-3',
  LINKED: 'bg-linked',
}

/** The flag as one small chip. Hover it to see why. */
export function FlagChip({ state }: { state: CallState }) {
  const flag = state.flag
  if (!flag) return null
  return (
    <span
      className="flex items-center gap-2 rounded-full border border-ink/15 bg-paper px-2.5 py-1 text-[13px] font-semibold"
      title={flag.reasons.map((r) => r.text).join('\n')}
    >
      <span className={cn('size-2.5 rounded-full', FLAG_DOT[flag.flag])} aria-hidden="true" />
      {FLAG_LABEL[flag.flag]}
    </span>
  )
}

function Button({
  onClick,
  icon,
  children,
  tone = 'plain',
  disabled,
  className,
}: {
  onClick: () => void
  icon?: ReactNode
  children: ReactNode
  tone?: 'primary' | 'plain' | 'quiet'
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center justify-center gap-2 rounded-[12px] border-[1.5px] px-3.5 py-2.5 text-[14.5px] font-semibold transition-colors disabled:cursor-not-allowed',
        tone === 'primary' && 'border-siren bg-siren text-paper hover:border-ink hover:bg-ink disabled:border-ink/15 disabled:bg-ink/10 disabled:text-ink-3',
        tone === 'plain' && 'border-ink bg-paper text-ink hover:bg-ink hover:text-paper',
        tone === 'quiet' && 'border-ink/20 bg-transparent text-ink-2 hover:border-ink hover:text-ink',
        className,
      )}
    >
      {icon}
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ prompts */

function PromptCard({ id, tone, children }: { id: string; tone: 'ask' | 'doubt' | 'info' | 'alert'; children: ReactNode }) {
  return (
    <motion.section
      key={id}
      initial={{ opacity: 0, y: 26, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 14, scale: 0.98 }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
      aria-live="polite"
      className={cn(
        'rounded-[18px] border-2 p-4',
        tone === 'ask' && 'prompt-pulse border-ink bg-marigold',
        tone === 'doubt' && 'border-ink bg-verify',
        tone === 'info' && 'border-linked bg-linked-tint',
        tone === 'alert' && 'border-siren bg-siren-tint',
      )}
    >
      {children}
    </motion.section>
  )
}

/**
 * Saarthi follows the conversation and speaks up only when it has something useful to say.
 * Most of the time this renders nothing.
 */
export function Prompts({ state, act, jump }: { state: CallState; act: Act; jump: Jump }) {
  const { flag, outcome, ask, link } = state
  let prompt: ReactNode = null

  if (flag && outcome?.type !== 'prank' && outcome?.type !== 'redirected') {
    if (state.status === 'dropped' && !outcome?.callback_t && outcome?.type !== 'callback') {
      prompt = (
        <PromptCard id="dropped" tone="alert">
          <p className="text-[17px] font-semibold">The line dropped.</p>
          <p className="mt-0.5 text-[14.5px] text-ink-2">Everything said so far is kept. Call back, or dispatch with what is known.</p>
          <Button onClick={() => act('callback')} icon={<PhoneCall className="size-4" aria-hidden="true" />} className="mt-3 w-full">
            Call back {state.meta?.caller_phone}
          </Button>
        </PromptCard>
      )
    } else if (flag.flag === 'VERIFY' && !outcome) {
      // Saarthi shows what doesn't add up and keeps suggesting the usual next question. It never
      // tells the dispatcher to quiz the caller.
      const doubts = flag.reasons.filter((r) => !/dispatch anyway/i.test(r.text)).slice(0, 3)
      prompt = (
        <PromptCard id="verify" tone="doubt">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-2">
            <ShieldQuestion className="size-4" aria-hidden="true" /> Something doesn&rsquo;t add up
          </p>
          <ul className="mt-2 space-y-1 text-[14.5px]">
            {doubts.map((r, i) => (
              <li key={i} className="flex items-start justify-between gap-3">
                <span>{r.text}</span>
                {r.t !== null && <TimeChip t={r.t} onClick={() => jump({ t: r.t })} />}
              </li>
            ))}
          </ul>
          {ask && (
            <div className="mt-3 rounded-[12px] bg-paper p-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-3">Suggested question · not asked yet</p>
              <p className="mt-1 text-[20px] font-semibold leading-snug">&ldquo;{ask.question_hi}&rdquo;</p>
              <p className="text-[13.5px] text-ink-2">{ask.question_en}</p>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-ink-2">If you are still unsure, dispatch.</p>
            <Button onClick={() => act('confirm_prank')} icon={<Ban className="size-4" aria-hidden="true" />} tone="quiet" className="py-2">
              Mark as prank · no ambulance
            </Button>
          </div>
        </PromptCard>
      )
    } else if (flag.flag === 'LINKED' && link) {
      prompt = (
        <PromptCard id="linked" tone="info">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-2">Follow-up · incident #{link.incident_id}</p>
          <p className="mt-1 text-[19px] font-semibold leading-snug">
            Ambulance {link.ambulance.id} is {link.ambulance.status.replace('_', ' ')} · {link.ambulance.eta_min} min away
          </p>
          <p className="mt-1 text-[14.5px] text-ink-2">{link.summary}</p>
          {link.new_facts.map((f) => (
            <p key={f.field} className="mt-2 flex items-start justify-between gap-3 rounded-[10px] bg-paper px-3 py-2 text-[14.5px]">
              <span>
                <b className="font-semibold">Added to the incident:</b> {f.label}
              </span>
              <TimeChip t={f.t} onClick={() => jump({ t: f.t })} />
            </p>
          ))}
        </PromptCard>
      )
    } else if ((flag.flag === 'NON_EMERGENCY' || flag.pending_suggestion === 'NON_EMERGENCY') && !outcome) {
      prompt = (
        <PromptCard id="redirect" tone="info">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-2">Not an emergency</p>
          <p className="mt-1 text-[18px] font-semibold leading-snug">The caller is asking for information, and has described no danger.</p>
          <Button onClick={() => act('redirect')} icon={<PhoneForwarded className="size-4" aria-hidden="true" />} className="mt-3 w-full">
            Redirect to the {flag.redirect_to ?? '104 health helpline'}
          </Button>
        </PromptCard>
      )
    } else if (ask && outcome?.type !== 'callback') {
      prompt = (
        <PromptCard id={`ask-${ask.key}`} tone="ask">
          <div className="flex items-center gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-marigold">
              <MessageCircleQuestion className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="font-mono text-[11.5px] uppercase tracking-[0.14em]">Ask this now · not asked yet</p>
              <p className="mt-0.5 text-[clamp(24px,2.4vw,32px)] font-semibold leading-[1.12]">&ldquo;{ask.question_hi}&rdquo;</p>
              <p className="mt-0.5 text-[15px]">{ask.question_en}</p>
            </div>
          </div>
        </PromptCard>
      )
    }
  }

  return <AnimatePresence mode="wait">{prompt}</AnimatePresence>
}

/* ------------------------------------------------------------------ call details */

const humanize = (v: string) => v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
const yesNo = (v: unknown) => (v ? 'Yes' : 'No')

type Row = { key: string; label: string; always?: boolean; format?: (v: any) => string; urgent?: (v: any) => boolean }

// The first six are always shown, filled or not. The rest appear only once the caller mentions them.
const ROWS: Row[] = [
  { key: 'category', label: 'What happened', always: true, format: humanize },
  { key: 'location_text', label: 'Location', always: true },
  { key: 'landmark', label: 'Landmark', always: true },
  { key: 'house_number', label: 'House no.' },
  { key: 'patients_count', label: 'Patients', always: true, format: String },
  { key: 'conscious', label: 'Conscious', always: true, format: (v) => (v ? 'Yes' : 'No, unconscious'), urgent: (v) => v === false },
  { key: 'breathing', label: 'Breathing', always: true, format: (v) => ({ none: 'Not breathing', abnormal: 'Abnormal', normal: 'Normal' })[v as string] ?? String(v), urgent: (v) => v !== 'normal' },
  { key: 'bleeding', label: 'Bleeding', format: yesNo, urgent: (v) => v === true },
  { key: 'trapped', label: 'Trapped', format: yesNo, urgent: (v) => v === true },
  { key: 'fits', label: 'Fits', format: yesNo, urgent: (v) => v === true },
  { key: 'pregnancy', label: 'Pregnant', format: yesNo },
  { key: 'child', label: 'Child', format: yesNo },
  { key: 'patient_age', label: 'Age' },
  { key: 'vehicles', label: 'Vehicles' },
  { key: 'time_of_incident', label: 'When' },
]

export function CallDetails({ form, jump }: { form: Record<string, FormField>; jump: Jump }) {
  const rows = ROWS.filter((r) => r.always || form[r.key]?.value != null)
  const urgent = form.triage_tier?.value === 'life_threatening'
  return (
    <section className="rounded-[18px] border border-ink/12 bg-paper" aria-label="Call details">
      <header className="flex items-center justify-between gap-3 px-4 pt-3.5">
        <h2 className="eyebrow text-ink-3">Call details</h2>
        {urgent && <span className="whitespace-nowrap rounded-full bg-siren px-2.5 py-0.5 text-[12px] font-semibold text-paper">Life-threatening</span>}
      </header>
      <dl className="px-4 pb-3 pt-1">
        {rows.map((row) => {
          const field = form[row.key]
          const has = field?.value != null
          const unsure = has && field.confidence !== null && field.confidence < 0.7
          const lineId = field?.evidence?.line_id ?? null
          return (
            <div key={row.key} className="rule flex min-h-[42px] items-center justify-between gap-4 py-2 first:border-t-0">
              <dt className="shrink-0 text-[14px] text-ink-3">{row.label}</dt>
              <dd className="flex items-center gap-2 text-right text-[15.5px]">
                {has ? (
                  <button
                    type="button"
                    disabled={lineId === null}
                    onClick={() => jump({ lineId })}
                    title={field.evidence ? `Said at ${fmtTime(field.evidence.t)}: “${field.evidence.quote}”` : undefined}
                    className={cn(
                      'rounded px-0.5 text-right font-semibold enabled:hover:underline enabled:hover:underline-offset-4',
                      row.urgent?.(field.value) && 'text-siren',
                      unsure && 'border-b-2 border-dashed border-marigold bg-marigold-tint',
                    )}
                  >
                    {row.format ? row.format(field.value) : String(field.value)}
                  </button>
                ) : (
                  <span className="text-ink-3" aria-label="Not known yet">
                    —
                  </span>
                )}
                {unsure && <span className="rounded bg-marigold-tint px-1.5 py-px text-[12px] font-medium" title={`Speech-to-text confidence ${field.confidence!.toFixed(2)}`}>check</span>}
              </dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}

/* ------------------------------------------------------------------ the decision */

const OVERRIDE_REASONS = ['Caller sounds genuinely distressed', 'Background sounds match the story', 'Cannot rule out a real emergency']

function useEta(dispatchedAt: number | null, etaMin: number) {
  const [left, setLeft] = useState(etaMin * 60)
  useEffect(() => {
    if (dispatchedAt === null) return
    const tick = () => setLeft(Math.max(0, etaMin * 60 - (performance.now() - dispatchedAt) / 1000))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [dispatchedAt, etaMin])
  return left
}

export function Decision({ state, act }: { state: CallState; act: Act }) {
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const { flag, outcome } = state
  const incident = outcome?.type === 'dispatched' ? outcome.incident : null
  const eta = useEta(state.dispatchedAt, incident?.ambulance.eta_min ?? 8)
  useEffect(() => {
    setAsking(false)
    setReason('')
  }, [state.meta?.call_id, outcome?.type])

  if (!flag) return null

  if (outcome?.type === 'dispatched') {
    return (
      <section className="rounded-[18px] bg-ink p-4 text-paper" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-[17px] font-semibold">
              <Ambulance className="size-5 text-marigold" aria-hidden="true" /> Ambulance on the way
            </p>
            <p className="mt-0.5 text-[13.5px] text-paper/65">
              {incident ? `${incident.ambulance.id} · incident #${incident.incident_id} · ` : ''}brief sent to the crew and the doctor
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[24px] tabular-nums leading-none text-marigold">{eta > 0 ? fmtTime(eta) : 'On scene'}</p>
            <p className="mt-1 text-[11.5px] text-paper/55">ETA · simulated</p>
          </div>
        </div>
        {outcome.brief.check_on_scene.length > 0 && (
          <p className="mt-3 border-t border-paper/15 pt-2.5 text-[13.5px] text-paper/80">Crew to check on scene: {outcome.brief.check_on_scene.join(', ')}</p>
        )}
      </section>
    )
  }
  if (outcome?.type === 'prank') {
    return (
      <section className="rounded-[18px] border border-ink/15 bg-paper p-4 text-[14.5px]">
        <p className="font-semibold">Marked as a prank. No ambulance sent.</p>
        <p className="mt-1 text-ink-2">The number is on a 24-hour watchlist, not blocked. If it calls again with danger words, Saarthi still treats it as an emergency.</p>
      </section>
    )
  }
  if (outcome?.type === 'redirected') {
    return (
      <section className="rounded-[18px] border border-ink/15 bg-paper p-4 text-[14.5px]">
        <p className="font-semibold">Caller redirected to the {outcome.to}.</p>
      </section>
    )
  }

  // Dispatching when Saarthi suggests Verify or Non-emergency goes against it, so it asks why.
  const override = flag.suggested === 'VERIFY' || flag.suggested === 'NON_EMERGENCY'
  if (asking) {
    return (
      <form
        className="rounded-[18px] border-[1.5px] border-ink bg-paper p-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (reason.trim()) act('dispatch', reason.trim())
        }}
      >
        <p className="text-[15px]">
          Saarthi suggests <b>{FLAG_LABEL[flag.suggested]}</b>. Why are you sending an ambulance?
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {OVERRIDE_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={cn('rounded-full border px-2.5 py-1 text-[13px]', reason === r ? 'border-ink bg-ink text-paper' : 'border-ink/20 text-ink-2 hover:border-ink')}
            >
              {r}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="override-reason">
          Reason
        </label>
        <input
          id="override-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Or type a reason"
          autoFocus
          className="mt-2 w-full rounded-[10px] border-[1.5px] border-ink/25 bg-paper px-3 py-2 text-[14.5px] focus:border-ink focus:outline-none"
        />
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <Button onClick={() => reason.trim() && act('dispatch', reason.trim())} icon={<Ambulance className="size-4" aria-hidden="true" />} tone="primary" disabled={!reason.trim()}>
            Dispatch
          </Button>
          <Button onClick={() => setAsking(false)} tone="quiet">
            Cancel
          </Button>
        </div>
      </form>
    )
  }
  return (
    <Button
      onClick={() => (override ? setAsking(true) : act('dispatch'))}
      icon={<Ambulance className="size-5" aria-hidden="true" />}
      tone={override ? 'plain' : 'primary'}
      className="h-[58px] w-full rounded-[16px] text-[17px]"
    >
      {override ? 'Dispatch ambulance anyway' : 'Dispatch ambulance'}
    </Button>
  )
}
