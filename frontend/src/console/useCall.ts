import { useCallback, useEffect, useReducer, useRef } from 'react'
import type { CallState, Line } from './types'

/*
 * Connects to one call on the server and keeps the console's state up to date from the events it sends.
 * The same hook serves scripted demo calls and live calls: only the address differs.
 * The server decides everything; this hook only records what it is told and passes the call taker's
 * buttons (and, on a live call, microphone audio) back.
 */

type ServerEvent = { type: string } & Record<string, any>
type Action = { kind: 'event'; event: ServerEvent } | { kind: 'reset'; speed: number } | { kind: 'error'; message: string } | { kind: 'dismiss'; id: number }

const initial = (speed: number): CallState => ({
  status: 'connecting',
  error: null,
  meta: null,
  duration: 0,
  speed,
  startedAt: null,
  endedAt: null,
  lines: [],
  tags: [],
  form: {},
  checklist: [],
  ask: null,
  flag: null,
  link: null,
  toasts: [],
  summary: null,
  actions: [],
  outcome: null,
  dispatchedAt: null,
  stt: null,
  extractor: null,
  report: null,
})

function upsertLine(lines: Line[], next: Line): Line[] {
  const at = lines.findIndex((l) => l.id === next.id)
  if (at === -1) return [...lines, next]
  const copy = lines.slice()
  copy[at] = next
  return copy
}

function reduce(state: CallState, action: Action): CallState {
  if (action.kind === 'reset') return initial(action.speed)
  if (action.kind === 'error') return { ...state, status: 'error', error: action.message }
  if (action.kind === 'dismiss') return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) }

  const e = action.event
  switch (e.type) {
    case 'call.meta':
      return { ...state, meta: e as any }
    case 'call.started':
      return { ...state, status: 'live', duration: e.duration_s, speed: e.speed, startedAt: performance.now() }
    case 'transcript.partial':
      return { ...state, lines: upsertLine(state.lines, { id: e.id, speaker: e.speaker, text: e.text, t_start: e.t_start, final: false }) }
    case 'transcript.final':
      return {
        ...state,
        lines: upsertLine(state.lines, { id: e.id, speaker: e.speaker, text: e.text, t_start: e.t_start, final: true, words: e.words, alerts: e.alerts }),
      }
    case 'transcript.relabel':
      // Claude worked out that this line was said by the other person.
      return { ...state, lines: state.lines.map((l) => (l.id === e.id ? { ...l, speaker: e.speaker, alerts: e.alerts } : l)) }
    case 'transcript.drop':
      return { ...state, lines: state.lines.filter((l) => l.final || l.id !== e.id) }
    case 'audio.event':
      return { ...state, tags: [...state.tags, { kind: e.kind, t: e.t, note: e.note }] }
    case 'alert.critical':
      return state // danger words are shown in red in the conversation itself; no pop-ups
    case 'form.update':
      return { ...state, form: { ...state.form, [e.field]: { value: e.value, evidence: e.evidence, confidence: e.confidence } } }
    case 'checklist.update':
      return { ...state, checklist: e.items }
    case 'asknext.update':
      return { ...state, ask: e.key ? { key: e.key, label: e.label, question_hi: e.question_hi, question_en: e.question_en } : null }
    case 'flag.update':
      return { ...state, flag: e as any }
    case 'link.update':
      return { ...state, link: e as any }
    case 'ero.update':
      return {
        ...state,
        actions: e.actions,
        outcome: e.outcome,
        dispatchedAt: e.outcome?.type === 'dispatched' ? (state.dispatchedAt ?? performance.now()) : state.dispatchedAt,
      }
    case 'stt.status':
      return { ...state, stt: { ok: e.ok, listening: e.listening, message: e.message, code: e.code, reconnecting: !!e.reconnecting } }
    case 'extractor.status':
      return { ...state, extractor: { source: e.source, busy: e.busy, error: e.error } }
    case 'report.update':
      return { ...state, report: e.report }
    case 'call.dropped':
      return { ...state, status: 'dropped', endedAt: e.t, summary: e.captured_summary }
    case 'call.ended':
      return { ...state, status: 'ended', endedAt: e.t, summary: e.summary }
    case 'error':
      return { ...state, status: 'error', error: e.message }
    default:
      return state
  }
}

/**
 * @param path  the WebSocket path, such as "/ws/call/demo-accident?speed=1" or "/ws/live?language=hinglish";
 *              null means "not connected yet".
 * @param run   change this number to hang up and start again.
 */
export function useCall(path: string | null, speed: number, run: number) {
  const [state, dispatch] = useReducer(reduce, speed, initial)
  const socket = useRef<WebSocket | null>(null)

  useEffect(() => {
    dispatch({ kind: 'reset', speed })
    if (path === null) return
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${scheme}://${window.location.host}${path}`)
    ws.binaryType = 'arraybuffer'
    socket.current = ws
    let closing = false
    ws.onmessage = (m) => dispatch({ kind: 'event', event: JSON.parse(m.data) as ServerEvent })
    ws.onerror = () => {
      if (!closing) dispatch({ kind: 'error', message: 'Could not reach the Saarthi server. Is it running on port 3000?' })
    }
    ws.onclose = () => {
      if (!closing) dispatch({ kind: 'error', message: 'The connection to the Saarthi server closed.' })
    }
    return () => {
      closing = true
      socket.current = null
      ws.close()
    }
  }, [path, speed, run])

  const send = useCallback((message: Record<string, unknown>) => {
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
  }, [])
  const sendAudio = useCallback((pcm: ArrayBuffer) => {
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(pcm)
  }, [])
  const dismissToast = useCallback((id: number) => dispatch({ kind: 'dismiss', id }), [])
  return { state, send, sendAudio, dismissToast }
}
