# Saarthi: a silent speech-to-text copilot for 108 call takers

**Saarthi listens to an emergency call beside India's 108 ambulance call taker and turns the caller's panicked, mixed-language speech into a filled dispatch form, the next question to ask, and a flag, while the caller is still talking.**

| | |
|---|---|
| **Demo video** | https://www.youtube.com/watch?v=MlNfyIWnnRs |
| **Live link** | https://saarthi-108.onrender.com/ |
| **Theme** | Healthcare access |
| **Hackathon** | India Runs on Voice (Scaler x Wispr Flow), Round 2 |

<sub>The live link runs on a free plan that sleeps when idle, so the first visit can take about a minute to load.</sub>

---

## The problem

A 108 call taker has to listen to a frightened caller, type a dispatch form, think of the next question and judge whether the call is genuine, all at once and in whatever language the caller speaks.

The CAG audit of Karnataka's 108 service (Report No. 3 of 2020, covering 2014–19) shows what that costs:

- 47% of dispatches took more than three minutes just to choose an ambulance.
- 3% of dropped calls were ever called back.
- One incident drew 18 follow-up calls, because no one could see where the ambulance was.
- A genuine call about an unconscious patient was logged as "nuisance". Six calls in 78 minutes; the patient died.

## The solution

Saarthi sits beside the call taker and does the typing and the remembering. It never speaks to the caller and it never decides.

| The caller | The call taker |
|---|---|
| Speaks to a human, as 108 rules require, in their own language | Sees the transcript as it is spoken, with danger words in red |
| Never hears Saarthi and is never asked anything by it | Watches the dispatch form fill itself, each field linked to the words it came from |
| Is never turned away: every call starts as an emergency | Gets one suggested question, only when something important hasn't been asked |
| Can be vague, frightened or a child without being treated as a prank | Sees a flag with its reasons, then decides: dispatch, redirect or mark as a prank |

> **The demo calls are scripted.** Saarthi is a hackathon prototype and is not connected to any real 108 centre. Ambulances, ETAs and incident numbers are simulated, and the screen says so.

## How Wispr Flow fits

The transcription of the call itself runs on Gnani AI, described under [Speech and language models](#speech-and-language-models). Wispr Flow has a different job here: the call taker's own typing.

- Saarthi removes almost all of that typing. The console has **one** free-text field left: the reason a call taker gives when they send an ambulance against Saarthi's suggestion ("Or type a reason", in `frontend/src/console/Guide.tsx`).
- It is a plain text input, so a dictation tool that types into the focused field, which is what Wispr Flow does, can fill it by voice. The call taker's hands stay free and the reason is stored with the decision and shown in the call report.

> **TODO:** add one or two true sentences on how I actually use Wispr Flow with Saarthi, and confirm that dictating into the reason field has been tried.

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
| D · Child caller | Mother fell at home; few details, never treated as a prank; the house number is asked for | 🔴 Emergency |
| E · Follow-up call | "Ambulance kahan hai?" for an open incident | 🔗 Linked |
| F · Dropped call | The line drops at 0:22; what was captured is kept | 🔴 Emergency |

3. Open **http://localhost:3000/live** to take a call yourself with the microphone. That needs the Gnani key; the Claude key is optional (see [Configuration](#configuration)).

---

## The six features

Everything in the product serves one of these:

| # | Feature | Where it lives |
|---|---|---|
| 1 | **Live transcript with speaker labels.** Lines appear as they are spoken, danger words in red, each line labelled Caller or Dispatcher. | `stt/gnani.py`, `pipeline/speakers.py`, `console/Transcript.tsx` |
| 2 | **A form that fills itself, with evidence.** Category, location, landmark, house number, patients, conscious, breathing and more. Every value links to the words and the second it came from. | `pipeline/extractor.py`, `pipeline/llm_extractor.py` |
| 3 | **Ask next.** One question, in the caller's language, shown only when something important is still unasked. | `pipeline/checklist.py` |
| 4 | **Four flags, never a rejection.** Emergency (the default), Non-emergency, Verify and Linked, each with its reasons. | `pipeline/flag.py` |
| 5 | **The call taker decides.** Dispatch, redirect, mark as prank, call back a dropped line. Going against Saarthi's suggestion is allowed and logged with a reason. | `pipeline/session.py`: `ero_action`, `console/Guide.tsx` |
| 6 | **A call report.** When the call ends: how it was flagged, time to dispatch, what was captured, the decisions and the full transcript. | `report.py`, `console/Report.tsx` |

---

## Architecture

```mermaid
flowchart TB
    T(["Call taker<br/>desktop browser"])

    subgraph FE["frontend/ · React (Vite + TypeScript + Tailwind)"]
        LAND["Landing page"]
        DEMO["Demo calls<br/>/demo and /console/:id"]
        LIVE["Live console<br/>/live"]
        MIC["useMicrophone.ts<br/>mic to 16 kHz PCM frames"]
        USE["useCall.ts<br/>one WebSocket per call"]
    end

    subgraph BE["backend/ · FastAPI, one process on port 3000"]
        MAIN["main.py<br/>HTTP API · two WebSockets · serves the built frontend"]
        PLAY["playback.py<br/>scripted calls, word by word"]
        GN["stt/gnani.py<br/>streaming speech-to-text client"]
        SESS{{"pipeline/session.py<br/>one call, start to finish"}}
        SPK["speakers.py<br/>who is speaking"]
        EXT["extractor.py<br/>rules: facts with evidence"]
        LLM["llm_extractor.py<br/>Claude, laid over the rules"]
        CHK["checklist.py<br/>must-know items · ask next"]
        FLAG["flag.py<br/>four flags · safety rules"]
        REP["report.py<br/>call report"]
        STORE[("store.py · in memory<br/>demo scripts · incidents · caller history")]
    end

    GNANI["Gnani AI TTS / Wispr Flow TTS"]
    CLAUDE["Anthropic API"]

    T --> LAND
    T --> DEMO
    T --> LIVE
    LIVE --> MIC
    DEMO --> USE
    LIVE --> USE
    USE -->|"/ws/call/id · demo"| MAIN
    USE -->|"/ws/live · audio + actions"| MAIN
    MAIN --> PLAY
    PLAY --> SESS
    MAIN --> GN
    GN -->|"wss, key in headers"| GNANI
    MAIN --> SESS
    MAIN --> LLM
    LLM -->|"transcript text only"| CLAUDE
    SESS --> SPK
    SESS --> EXT
    SESS --> CHK
    SESS --> FLAG
    MAIN --> REP
    MAIN <--> STORE

    classDef client fill:#dbeafe,stroke:#2563eb,color:#111
    classDef host fill:#dcfce7,stroke:#16a34a,color:#111
    classDef store fill:#f5f5f5,stroke:#666,color:#111
    classDef vendor fill:#fef3c7,stroke:#d97706,color:#111
    classDef sim fill:#fde2e4,stroke:#d33,color:#111
    class LAND,DEMO,LIVE,MIC,USE client
    class MAIN,GN,SESS,SPK,EXT,LLM,CHK,FLAG,REP host
    class STORE store
    class GNANI,CLAUDE vendor
    class PLAY sim
```

<sub>🟦 browser · 🟩 this repo's backend · ⬜ in-memory store · 🟨 external speech and AI tools (live console only) · 🟥 scripted, clearly labelled</sub>

| Component | What it does | Code |
|---|---|---|
| **Landing page** | Explains the product with a live map of scripted calls in four languages | `frontend/src/landing/*` |
| **Demo console** | Plays one of the six scripted calls on the real call taker screen, at 1×, 2× or 4× | `frontend/src/pages/Console.tsx` |
| **Live console** | A real call: the microphone turns on when the call starts, and the same screen fills in | `frontend/src/pages/Live.tsx` |
| **Microphone** | Captures audio with an AudioWorklet and sends 16 kHz, 16-bit mono frames. Nothing is recorded or stored in the browser. | `frontend/src/console/useMicrophone.ts` |
| **HTTP API and WebSockets** | `/api/config`, `/api/demo-calls`, `/api/incidents`, `/health`, `/ws/call/{id}` for demo calls and `/ws/live` for live calls. Also serves the built frontend, so everything is on one port. | `backend/app/main.py` |
| **Call session** | One call from start to finish. Takes transcript lines, runs the pipeline and sends the screen only what changed. | `backend/app/pipeline/session.py` |
| **Rules extractor** | Reads facts and danger words from the caller's lines, instantly, with the quote and the second for each | `backend/app/pipeline/extractor.py` |
| **Claude extractor** | The same picture from Claude, laid over the rules' answer on live calls | `backend/app/pipeline/llm_extractor.py` |
| **Speech adapter** | Relays microphone audio to Gnani and reconnects by itself if the connection drops mid-call | `backend/app/stt/gnani.py` |
| **Store** | Demo scripts, open incidents and caller history, held in memory. Nothing is written to disk. | `backend/app/store.py` |

### Saarthi suggests, the call taker decides

```mermaid
flowchart LR
    L["New transcript line"] --> R["Rules extractor<br/>instant · danger-word list"]
    L --> C["Claude Opus 5.5<br/>JSON checked against a schema"]
    R --> M{"merge"}
    C -->|"a few seconds later"| M
    C -.->|"slow, down or declined"| K["keep the rules' answer"]
    M --> E["checklist · ask next · flag"]
    E --> S["Screen: suggestions,<br/>each with its evidence"]
    S --> D["Call taker decides<br/>dispatch · redirect · mark as prank"]
```

The rules run first on every line because they are instant and their danger-word list is the safety net. Claude's answer is then laid over them: it can **add** a danger sign but never remove one. Neither of them dispatches, redirects or closes a call. Only the call taker's buttons do.

---

## A live call, step by step

```mermaid
sequenceDiagram
    autonumber
    actor C as Caller
    actor T as Call taker, in the browser
    participant API as FastAPI /ws/live
    participant G as Gnani AI
    participant S as Call session
    participant L as Claude

    T->>API: Start a call, with the caller's language
    API->>G: open a speech-to-text stream
    C-->>T: speaks to the call taker, the voice call is untouched
    T->>API: microphone audio, 16 kHz frames
    API->>G: audio
    G-->>API: text of one utterance
    API->>S: add_line, with the pause before it
    S->>S: label the speaker, extract facts, checklist, flag
    S-->>T: transcript line, form fields, ask next, flag
    API->>L: transcript so far, text only
    L-->>API: facts and speakers as JSON
    API->>S: set_overlay, Claude can add danger and never remove it
    S-->>T: corrections
    alt the Gnani connection drops
        API->>G: reconnect, then send the audio held meanwhile
    end
    T->>API: Dispatch, Redirect or Mark as prank
    S-->>T: outcome and hand-off brief
    T->>API: End call
    API-->>T: call report
```

A demo call follows the same path from `add_line` onwards. The only difference is that `playback.py` supplies the lines from a script instead of Gnani.

---

## Feature 1: transcript and speaker labels

On a live call one microphone hears both people, so `speakers.py` works out who said each line, strongest evidence first:

| Evidence | Decides |
|---|---|
| Lines only a call taker says: the greeting, "Aap kahan ho?", the house-number question | Dispatcher |
| The reply to the location question | Caller |
| Claude's reading of the whole call (until the roles are settled) | Either |
| The wording: questions and instructions, against pleading and "mere papa…" | Either |
| The line's place in the conversation, such as a reply straight after a question | Either |

**The location exchange is the reference point.** Whoever asks where the caller is, is the dispatcher; whoever answers is the caller. Once that has happened, no label changes again. A real 108 desk has the two voices on separate audio channels, so this is only needed for the prototype.

## Feature 2: the form and its evidence

- Facts are taken from the **caller's** lines only. A call taker's question ("Kya koi behosh hai?") is not a fact; the answer is.
- Indirect speech counts: "woh hil nahi raha" fills *Conscious: No*.
- Every field stores the quote, the line and the second. Click a value to jump to where it was said.
- Words the speech-to-text was unsure about stay highlighted in the demo calls. Gnani's live stream gives no confidence scores, so live calls don't show this.
- **The house number is asked for only when the patient is at home.** A fall in the bathroom needs a door number; a road accident does not, even when it is "ghar ke paas".

## Feature 3: ask next

The order follows international dispatch protocols: location first, because the line can drop, then what happened, how many, conscious, breathing, and after that the questions for that kind of incident (bleeding and trapped for a road accident, months pregnant for a delivery, and so on).

- Nothing is asked twice. Anything already said, even indirectly, is ticked.
- A question the caller answered with "pata nahi" is not suggested again.
- Saarthi stays quiet before the caller has spoken, and while the call taker is already asking that question.

## Feature 4: the four flags

```mermaid
stateDiagram-v2
    state "Emergency · by default" as DEF
    state "Emergency · danger heard" as DANGER
    state "Non-emergency" as NONEM
    state "Verify" as VERIFY
    state "Linked" as LINKED

    [*] --> DEF
    DEF --> DANGER: danger word or life-threatening sign
    DEF --> NONEM: clear other intent, no danger
    DEF --> VERIFY: suspicion score reaches 5, or a silent line
    DEF --> LINKED: follow-up on an open incident
    NONEM --> DANGER: danger heard
    VERIFY --> DANGER: danger heard
    LINKED --> DANGER: new danger reported
    DANGER --> DANGER: never steps down on its own
```

`flag.py` is a pure function of the signals and the previous state, so every rule is unit-tested.

| Signal | Suspicion points |
|---|---|
| The caller takes back a fact and gives a different one | +2 each |
| The caller has spoken, but 30 seconds into the call there is still no specific detail | +2 |
| Laughter or coaching in the background | +3 |
| Earlier prank calls from the number | +1 each, capped at 3 |
| Signs the caller is vulnerable (a child, crying, confused) | −2 |

- **Verify needs a score of 5** (`VERIFY_THRESHOLD`), so prank history alone can never reach it.
- **A danger signal always wins**, even from a number with a prank history.
- **An emergency based on danger never steps down on its own.** The call taker has to confirm it.
- **Saarthi never says "fake".** On a Verify call it shows what doesn't add up and keeps suggesting the usual questions.
- **A confirmed prank** puts the number on a 24-hour watchlist, never a block. A later call from it with danger words is still an emergency.

## Feature 5: the call taker's decisions

| Button | What it does |
|---|---|
| **Dispatch ambulance** | Opens an incident, assigns a simulated ambulance and builds a one-screen hand-off brief |
| **Dispatch ambulance anyway** | The same, when Saarthi suggested Verify or Non-emergency. It asks for a reason and logs the decision as an override. |
| **Redirect** | Hands a non-emergency caller to the helpline Saarthi suggests (the 104 health helpline unless another fits) |
| **Mark as prank** | No ambulance; the number goes on the 24-hour watchlist |
| **Call back** | Shown when the line drops. Everything captured so far is kept. |

## Feature 6: the call report

Shown when a call ends. It covers how the call was flagged and why, how the caller sounded (estimated from their words, not their voice), time to dispatch against the three-minute target, a timeline, a summary, every captured field with its timestamp, the call taker's decisions, and the full transcript.

---

## Speech and language models

| Model | Role | How it's called | Config |
|---|---|---|---|
| **Gnani AI**, model `prisma-v3.0` | Speech to text for the live console | One WebSocket to Gnani's streaming speech-to-text service. Audio is raw 16 kHz, 16-bit mono PCM in 1,024-byte frames. One language per call. Text comes back in Roman script (`transliterate`), one finished line per utterance. | `GNANI_API_KEY` |
| **Claude Opus 5.5** | Fact extraction and speaker labels for the live console | Anthropic Messages API with a JSON schema for the output, at low effort. Called after new lines, once the caller has spoken. | `ANTHROPIC_API_KEY`, `LLM_MODEL` |
| **Built-in rules** | Fact extraction, danger words, flags, ask next | Plain Python, no network | none |

- **Browsers can't set the headers Gnani needs**, so microphone audio goes to this server first and is passed on from there. The key never reaches the browser.
- **Languages in the live console menu:** Hinglish, Hindi, English, Telugu, Tamil, Kannada and Bengali.
- **If the Gnani connection drops mid-call**, the server reconnects (up to four attempts each time) and sends the last few seconds of audio once it is back. The microphone stays on.
- **If a key is missing**, nothing is faked. The live console says "key not set"; without the Claude key the built-in rules do the extraction.
- **What leaves the machine:** audio goes only to Gnani. The transcript text goes to Anthropic. Demo calls send nothing anywhere.

---

## Repository layout

```
backend/                 FastAPI server and the call pipeline (Python)
  app/main.py            HTTP API, the two WebSockets, serves the built frontend
  app/pipeline/extractor.py      transcript -> facts, with evidence (built-in rules)
  app/pipeline/llm_extractor.py  the same with Claude, laid over the rules
  app/pipeline/speakers.py       who is speaking, on one microphone
  app/pipeline/checklist.py      must-know items and the "ask next" question
  app/pipeline/flag.py           the four flags and the safety rules
  app/pipeline/session.py        one call, start to finish, and the call taker's actions
  app/playback.py        scripted calls, streamed word by word
  app/report.py          the call report
  app/store.py           demo scripts, incidents and caller history (in memory)
  app/stt/gnani.py       live speech-to-text (Gnani)
  app/config.py          settings from the environment
  app/data/scripts/      the six demo calls
  scripts/check_keys.py  checks both keys without printing them
  tests/                 94 tests: flag rules, all six calls end to end, actions, speakers, the server
frontend/                React + Vite + TypeScript + Tailwind
  src/landing/           the landing page
  src/pages/             Landing, Demo, Console (demo call), Live (live console)
  src/console/           the call taker's screen: transcript, prompts, call details, report
  src/components/city/   the map on the landing page
Dockerfile               builds the frontend, then one Python image on port 3000
docker-compose.yml       docker compose up --build
```

---

## Configuration

None of this is needed for the demo calls. For the live console, copy `.env.example` to `.env` in the project root and paste the keys after the `=` signs. **Never commit `.env`**; it is ignored by git. All keys stay on the backend.

| Variable | Purpose | Without it |
|---|---|---|
| `GNANI_API_KEY` | Microphone speech-to-text (Gnani AI) | The live console shows "key not set" and the microphone can't be used; the demo calls still play |
| `ANTHROPIC_API_KEY` | Fact extraction and speaker labels (Claude) | The built-in rules do the extraction |
| `LLM_MODEL` | Which Claude model to use | `claude-opus-5-5` |
| `VERIFY_THRESHOLD` | Suspicion score at which a call is flagged Verify | `5` |
| `PORT` | Port the server listens on | `3000` |

---

## Running

With Docker, as above: `docker compose up --build`, then http://localhost:3000.

Without Docker:

```bash
# backend, on port 3000
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # macOS/Linux: .venv/bin/pip
.venv/Scripts/python -m uvicorn app.main:app --port 3000 --reload

# frontend, on port 5173 (forwards /api and /ws to the backend)
npm --prefix frontend install
npm --prefix frontend run dev
```

The microphone needs `localhost` or HTTPS, and a browser that allows it (Chrome works).

---

## Testing

```bash
cd backend && .venv/Scripts/python -m pytest -q     # 94 tests, offline
```

The tests strip the keys before they run, so they never call Gnani or Claude. They cover:

- every flag rule, the suspicion score and the no-step-down rule
- all six demo calls end to end, each reaching its expected flag
- ask next: order, no repeats, staying quiet while the question is being asked
- "pata nahi" answers and indirect speech
- the house number: asked at home, never for a road accident
- speaker labels, the location reference point, and labels staying fixed after it
- dispatch, override with a reason, redirect, mark as prank and the watchlist
- the call report for a dispatched, a prank and a dropped call
- speech-to-text reconnecting after a drop, and giving up with a plain message
- starting with no keys and reporting "key not set"

---

## Demo script

1. Open the live link or http://localhost:3000 and scroll the landing page. The map plays scripted calls in Hinglish, Telugu, Tamil and Bengali.
2. Choose **Try a live call**, then **Call A · Road accident**. Watch the transcript arrive, the form fill itself and the **Ask this now** prompt change as questions get answered. Click any form value to see the line it came from.
3. Click **Dispatch ambulance**. When the call ends, read the call report.
4. Play **Call B · Changing story**. The flag moves from Emergency to Verify, and the prompt lists what doesn't add up. Click **Dispatch ambulance anyway**: Saarthi asks why, and the report logs it as an override.
5. Play **Call D · Child caller**. The mother fell at home, so Saarthi suggests asking for the house number. The child is never treated as a prank.
6. Play **Call F · Dropped call**. The line drops at 0:22; what was captured is kept, and **Call back** appears.
7. For a real call, open `/live`, pick the caller's language, click **Start a call** and allow the microphone. Answer as the call taker ("108 emergency, boliye kya hua hai?"), then speak as the caller.

---

## Status and known limitations

- **Not connected to a real 108 centre.** Ambulances, ETAs, incident numbers and the caller's phone number are simulated.
- **One microphone, not a phone line.** The live console hears both people through the browser's microphone. Speaker labels are worked out from the words and can be wrong; a real desk would have separate channels.
- **Languages.** The built-in rules are written for Hindi, Hinglish and English. Telugu, Tamil, Kannada and Bengali are in the live console menu and rely on Claude for extraction; they have not been tested end to end. The sentences in those languages on the landing page have not been checked by native speakers.
- **Location is text only.** Saarthi captures the landmark the caller names. It does not check it against a map.
- **Nothing is stored.** Incidents, caller history and the watchlist live in memory and reset when the server restarts. There is no database, and no audio is kept.
- **No sign-in.** Anyone who can open the address can open the console.
- **How the caller sounded** in the report is estimated from their words, not their voice.
- **Not built yet:** a page listing incidents (the API exists at `/api/incidents`) and a metrics page.

---

## Sources

The numbers in this README and on the landing page come from the CAG audit of Karnataka 108 (Report No. 3 of 2020) and the National Ambulance Services guidelines. Both are linked in the page's footer.
