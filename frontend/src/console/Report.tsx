import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cn, fmtTime } from '@/lib/utils'
import { FLAG_DOT, TimeChip } from './Guide'
import { Transcript } from './Transcript'
import { FLAG_LABEL, type FlagName, type Line, type Report as ReportData } from './types'

/*
 * The call report, shown when a call ends. It answers four questions, top to bottom:
 * what was this call and how did it end, how was it flagged, how did the caller sound, and how fast
 * was help sent. Every timestamp jumps to that moment in the transcript.
 */

const BANNER: Record<FlagName, string> = {
  EMERGENCY: 'border-siren bg-siren-tint',
  NON_EMERGENCY: 'border-marigold bg-marigold-tint',
  VERIFY: 'border-ink/40 bg-verify',
  LINKED: 'border-linked bg-linked-tint',
}
const BAND = { panicked: 'bg-siren', stressed: 'bg-marigold', calm: 'bg-calm' }
const MARKER = { critical: 'bg-siren', fact: 'bg-linked', audio: 'bg-ink-3', flag: 'bg-ink-3', decision: 'bg-ink' }
const LANGUAGE: Record<string, string> = { 'hi-en': 'Hinglish', hinglish: 'Hinglish', hindi: 'Hindi', english: 'English', telugu: 'Telugu', tamil: 'Tamil', kannada: 'Kannada', bengali: 'Bengali' }

function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="rounded-[18px] border border-ink/12 bg-paper p-5">
      <h2 className="eyebrow text-ink-3">{label}</h2>
      {children}
    </section>
  )
}

export function Report({ report, actions }: { report: ReportData; actions?: ReactNode }) {
  const [highlight, setHighlight] = useState<number | null>(null)
  const clear = useRef<number | undefined>(undefined)
  const lines = useMemo<Line[]>(
    () => report.transcript.map((l) => ({ id: l.id, speaker: l.speaker, text: l.text, t_start: l.t, final: true, alerts: l.alerts })),
    [report.transcript],
  )
  const jump = useCallback(
    (t: number | null, lineId?: number | null) => {
      let id = lineId ?? null
      if (id === null && t !== null) {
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

  const total = Math.max(report.timeline.duration_s, 1)
  const pct = (t: number) => `${Math.min(100, Math.max(0, (t / total) * 100))}%`
  const { triage, distress, dispatch } = report
  const flag = report.banner.flag

  return (
    // The whole report scrolls as one page, with the scroll bar at the edge of the window. Nothing
    // inside it scrolls on its own.
    <div className="quiet-scroll min-h-0 w-full flex-1 overflow-y-auto">
    <main className="mx-auto w-full max-w-[1180px] px-5 pb-20 pt-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow text-ink-3">Call report</p>
          <h1 className="display mt-2 text-[clamp(34px,4.4vw,56px)]">{report.title}</h1>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14.5px] text-ink-2">
            <span className="font-mono tabular-nums">{fmtTime(report.duration_s)}</span>
            {report.language && <span>{LANGUAGE[report.language] ?? report.language}</span>}
            <span className="font-mono tabular-nums">{report.caller_phone}</span>
            <span>{report.ended_at}</span>
          </p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>

      {/* how it ended, and why it was flagged this way */}
      <section className={cn('mt-6 rounded-[18px] border-[1.5px] p-5', BANNER[flag])}>
        <p className="flex items-center gap-2.5 text-[19px] font-semibold leading-snug">
          <span className={cn('size-3.5 shrink-0 rounded-full border-[1.5px] border-ink', FLAG_DOT[flag])} aria-hidden="true" />
          {FLAG_LABEL[flag]} · {report.banner.ending}
        </p>
        {report.actions.length === 0 && flag !== 'LINKED' && (
          <p className="mt-1 text-[14.5px] text-ink-2">Nothing was decided before the call ended. Go back to the call screen to dispatch, redirect or confirm.</p>
        )}
        <ul className="mt-3 space-y-1.5 text-[15px]">
          {report.banner.reasons.map((r, i) => (
            <li key={i} className="flex items-start justify-between gap-4">
              <span>{r.text}</span>
              {r.t !== null && <TimeChip t={r.t} onClick={() => jump(r.t)} />}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card label="Flag">
          <p className="display mt-2 text-[34px]">{FLAG_LABEL[triage.flag]}</p>
          {triage.tier && <span className="mt-1 inline-block rounded-full bg-ink px-2.5 py-0.5 text-[12.5px] font-semibold text-paper">{triage.tier}</span>}
          <p className="mt-3 text-[14.5px] text-ink-2">
            Suspicion score {triage.score} of {triage.threshold} needed to ask for a check.
          </p>
          {triage.history.length > 1 && (
            <p className="mt-2 font-mono text-[12px] text-ink-2">{triage.history.map((h) => `${fmtTime(h.t)} ${FLAG_LABEL[h.flag]}`).join(' → ')}</p>
          )}
        </Card>

        <Card label="Caller">
          <p className="display mt-2 text-[34px]">{distress.level}</p>
          {distress.peak_t !== null && (
            <p className="mt-1 flex items-center gap-2 text-[13.5px]">
              <span className="rounded-full bg-siren px-2.5 py-0.5 text-[12.5px] font-semibold text-paper">Peak</span>
              <TimeChip t={distress.peak_t} onClick={() => jump(distress.peak_t)} />
            </p>
          )}
          {distress.peak_quote && <p className="mt-2 text-[14.5px]">&ldquo;{distress.peak_quote}&rdquo;</p>}
          <p className="mt-2 text-[14.5px] text-ink-2">{distress.note}</p>
          <p className="mt-2 text-[12px] text-ink-3">Estimated from the caller&rsquo;s words, not their voice.</p>
        </Card>

        <Card label="Time to dispatch">
          <p className="display mt-2 font-mono text-[34px] tabular-nums">{dispatch.dispatched && dispatch.t !== null ? fmtTime(dispatch.t) : 'Not sent'}</p>
          {dispatch.dispatched ? (
            <span className={cn('mt-1 inline-block rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold text-paper', (dispatch.t ?? 0) <= 180 ? 'bg-calm' : 'bg-siren')}>
              {(dispatch.t ?? 0) <= 180 ? 'Inside the 3-minute target' : 'Over the 3-minute target'}
            </span>
          ) : (
            <span className="mt-1 inline-block rounded-full bg-verify px-2.5 py-0.5 text-[12.5px] font-semibold">No ambulance</span>
          )}
          <p className="mt-3 text-[14.5px] text-ink-2">
            {dispatch.location_t !== null ? `Location captured at ${fmtTime(dispatch.location_t)}. ` : 'Location was not captured. '}
            Saarthi filled {dispatch.core_filled} of {dispatch.core_total} key fields without typing.
          </p>
          {dispatch.ambulance && <p className="mt-2 font-mono text-[12px] text-ink-2">{dispatch.ambulance} · incident #{dispatch.incident_id}</p>}
        </Card>
      </div>

      {/* the call over time */}
      <section className="mt-4 rounded-[18px] border border-ink/12 bg-paper p-5">
        <h2 className="text-[17px] font-semibold">How the call went</h2>
        <p className="text-[14px] text-ink-2">Pick a label to jump to that moment.</p>
        <div className="relative mt-[76px]">
          <div className="relative h-3.5 overflow-hidden rounded-full bg-sand">
            {report.timeline.bands.map((b, i) => (
              <span key={i} className={cn('absolute inset-y-0', BAND[b.level])} style={{ left: pct(b.from), width: `${((b.to - b.from) / total) * 100}%` }} />
            ))}
          </div>
          {report.timeline.markers.map((m, i) => (
            <button
              key={i}
              type="button"
              onClick={() => jump(m.t)}
              className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: pct(m.t), height: i % 2 ? 46 : 74 }}
            >
              <span className="whitespace-nowrap rounded-md border border-ink/15 bg-paper px-1.5 py-px text-[11.5px] hover:border-ink">
                {m.label} · {fmtTime(m.t)}
              </span>
              <span className={cn('w-[2px] flex-1', MARKER[m.kind])} />
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[11.5px] tabular-nums text-ink-3">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f}>{fmtTime(total * f)}</span>
          ))}
        </div>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-siren" /> Panicked</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-marigold" /> Stressed</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-calm" /> Calm</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-[2px] bg-siren" /> Danger word</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-[2px] bg-linked" /> Fact captured</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-[2px] bg-ink" /> Decision</span>
        </p>
      </section>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <section className="rounded-[18px] border border-ink/12 bg-paper p-5">
            <h2 className="text-[17px] font-semibold">Summary</h2>
            <p className="mt-2 text-[15.5px] leading-[1.6]">{report.summary}</p>
            <p className="mt-2 text-[12px] text-ink-3">{report.summary_source === 'claude' ? 'Written by Claude from the transcript.' : 'Written from the captured facts.'}</p>
          </section>

          <section className="rounded-[18px] border border-ink/12 bg-paper p-5">
            <h2 className="text-[17px] font-semibold">What Saarthi captured</h2>
            {report.captured.length === 0 ? (
              <p className="mt-2 text-[14.5px] text-ink-2">Nothing was captured on this call.</p>
            ) : (
              <dl className="mt-1">
                {report.captured.map((c) => (
                  <div key={c.label} className="rule flex items-center justify-between gap-4 py-2 first:border-t-0">
                    <dt className="text-[14px] text-ink-3">{c.label}</dt>
                    <dd className="flex items-center gap-2 text-right text-[15px] font-semibold">
                      <span title={c.quote ? `“${c.quote}”` : undefined}>{c.value}</span>
                      {c.t !== null && <TimeChip t={c.t} onClick={() => jump(c.t, c.line_id)} />}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          {report.actions.length > 0 && (
            <section className="rounded-[18px] border border-ink/12 bg-paper p-5">
              <h2 className="text-[17px] font-semibold">The dispatcher&rsquo;s decisions</h2>
              <ul className="mt-1">
                {report.actions.map((a, i) => (
                  <li key={i} className="rule py-2 text-[14.5px] first:border-t-0">
                    <p className="flex items-start justify-between gap-3">
                      <span>
                        {ACTION_LABEL[a.action] ?? a.action}
                        {a.override && <span className="ml-2 rounded bg-marigold px-1.5 py-px font-mono text-[10.5px] uppercase tracking-[0.08em]">Override</span>}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-3">{fmtTime(a.t)}</span>
                    </p>
                    {a.override && <p className="text-[13.5px] text-ink-2">Saarthi had suggested {FLAG_LABEL[a.saarthi_suggested]}.</p>}
                    {a.reason && <p className="text-[13.5px] text-ink-2">Reason: {a.reason}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <section className="rounded-[18px] border border-ink/12 bg-paper">
          <h2 className="px-5 pt-5 text-[17px] font-semibold">Transcript</h2>
          <p className="px-5 text-[13.5px] text-ink-2">Danger words are in red.</p>
          <div className="mt-2">
            <Transcript lines={lines} tags={report.audio_tags} highlight={highlight} follow={false} scroll={false} />
          </div>
        </section>
      </div>
    </main>
    </div>
  )
}

const ACTION_LABEL: Record<string, string> = {
  dispatch: 'Dispatched an ambulance',
  confirm_prank: 'Confirmed a prank',
  confirm_downgrade: 'Confirmed stepping down from Emergency',
  redirect: 'Redirected the caller',
  callback: 'Called the number back',
}
