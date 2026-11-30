import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, KeyRound } from 'lucide-react'
import { AppBar } from '@/components/AppBar'
import { FLAG_LABEL, type AppConfig, type DemoCall, type FlagName } from '@/console/types'
import { cn, fmtTime } from '@/lib/utils'

/* The demo launcher: six scripted calls, each showing a different thing Saarthi does. */

const FLAG_DOT: Record<FlagName, string> = {
  EMERGENCY: 'bg-siren',
  NON_EMERGENCY: 'bg-marigold',
  VERIFY: 'bg-verify',
  LINKED: 'bg-linked',
}

export default function Demo() {
  const [calls, setCalls] = useState<DemoCall[] | null>(null)
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([fetch('/api/demo-calls'), fetch('/api/config')])
      .then(async ([a, b]) => {
        if (!a.ok || !b.ok) throw new Error('bad response')
        const [callList, cfg] = await Promise.all([a.json(), b.json()])
        if (alive) {
          setCalls(callList)
          setConfig(cfg)
        }
      })
      .catch(() => alive && setError('Could not reach the Saarthi server. Start the backend on port 3000, then reload.'))
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="min-h-svh">
      <AppBar>
        <span className="rounded-full border border-ink/15 px-3 py-1 font-mono text-[11.5px] uppercase tracking-[0.12em] text-ink-2">Demo mode</span>
      </AppBar>
      <main className="mx-auto max-w-[1100px] px-5 pb-24 pt-14">
        <p className="eyebrow text-ink-3">Scripted calls · no keys needed</p>
        <h1 className="display mt-4 text-[clamp(44px,6vw,84px)]">
          Pick a call. <span className="it">Watch the desk.</span>
        </h1>
        <p className="mt-5 max-w-[620px] text-[18px] leading-[1.5] text-ink-2">
          Each call plays in real time on the call taker&rsquo;s screen: the transcript streams in, the form fills itself, the next question appears,
          and the flag updates with its reasons.
        </p>

        {error && <p className="mt-10 rounded-[14px] border-[1.5px] border-siren bg-siren-tint px-4 py-3 text-[15.5px]">{error}</p>}

        <ul className="mt-12">
          {(calls ?? []).map((call) => (
            <li key={call.call_id} className="rule last:border-b last:border-ink/15">
              <Link
                to={`/console/${call.call_id}`}
                className="group grid grid-cols-[56px_1fr_auto] items-center gap-x-5 gap-y-1 rounded-[14px] px-3 py-6 transition-colors hover:bg-ink/[0.04] md:grid-cols-[72px_1fr_200px_auto]"
              >
                <span className="display text-[clamp(44px,5vw,64px)] leading-none text-ink">{call.letter}</span>
                <span>
                  <span className="display block text-[clamp(24px,2.6vw,34px)]">{call.title}</span>
                  <span className="mt-1.5 block max-w-[520px] text-[15.5px] leading-[1.45] text-ink-2">{call.story}</span>
                </span>
                <span className="col-start-2 flex flex-col gap-1 text-[14px] md:col-start-auto">
                  <span className="flex items-center gap-2 font-semibold">
                    <span className={cn('size-3 rounded-full border border-ink/40', FLAG_DOT[call.expected_flag])} aria-hidden="true" />
                    {FLAG_LABEL[call.expected_flag]}
                  </span>
                  <span className="font-mono text-[11.5px] uppercase tracking-[0.1em] text-ink-3">
                    {fmtTime(call.duration_s)} · Hinglish
                  </span>
                </span>
                <span className="row-start-1 col-start-3 grid size-11 place-items-center rounded-[12px] border-[1.5px] border-ink bg-marigold transition-transform duration-300 group-hover:rotate-45 md:col-start-4">
                  <ArrowUpRight className="size-5" strokeWidth={2.4} aria-hidden="true" />
                  <span className="sr-only">Play call {call.letter}</span>
                </span>
              </Link>
            </li>
          ))}
          {!calls && !error && [0, 1, 2].map((n) => <li key={n} className="rule h-[110px] animate-pulse" />)}
        </ul>

        {config && (
          <section className="mt-16 rounded-[18px] border border-ink/12 bg-paper-2 p-5" aria-label="Live mode">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold">
              <KeyRound className="size-4.5" aria-hidden="true" /> Live mode
            </h2>
            <p className="mt-1 max-w-[640px] text-[15px] text-ink-2">
              The <Link to="/live" className="font-semibold underline underline-offset-4">live console</Link> takes a real call from the microphone or from
              typed lines. It uses two keys from the <code className="font-mono text-[13.5px]">.env</code> file. Demo calls work without them.
            </p>
            <ul className="mt-3 grid gap-2 text-[14.5px] md:grid-cols-2">
              {[
                { what: `Speech-to-text · ${config.stt.provider}`, env: config.stt.env, set: config.stt.key_set },
                { what: `Extraction · ${config.llm.provider} ${config.llm.model}`, env: config.llm.env, set: config.llm.key_set },
              ].map((k) => (
                <li key={k.env} className="flex items-center justify-between gap-3 rounded-[12px] border border-ink/12 bg-paper px-3 py-2">
                  <span>
                    {k.what}
                    <span className="block font-mono text-[12px] text-ink-3">{k.env}</span>
                  </span>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold', k.set ? 'bg-calm text-paper' : 'bg-verify text-ink')}>
                    {k.set ? 'Key set' : 'Key not set'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}
