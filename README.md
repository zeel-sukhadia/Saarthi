# Saarthi

**A silent speech-to-text copilot for India's 108 ambulance call takers.**

Saarthi listens to an emergency call alongside the call taker. While the caller is still talking, it turns frightened, mixed-language speech into the dispatch form the centre already uses, shows what to ask next, and flags doubtful calls without ever rejecting one.

> A hackathon prototype (Wispr × Scaler). Every demo call is scripted. It is not connected to any real 108 centre.

## Run it

```bash
docker compose up --build
```

Then open **http://localhost:3000**.

No API keys and no `.env` file are needed. The app starts in **demo mode**, which plays six scripted calls through the full pipeline.

## What to try

1. Open http://localhost:3000 for the landing page.
2. Choose **Try a live call** and pick a demo call:

| Call | What happens | Flag |
|---|---|---|
| A · Road accident | Hinglish call with danger words; the form fills itself | 🔴 Emergency |
| B · Changing story | Location changes twice, laughter, prank history | 🔴 → ⚪ Verify |
| C · Information request | Caller asks for OPD timings | 🟡 Non-emergency |
| D · Child caller | Few details, but never treated as a prank | 🔴 Emergency |
| E · Follow-up call | "Ambulance kahan hai?" for an open incident | 🔗 Linked |
| F · Dropped call | The line drops at 0:22; what was captured is kept | 🔴 Emergency |

## The live console (optional)

Open **http://localhost:3000/live** to take a call yourself instead of watching a script. The microphone turns on when the call starts. Saarthi labels each line as dispatcher or caller, fills the form and flags the call, and you decide with the same buttons (Dispatch, Mark as prank, Redirect). If the speech-to-text connection drops mid-call it reconnects by itself.

It uses two keys:

| Variable | Used for | Without it |
|---|---|---|
| `GNANI_API_KEY` | Microphone speech-to-text (Gnani AI, Vachana) | The live console shows "key not set" and the microphone can't be used; the demo calls still play |
| `ANTHROPIC_API_KEY` | Fact extraction (Claude Opus 5.5) | The built-in rules do the extraction |

Copy `.env.example` to `.env`, paste the keys after the `=` signs, and start again. `.env` is ignored by git.

One microphone hears both people, so Saarthi works out who is speaking from what is said. Whoever asks for the location is the dispatcher and whoever answers is the caller; once that exchange has happened, the labels no longer change. A real 108 desk has the two voices on separate audio channels, so this is only needed for the prototype.

The transcript text of a live call is sent to Anthropic's API for extraction. The audio is sent only to Gnani.

## How it works

```
caller ◄──── voice call (untouched) ────► call taker
                  │                           ▲
          copy of the audio                   │ text only
                  ▼                           │
   speech-to-text ─► extractor ─► checklist ─► flag engine ─► call taker's screen
   (script / Gnani)  (rules / Claude)  + ask next
```

- **Saarthi never speaks to the caller.** 108 rules say a human must answer. It only shows text on the call taker's screen.
- **Four flags, never a rejection.** Emergency (the default), Non-emergency, Verify and Linked. A danger word always makes the call an emergency, even from a number with a prank history. When a call doesn't add up, Saarthi shows the dispatcher why and keeps suggesting the usual questions; if still unsure, dispatch.
- **Everything shows its evidence.** Each form field and each flag reason carries the words it came from and the second they were said.

## Project layout

```
backend/    FastAPI server and the call pipeline (Python)
  app/pipeline/extractor.py      transcript -> facts, with evidence (built-in rules)
  app/pipeline/llm_extractor.py  the same with Claude, laid over the rules
  app/pipeline/checklist.py      must-know items and the "ask next" question
  app/pipeline/flag.py           the four flags and the safety rules
  app/pipeline/session.py        one call, start to finish, and the call taker's actions
  app/playback.py                scripted calls, streamed word by word
  app/stt/gnani.py               live speech-to-text (Gnani)
  app/data/scripts/           the six demo calls
  tests/                      flag rules, all six calls end to end, the server
frontend/   React + Vite + TypeScript + Tailwind
```

## Develop without Docker

```bash
# backend, on port 3000
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # macOS/Linux: .venv/bin/pip
.venv/Scripts/python -m uvicorn app.main:app --port 3000 --reload

# frontend, on port 5173 (forwards /api and /ws to the backend)
npm --prefix frontend install
npm --prefix frontend run dev

# tests
cd backend && .venv/Scripts/python -m pytest
```

## Sources

The numbers on the landing page come from the CAG audit of Karnataka 108 (Report No. 3 of 2020) and the National Ambulance Services guidelines. Both are linked in the page's footer.
