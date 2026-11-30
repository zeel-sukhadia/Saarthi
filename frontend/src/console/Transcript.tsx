import { useEffect, useMemo, useRef } from 'react'
import { cn, fmtTime } from '@/lib/utils'
import type { AudioTag, Line } from './types'

/*
 * The live transcript. Lines arrive word by word and are then replaced by their final version.
 * In a final line: danger words are red, incident words are underlined in red, and words the
 * speech-to-text was unsure about are highlighted (hover to see how sure it was).
 * Background sounds appear in place as tags, like [laughter 0:42].
 */

const LOW_CONFIDENCE = 0.7

type Piece = { text: string; alert: 'danger' | 'incident' | null; conf: number | null }

/** Splits a final line into runs of words that share the same styling. */
function pieces(line: Line): Piece[] {
  if (!line.final) return [{ text: line.text, alert: null, conf: null }]
  // A line without word-level data (for example, in a call report) is still split so danger words can be coloured.
  const words = line.words ?? line.text.split(/\s+/).filter(Boolean).map((w) => ({ w, conf: 1 }))
  const out: Piece[] = []
  let cursor = 0
  for (const word of words) {
    const start = line.text.indexOf(word.w, cursor)
    const end = start + word.w.length
    cursor = end
    const hit = line.alerts?.find((a) => a.start < end && start < a.end)
    const alert = hit ? hit.tier : null
    const conf = word.conf < LOW_CONFIDENCE ? word.conf : null
    const last = out[out.length - 1]
    if (last && last.alert === alert && last.conf === conf) last.text += ` ${word.w}`
    else out.push({ text: word.w, alert, conf })
  }
  return out
}

type Row = { kind: 'line'; t: number; line: Line } | { kind: 'tag'; t: number; tag: AudioTag }

export function Transcript({
  lines,
  tags,
  highlight,
  follow = true,
  scroll = true,
  empty = 'Waiting for the call to connect…',
}: {
  lines: Line[]
  tags: AudioTag[]
  highlight: number | null
  /** Keep the newest line in view as the call goes on. Off for a finished call. */
  follow?: boolean
  /** Scroll inside its own box (the live console). Off in the report, where the whole page scrolls. */
  scroll?: boolean
  empty?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const rows = useMemo<Row[]>(
    () =>
      [...lines.map((line) => ({ kind: 'line' as const, t: line.t_start, line })), ...tags.map((tag) => ({ kind: 'tag' as const, t: tag.t, tag }))].sort(
        (a, b) => a.t - b.t,
      ),
    [lines, tags],
  )

  // Follow the conversation as it grows, unless the dispatcher is looking at an older line.
  const lastText = lines.length ? lines[lines.length - 1].text : ''
  useEffect(() => {
    if (highlight !== null || !follow) return
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [rows.length, lastText, highlight, follow])

  useEffect(() => {
    if (highlight === null) return
    box.current?.querySelector(`[data-line="${highlight}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [highlight])

  return (
    <div ref={box} className={cn('px-4 pb-6', scroll && 'quiet-scroll h-full overflow-y-auto')} aria-live={scroll ? 'polite' : undefined} aria-label="Call transcript">
      {rows.length === 0 && <p className="pt-4 text-[15px] text-ink-3">{empty}</p>}
      {rows.map((row) =>
        row.kind === 'tag' ? (
          <p key={`tag-${row.tag.kind}-${row.t}`} className="my-2 ml-[52px] font-mono text-[12px] text-ink-2">
            <span className="rounded bg-verify px-1.5 py-0.5">
              [{row.tag.kind.replace('_', ' ')} {fmtTime(row.t)}]
            </span>
            {row.tag.note && <span className="ml-2 text-ink-3">{row.tag.note}</span>}
          </p>
        ) : (
          <div
            key={row.line.id}
            data-line={row.line.id}
            className={cn(
              'grid grid-cols-[40px_1fr] gap-3 rounded-[10px] px-2 py-2 transition-colors duration-500',
              highlight === row.line.id && 'bg-linked-tint',
            )}
          >
            <span className="pt-[3px] font-mono text-[11.5px] tabular-nums text-ink-3">{fmtTime(row.line.t_start)}</span>
            <div>
              <span
                className={cn(
                  'font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em]',
                  row.line.speaker === 'caller' ? 'text-siren' : 'text-linked',
                )}
              >
                {row.line.speaker === 'caller' ? 'Caller' : 'Dispatcher'}
              </span>
              <p className={cn('text-[15.5px] leading-[1.5]', !row.line.final && 'text-ink-2')}>
                {pieces(row.line).map((p, i) => (
                  <span key={i}>
                    {i > 0 && ' '}
                    <span
                      title={p.conf !== null ? `Speech-to-text confidence ${p.conf.toFixed(2)}. Please confirm.` : undefined}
                      className={cn(
                        p.alert === 'danger' && 'rounded bg-siren-tint px-1 font-semibold text-siren',
                        p.alert === 'incident' && 'font-semibold text-siren underline decoration-siren/40 underline-offset-4',
                        p.conf !== null && 'cursor-help border-b-2 border-dashed border-marigold bg-marigold-tint px-0.5',
                      )}
                    >
                      {p.text}
                    </span>
                  </span>
                ))}
                {!row.line.final && <span className="caret ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.15em] bg-ink" aria-hidden="true" />}
              </p>
            </div>
          </div>
        ),
      )}
    </div>
  )
}
