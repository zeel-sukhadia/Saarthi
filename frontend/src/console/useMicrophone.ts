import { useCallback, useEffect, useRef, useState } from 'react'

/*
 * Captures the microphone and hands it over as raw audio in the shape Gnani's speech-to-text wants:
 * 16 kHz, 16-bit, mono, in frames of 512 samples (1,024 bytes), at real-time pace.
 * The audio is tapped with a tiny AudioWorklet and never recorded or stored in the browser.
 */

const TARGET_RATE = 16000
const FRAME_SAMPLES = 512

const WORKLET = `
class SaarthiTap extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (channel) this.port.postMessage(channel.slice(0))
    return true
  }
}
registerProcessor('saarthi-tap', SaarthiTap)
`

export type MicState = 'off' | 'starting' | 'on' | 'denied' | 'unsupported'

export function useMicrophone(onFrame: (pcm: ArrayBuffer) => void) {
  const [state, setState] = useState<MicState>('off')
  const [level, setLevel] = useState(0)
  const sink = useRef(onFrame)
  sink.current = onFrame
  const session = useRef<{ stream: MediaStream; context: AudioContext } | null>(null)

  const stop = useCallback(() => {
    attempt.current++ // a start still waiting for permission must not switch the microphone on afterwards
    starting.current = false
    const s = session.current
    session.current = null
    if (s) {
      s.stream.getTracks().forEach((track) => track.stop())
      void s.context.close()
    }
    setLevel(0)
    setState((prev) => (prev === 'denied' || prev === 'unsupported' ? prev : 'off'))
  }, [])

  // Each start gets a number. A start that is overtaken (by stop, or by another start) gives up its
  // microphone instead of leaving a second one running and sending the audio twice.
  const attempt = useRef(0)
  const starting = useRef(false)

  const start = useCallback(async () => {
    if (session.current || starting.current) return
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
      setState('unsupported')
      return
    }
    const mine = ++attempt.current
    starting.current = true
    setState('starting')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    } catch {
      if (mine === attempt.current) {
        starting.current = false
        setState('denied')
      }
      return
    }
    // Ask for 16 kHz directly; browsers that ignore the request are handled by resampling below.
    const context = new AudioContext({ sampleRate: TARGET_RATE })
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
    try {
      await context.audioWorklet.addModule(url)
    } catch {
      stream.getTracks().forEach((track) => track.stop())
      void context.close()
      if (mine === attempt.current) {
        starting.current = false
        setState('unsupported')
      }
      return
    } finally {
      URL.revokeObjectURL(url)
    }
    if (mine !== attempt.current) {
      // Stopped while the browser was still asking for permission: let this microphone go.
      stream.getTracks().forEach((track) => track.stop())
      void context.close()
      return
    }
    starting.current = false
    const source = context.createMediaStreamSource(stream)
    const tap = new AudioWorkletNode(context, 'saarthi-tap')

    const step = context.sampleRate / TARGET_RATE
    let position = 0 // where the next 16 kHz sample falls in the incoming audio
    const frame = new Int16Array(FRAME_SAMPLES)
    let filled = 0
    let lastLevel = 0

    tap.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const input = event.data
      let energy = 0
      for (let i = 0; i < input.length; i++) energy += input[i] * input[i]
      const now = performance.now()
      if (now - lastLevel > 90) {
        lastLevel = now
        setLevel(Math.min(1, Math.sqrt(energy / input.length) * 6))
      }
      while (position < input.length) {
        const i = Math.floor(position)
        const next = Math.min(i + 1, input.length - 1)
        const sample = input[i] + (input[next] - input[i]) * (position - i)
        frame[filled++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)))
        if (filled === FRAME_SAMPLES) {
          sink.current(frame.buffer.slice(0))
          filled = 0
        }
        position += step
      }
      position -= input.length
    }
    source.connect(tap)
    session.current = { stream, context }
    setState('on')
  }, [])

  useEffect(() => stop, [stop])
  return { state, level, start, stop }
}
