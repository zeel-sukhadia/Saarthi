/* The shapes of the events the server sends over the call WebSocket, and the console's state built from them. */

export type FlagName = 'EMERGENCY' | 'NON_EMERGENCY' | 'VERIFY' | 'LINKED'

export type AlertSpan = { phrase: string; tier: 'danger' | 'incident'; start: number; end: number }

export type Line = {
  id: number
  speaker: 'caller' | 'ero'
  text: string
  t_start: number
  final: boolean
  words?: { w: string; conf: number }[]
  alerts?: AlertSpan[]
}

export type AudioTag = { kind: string; t: number; note: string | null }

export type Evidence = { quote: string; t: number; line_id: number | null }
export type FormField = { value: unknown; evidence: Evidence | null; confidence: number | null }

export type ChecklistItem = {
  key: string
  label: string
  status: 'known' | 'missing' | 'unknown'
  value: string | null
  evidence_t: number | null
  line_id: number | null
}

export type Ask = { key: string; label: string; question_hi: string; question_en: string }

export type Reason = { text: string; t: number | null }

export type Flag = {
  flag: FlagName
  basis: string
  reasons: Reason[]
  score: number
  threshold: number
  breakdown: { label: string; points: number }[]
  pending_suggestion: FlagName | null
  redirect_to: string | null
  /** What the rules alone say, before the dispatcher's decisions are applied. */
  suggested: FlagName
  history: { t: number; flag: FlagName; reason: string }[]
}

export type Link = {
  incident_id: string
  opened_at: string
  summary: string
  location: string
  ambulance: { id: string; status: string; eta_min: number }
  new_facts: { field: string; value: unknown; label: string; quote: string; t: number }[]
}

export type Meta = {
  call_id: string
  letter: string
  title: string
  language: string
  caller_phone: string
  history: { prank_count: number; last_calls: string[]; watchlist_until: string | null }
  extractor: 'rules' | 'claude'
  live: boolean
  stt_key_set: boolean
  llm_key_set: boolean
}

/** Something the dispatcher did. `override` is true when it went against Saarthi's suggestion. */
export type EroAction = { t: number; action: string; saarthi_suggested: FlagName; reason: string | null; override: boolean }

export type Brief = {
  category: string
  triage_tier: string
  location: string | null
  patients_count: number | null
  risks: string[]
  known: { label: string; value: string | null }[]
  check_on_scene: string[]
  critical_words: string[]
  summary: string | null
  callback_number: string | null
}

export type Incident = {
  incident_id: string
  opened_at: string
  status: string
  location: string
  summary: string
  ambulance: { id: string; status: string; eta_min: number }
}

export type Outcome =
  | { type: 'dispatched'; t: number; incident: Incident | null; brief: Brief; callback_t?: number }
  | { type: 'prank'; t: number; watchlist_until: string | null; callback_t?: number }
  | { type: 'redirected'; t: number; to: string; callback_t?: number }
  | { type: 'callback'; t: number; callback_t?: number }

export type ActionName = 'dispatch' | 'confirm_prank' | 'confirm_downgrade' | 'redirect' | 'callback'

/** The report the server builds when a call ends. */
export type Report = {
  call_id: string
  title: string
  duration_s: number
  language: string | null
  caller_phone: string
  ended_at: string
  dropped: boolean
  banner: { flag: FlagName; ending: string; reasons: Reason[] }
  triage: { flag: FlagName; tier: string | null; score: number; threshold: number; breakdown: { label: string; points: number }[]; history: { t: number; flag: FlagName; reason: string }[] }
  distress: { level: string; note: string; peak_t: number | null; peak_quote: string | null }
  dispatch: { dispatched: boolean; t: number | null; ambulance: string | null; incident_id: string | null; location_t: number | null; core_filled: number; core_total: number }
  timeline: { duration_s: number; bands: { from: number; to: number; level: 'calm' | 'stressed' | 'panicked' }[]; markers: { t: number; label: string; kind: 'critical' | 'fact' | 'audio' | 'flag' | 'decision' }[] }
  summary: string
  summary_source: string
  captured: { label: string; value: string; t: number | null; line_id: number | null; quote: string | null }[]
  actions: EroAction[]
  transcript: { id: number; speaker: 'caller' | 'ero'; text: string; t: number; alerts: AlertSpan[] }[]
  audio_tags: AudioTag[]
}

/** econnecting is true for the moment it takes to reopen a dropped speech-to-text connection. */
export type SttStatus = { ok: boolean; listening: boolean; message: string | null; code?: string; reconnecting?: boolean }
export type ExtractorStatus = { source: 'rules' | 'claude'; busy: boolean; error: string | null }

export type Summary = {
  flag: FlagName
  category: string
  triage_tier: string
  location: string | null
  patients_count: number | null
  critical_words: string[]
  callback_number: string | null
  missing: string[]
}

export type Toast = { id: number; phrase: string; tier: 'danger' | 'incident'; t: number; line_id: number }

export type CallState = {
  status: 'connecting' | 'live' | 'ended' | 'dropped' | 'error'
  error: string | null
  meta: Meta | null
  duration: number
  speed: number
  /** When the call started, on this computer's clock (ms). */
  startedAt: number | null
  /** The call time at which it ended or dropped. */
  endedAt: number | null
  lines: Line[]
  tags: AudioTag[]
  form: Record<string, FormField>
  checklist: ChecklistItem[]
  ask: Ask | null
  flag: Flag | null
  link: Link | null
  toasts: Toast[]
  summary: Summary | null
  /** What the dispatcher has done, and how the call was resolved. */
  actions: EroAction[]
  outcome: Outcome | null
  /** When the ambulance was dispatched, on this computer's clock (ms), for the ETA countdown. */
  dispatchedAt: number | null
  stt: SttStatus | null
  extractor: ExtractorStatus | null
  report: Report | null
}

export type DemoCall = {
  call_id: string
  letter: string
  title: string
  story: string
  language: string
  expected_flag: FlagName
  duration_s: number
  caller_phone: string
}

export type AppConfig = {
  mode: string
  verify_threshold: number
  stt: { provider: string; env: string; key_set: boolean }
  llm: { provider: string; model: string; env: string; key_set: boolean }
}

export const FLAG_LABEL: Record<FlagName, string> = {
  EMERGENCY: 'Emergency',
  NON_EMERGENCY: 'Non-emergency',
  VERIFY: 'Verify',
  LINKED: 'Linked',
}
