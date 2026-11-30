import { useEffect, useState } from 'react'
import { Mic, MicOff, PhoneOff, PhoneOutgoing } from 'lucide-react'
import { AppBar } from '@/components/AppBar'
import { ConsoleView } from '@/console/ConsoleView'
import { FlagChip } from '@/console/Guide'
import type { ActionName, AppConfig } from '@/console/types'
import { useCall } from '@/console/useCall'
import { useMicrophone } from '@/console/useMicrophone'
import { cn, fmtTime } from '@/lib/utils'
import { LiveDot, useCallClock } from './Console'

/*
 * The live console: a real call instead of a script.
 *
 * The microphone turns on by itself when the call starts (the browser asks for permission the first
 * time). Speech goes through Gnani's speech-to-text; Claude, or the built-in rules, fills in the call
 * details; and the dispatcher decides. When the call ends, the report is shown.
 *
 * Nobody has to say who is speaking: Saarthi labels each line as dispatcher or caller from what is
 * said, and corrects earlier labels as the call goes on.
 *
 * If the speech-to-text connection drops in the middle of a call, the server reopens it by itself;
 * the microphone stays on throughout.
 */

const LANGUAGES: { id: string; label: string }[] = [
  { id: 'hinglish', label: 'Hindi + English (Hinglish)' },
  { id: 'hindi', label: 'हिंदी · Hindi' },
  { id: 'telugu', label: 'తెలుగు · Telugu' },
  { id: 'tamil', label: 'தமிழ் · Tamil' },
  { id: 'kannada', label: 'ಕನ್ನಡ · Kannada' },
  { id: 'bengali', label: 'বাংলা · Bengali' },
  { id: 'english', label: 'English (India)' },
]

// For testing without a microphone: open /live?typing=1 to get a box for typing lines.
const TYPING = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('typing')

function KeyNotSet({ text }: { text: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="size-2 rounded-full bg-siren" aria-hidden="true" />
      {text}
    </span>
  )
}

function Setup({ config, language, setLanguage, onStart, error }: { config: AppConfig | null; language: string; setLanguage: (v: string) => void; onStart: () => void; error: string | null }) {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-5 pb-24 pt-10">
      <h1 className="display text-[clamp(44px,6vw,84px)]">
        Take a call. <span className="it">For real.</span>
      </h1>
      <p className="mt-5 max-w-[560px] text-[18px] leading-[1.5] text-ink-2">
        Start the call and speak. Saarthi listens, fills in the call details, and tells you when something hasn&rsquo;t been asked. You decide what happens.
      </p>

      {error && <p className="mt-8 rounded-[14px] border-[1.5px] border-siren bg-siren-tint px-4 py-3 text-[15.5px]">{error}</p>}

      <div className="mt-10 flex flex-wrap items-end gap-3">
        <label className="block text-[13px] text-ink-2">
          Caller&rsquo;s language
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="indic mt-1 block h-[54px] rounded-[14px] border-[1.5px] border-ink/25 bg-paper px-3 text-[16px] text-ink focus:border-ink focus:outline-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={onStart}
          className="flex h-[54px] items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-marigold px-6 text-[17px] font-semibold transition-colors hover:bg-ink hover:text-paper"
        >
          <PhoneOutgoing className="size-5" aria-hidden="true" /> Start a call
        </button>
      </div>
      <p className="mt-4 text-[14px] text-ink-2">The microphone turns on when the call starts. Your browser will ask for permission the first time.</p>

      {/* Nothing is shown when both keys are set. A missing key is still said plainly. */}
      {config && (!config.stt.key_set || !config.llm.key_set) && (
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-ink-2">
          {!config.stt.key_set && <KeyNotSet text="Gnani key not set: the microphone can't be used" />}
          {!config.llm.key_set && <KeyNotSet text="Claude key not set: using built-in rules" />}
        </div>
      )}
    </main>
  )
}

export default function Live() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const [language, setLanguage] = useState('hinglish')
  const [started, setStarted] = useState(false)
  const [run, setRun] = useState(0)
  const [typed, setTyped] = useState('')

  useEffect(() => {
    fetch('/api/config')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setConfig)
      .catch(() => setConfigError('Could not reach the Saarthi server. Start it on port 3000, then reload.'))
  }, [])

  const { state, send, sendAudio } = useCall(started ? `/ws/live?language=${language}` : null, 1, run)
  const mic = useMicrophone(sendAudio)
  const clock = useCallClock(state.startedAt, 1, state.endedAt, 0)
  const live = state.status === 'live'
  const callId = state.meta?.call_id

  // As soon as a call is connected, ask the server to start speech-to-text. No button: the mic is always on.
  useEffect(() => {
    if (live && callId) send({ type: 'mic.start' })
  }, [live, callId, send])

  // Open the microphone once the server says speech-to-text is ready. Close it when the call is over.
  const sttOk = state.stt?.ok
  const micState = mic.state
  const startMic = mic.start
  const stopMic = mic.stop
  const over = state.status === 'ended' || state.status === 'dropped' || state.status === 'error'
  const sttFailed = !!state.stt && !state.stt.ok
  useEffect(() => {
    if (live && sttOk && micState === 'off') void startMic()
    if ((over || sttFailed) && micState === 'on') stopMic()
  }, [live, over, sttOk, sttFailed, micState, startMic, stopMic])

  const act = (action: ActionName, reason?: string) => send({ type: 'action', action, reason })
  const begin = () => {
    setStarted(true)
    // Asking here, on the click, is what makes the browser show its permission prompt straight away.
    if (config?.stt.key_set) void mic.start()
  }
  const endCall = () => {
    mic.stop()
    send({ type: 'end' })
  }
  const newCall = () => {
    mic.stop()
    setRun((n) => n + 1)
    if (config?.stt.key_set) void mic.start()
  }

  if (!started) {
    return (
      <div className="flex min-h-svh flex-col">
        <AppBar />
        <Setup config={config} language={language} setLanguage={setLanguage} onStart={begin} error={configError} />
      </div>
    )
  }

  const listening = micState === 'on' && !!sttOk
  let micLine: { text: string; bad: boolean; retry?: boolean }
  if (micState === 'denied') micLine = { text: 'The microphone is blocked. Click the microphone icon in the address bar, choose Allow, then try again.', bad: true, retry: true }
  else if (micState === 'unsupported') micLine = { text: 'This browser can’t use the microphone on this page. Open it in Chrome at http://localhost:3000.', bad: true }
  else if (state.stt && !state.stt.ok) micLine = { text: state.stt.message ?? 'Speech-to-text is not available.', bad: true }
  else if (listening && state.stt?.reconnecting) micLine = { text: 'Reconnecting speech-to-text. Keep talking, nothing is lost.', bad: false }
  else if (listening) micLine = { text: 'Listening. Saarthi works out who is the dispatcher and who is the caller.', bad: false }
  else micLine = { text: 'Turning the microphone on…', bad: false }

  const extractor = state.extractor
  return (
    <div className="flex h-svh min-h-[620px] flex-col bg-paper-2">
      <AppBar>
        {live ? (
          <button type="button" onClick={endCall} className="flex items-center gap-1.5 rounded-[12px] border-[1.5px] border-siren bg-siren px-3.5 py-2 text-[14px] font-semibold text-paper hover:border-ink hover:bg-ink">
            <PhoneOff className="size-4" aria-hidden="true" /> End call
          </button>
        ) : (
          <button type="button" onClick={newCall} className="flex items-center gap-1.5 rounded-[12px] border-[1.5px] border-ink bg-marigold px-3.5 py-2 text-[14px] font-semibold hover:bg-ink hover:text-paper">
            <PhoneOutgoing className="size-4" aria-hidden="true" /> New call
          </button>
        )}
      </AppBar>
      <ConsoleView
        state={state}
        act={act}
        emptyText="Listening for the first words. Answer the call: “108 emergency, boliye kya hua hai?”"
        strip={
          <>
            <h1 className="text-[17px] font-semibold">Live call</h1>
            <span className="flex items-center gap-2 font-mono text-[14px] tabular-nums">
              <LiveDot live={live} />
              {fmtTime(clock)}
            </span>
            {state.meta && <span className="font-mono text-[13.5px] tabular-nums text-ink-2">{state.meta.caller_phone}</span>}
            <FlagChip state={state} />
            {extractor?.error && <span className="text-[13px] text-siren">{extractor.error}</span>}
          </>
        }
        composer={
          live ? (
            <div>
              <div className="flex items-center gap-3 text-[13.5px]" role="status">
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', listening ? 'bg-siren text-paper' : micLine.bad ? 'bg-siren-tint text-siren' : 'bg-sand text-ink-2')}>
                  {listening ? <Mic className="size-4" aria-hidden="true" /> : <MicOff className="size-4" aria-hidden="true" />}
                </span>
                {listening && (
                  <span className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-sand" aria-hidden="true">
                    <span className="block h-full rounded-full bg-siren transition-[width] duration-100" style={{ width: `${Math.round(mic.level * 100)}%` }} />
                  </span>
                )}
                <span className={micLine.bad ? 'text-siren' : 'text-ink-2'}>{micLine.text}</span>
                {micLine.retry && (
                  <button type="button" onClick={() => void mic.start()} className="ml-auto shrink-0 rounded-[10px] border-[1.5px] border-ink bg-paper px-3 py-1.5 font-semibold hover:bg-ink hover:text-paper">
                    Try again
                  </button>
                )}
              </div>
              {TYPING && (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!typed.trim()) return
                    send({ type: 'text', text: typed.trim() })
                    setTyped('')
                  }}
                >
                  <label className="sr-only" htmlFor="test-line">
                    Test line
                  </label>
                  <input
                    id="test-line"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder="Testing only: type a line and press Enter"
                    className="indic h-[38px] min-w-0 flex-1 rounded-[10px] border border-dashed border-ink/30 bg-paper px-3 text-[14.5px] focus:border-ink focus:outline-none"
                  />
                </form>
              )}
            </div>
          ) : undefined
        }
      />
    </div>
  )
}
