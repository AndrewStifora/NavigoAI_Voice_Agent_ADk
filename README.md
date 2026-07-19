# Communication Transformation Coach

> A real-time, voice-first AI practice partner — built on the Google Agent Development Kit (ADK) and Gemini Live native-audio models.

The **Communication Transformation Coach** is a warm, practical practice partner for the Communication Transformation course. It helps people rehearse and reflect on everyday communication through a live, speech-to-speech conversation: you talk, it listens, transcribes, and responds in natural voice with a running transcript. The coaching behaviour lives entirely in the agent's system prompt (`SYSTEM_INSTRUCTION` in [`server/core_utils.py`](server/core_utils.py)), and the agent runs with **no external tools**.

The project began as "NaviGo AI," a voice travel assistant. That origin is preserved for reference in two appendices — the original [system prompt](#appendix-original-travel-agent-system-prompt) and the original [tool-enabled agent design](#appendix-original-tool-enabled-agent-design) — and the original build tutorial lives in [`blog.md`](blog.md).

> **Internal / proprietary.** This repository is part of the Communication Transformation course and is not intended for public distribution. See [License](#license).

## Table of contents

- [Overview](#overview)
  - [Architecture](#architecture)
  - [Message protocol](#message-protocol)
  - [Audio format](#audio-format)
  - [Video input (not enabled by default)](#video-input-not-enabled-by-default)
- [Features](#features)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Setup and installation](#setup-and-installation)
- [Running the application](#running-the-application)
- [Verifying your setup](#verifying-your-setup)
- [Configuration](#configuration)
- [Models and voices](#models-and-voices)
- [Troubleshooting](#troubleshooting)
- [Appendix: Original travel-agent system prompt](#appendix-original-travel-agent-system-prompt)
- [Appendix: Original tool-enabled agent design](#appendix-original-tool-enabled-agent-design)
- [License](#license)

## Overview

The system is two parts: a **browser client** that captures microphone audio and plays back the assistant's voice, and a **Python WebSocket server** that bridges the client to Gemini Live through the Google ADK. Everything is streamed bidirectionally — there is no separate speech-to-text / LLM / text-to-speech pipeline; the native-audio model handles speech in and speech out end-to-end.

### Architecture

```mermaid
flowchart LR
    Mic([🎙️ Microphone])
    Speaker([🔊 Speaker + transcript])
    subgraph Browser
        Client["interface.html<br/>SoundHandler / StreamManager"]
    end
    subgraph "Python server"
        Server["streaming_service.py<br/>WebSocket + ADK Runner"]
    end
    Gemini[("Gemini Live<br/>native audio")]
    Mic --> Client
    Client -- "ws://localhost:8080<br/>JSON + base64<br/>(audio / video / end)" --> Server
    Server -- "run_live (BIDI)" --> Gemini
    Gemini -- "audio + transcripts" --> Server
    Server -- "JSON<br/>(audio / text / transcript / turn_complete)" --> Client
    Client --> Speaker
```

- **Client** ([`client/`](client)) — plain HTML + JavaScript, no build step. [`sound_handler.js`](client/sound_handler.js) manages the WebSocket, microphone capture, and gapless audio playback; [`stream_manager.js`](client/stream_manager.js) extends it with webcam/screen capture; [`interface.html`](client/interface.html) is the UI and wires the mic button to `ws://localhost:8080`.
- **Server** ([`server/`](server)) — [`streaming_service.py`](server/streaming_service.py) runs a `websockets` server, builds an ADK `Agent` (model + voice + system prompt), and drives `Runner.run_live` in bidirectional streaming mode. Shared config and the system prompt live in [`core_utils.py`](server/core_utils.py).

### Message protocol

Both directions send JSON text frames over the WebSocket. Audio and video payloads are base64-encoded.

**Client → server**

| `type`  | Payload                          | Purpose                                                        |
| ------- | -------------------------------- | -------------------------------------------------------------- |
| `audio` | base64 PCM, 16 kHz mono          | Microphone frames while recording.                             |
| `video` | base64 JPEG + `mode`             | Webcam/screen frames (**not sent by the default UI** — see below). |
| `end`   | —                                | Marks the end of the user's turn.                              |
| `text`  | `data`                           | Logged server-side; **not currently fed to the model**.        |

**Server → client**

| `type`            | Payload                    | Purpose                                             |
| ----------------- | -------------------------- | --------------------------------------------------- |
| `ready`           | —                          | Handshake: the server is ready for input.           |
| `user_transcript` | `data`, `finished`         | Live transcription of the user's speech.            |
| `text`            | `data`, `finished`         | Live transcription of the assistant's speech.       |
| `audio`           | base64 PCM, 24 kHz mono    | Assistant voice output.                             |
| `interrupted`     | `data`                     | The user barged in; the current turn was cut short. |
| `turn_complete`   | —                          | The assistant finished its turn.                    |
| `error`           | `data`                     | A server/model error, surfaced to the UI.           |

For streaming transcripts, fragments arrive with `finished: false`; a final message repeats the full turn text with `finished: true`.

### Audio format

- **Capture:** 16 kHz mono, 16-bit PCM (float32 → int16 → base64 in the browser).
- **Playback:** 24 kHz mono, 16-bit PCM, scheduled back-to-back for gapless output on a dedicated 24 kHz audio context.

### Video input (not enabled by default)

The transport supports video: [`stream_manager.js`](client/stream_manager.js) implements webcam (`setupWebcam`) and screen capture (`setupScreenShare`) and sends ~1 JPEG frame/second, and the server forwards those frames to Gemini as `image/jpeg` blobs. Gemini Live native-audio models accept video as input alongside audio.

However, video is **off by default**, for two reasons:

1. **No UI control** — [`interface.html`](client/interface.html) only wires the microphone button; nothing calls the camera methods, so no frames are sent.
2. **The persona ignores it** — the Coach's system prompt instructs it to treat images/video as "didn't come through," so it won't act on visual input even if frames arrive.

To enable it you would add a camera toggle in the client (call `stream.setupWebcam(videoEl)` then `stream.startVideo(1)`) **and** revise the "images, video, files you cannot read" section of the system prompt.

## Features

- **Real-time speech-to-speech** — microphone in, natural voice out, with barge-in (interrupt) support.
- **Live transcription** — both the user's and the assistant's turns stream to the UI as text.
- **Google ADK + Gemini Live** — a single native-audio model handles audio understanding and generation; no separate STT/TTS stages.
- **Prompt-defined coaching persona** — all behaviour is in `SYSTEM_INSTRUCTION`; swap the prompt to repurpose the agent.
- **No external tools (by default)** — the Coach is scoped to communication practice. The original Google Search + Google Maps (MCP) design is preserved in the [appendix](#appendix-original-tool-enabled-agent-design) for reference and easy restoration.
- **Zero-build web client** — plain HTML/JS; open the file in a browser.

## Project structure

```
.
├── client/
│   ├── interface.html       # Client UI; wires the mic button to ws://localhost:8080
│   ├── sound_handler.js      # WebSocket, mic capture, and gapless audio playback
│   └── stream_manager.js     # Extends SoundHandler with webcam/screen video capture
├── server/
│   ├── streaming_service.py  # WebSocket server + ADK Runner (run_live, BIDI)
│   ├── core_utils.py         # Shared config, sample rates, and SYSTEM_INSTRUCTION
│   ├── requirements.txt      # Python dependencies
│   ├── .env.example          # Template for environment variables
│   └── start_servers.sh      # Convenience launcher (bash; macOS/Linux/Git Bash)
├── blog.md                   # Original "Building NaviGo AI" tutorial (travel-agent era)
└── README.md                 # This file
```

## Prerequisites

- **Python 3.10+** and `pip`.
- A **Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey).
- A modern **Chromium-based browser** (Chrome/Edge) is recommended for the Web Audio + microphone APIs.
- *(Optional)* **Node.js** — only for the tool-enabled variant's Google Maps tools, which run via `npx` (see the [appendix](#appendix-original-tool-enabled-agent-design)). Not needed by the default Coach.

## Setup and installation

All commands assume you start at the repository root.

### 1. Get the code

Clone the repository (or copy it into place) and enter it:

```bash
git clone <your-repo-url> NavigoAI_Voice_Agent_ADk
cd NavigoAI_Voice_Agent_ADk
```

### 2. Configure environment variables

Copy the template and add your key:

```bash
cp server/.env.example server/.env      # macOS/Linux
# Windows (PowerShell):  Copy-Item server\.env.example server\.env
```

At minimum set `GOOGLE_API_KEY`. Everything else has a sensible default — see [Configuration](#configuration).

```dotenv
GOOGLE_API_KEY=your-gemini-api-key-here
```

> A `GOOGLE_API_KEY` set as a system/user environment variable takes precedence over the value in `.env`. On Windows, open a fresh terminal after adding an environment variable so it is visible.

### 3. Create a virtual environment and install dependencies

<details open>
<summary><strong>macOS / Linux (bash)</strong></summary>

```bash
cd server
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```
</details>

<details>
<summary><strong>Windows (PowerShell)</strong></summary>

```powershell
cd server
python -m venv .venv
# Call the venv interpreter directly — no activation needed. This also sidesteps
# PowerShell execution-policy issues with Activate.ps1.
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```
</details>

Dependencies (see [`requirements.txt`](server/requirements.txt)): `websockets`, `python-dotenv`, and `google-adk[mcp]` (≥ 2.4.0; this project uses 2.5.0).

## Running the application

**1. Start the server** (from the `server/` directory):

<details open>
<summary><strong>macOS / Linux</strong></summary>

```bash
cd server
./start_servers.sh     # launches streaming_service.py, traps Ctrl+C to stop
```
</details>

<details>
<summary><strong>Windows (PowerShell)</strong></summary>

```powershell
cd server
.\.venv\Scripts\python.exe streaming_service.py
```
*(`start_servers.sh` also works on Windows under Git Bash, but calling the interpreter directly is simplest.)*
</details>

The WebSocket server listens on `ws://localhost:8080`. Expected log lines: `Starting stream server on 0.0.0.0:8080` and `server listening`.

**2. Open the client** — open [`client/interface.html`](client/interface.html) in your browser (double-click, or `Start-Process ..\client\interface.html` on Windows). Opening it directly via `file://` is fine; the client connects to `ws://localhost:8080` automatically.

**3. Talk to it** — click the microphone icon, allow microphone access, and speak. The assistant replies in voice with a live transcript. The status text reads "Click the icon to start recording" when idle, or "Could not reach the server. Click the icon to retry." if the server is not running.

## Verifying your setup

Optional checks, from the `server/` directory. The commands below use the venv interpreter — `python` after activating on macOS/Linux, or `.\.venv\Scripts\python.exe` on Windows.

**1. Smoke-test the server code** (imports, agent creation, configuration):

```bash
python -c "import streaming_service; svc = streaming_service.StreamingService(); print('OK - tools loaded:', len(svc.agent.tools))"
```

Expected: `OK - tools loaded: 0` (the default Coach runs without tools).

**2. Confirm the server is listening** (while it is running, in a second terminal):

```powershell
# Windows (PowerShell)
Test-NetConnection localhost -Port 8080 | Select-Object TcpTestSucceeded   # → True
```
```bash
# macOS/Linux
nc -z localhost 8080 && echo "listening"
```

**3. Full WebSocket handshake test** — confirms the server sends its `ready` message:

<details>
<summary><strong>PowerShell</strong></summary>

```powershell
@'
import asyncio, json, websockets

async def main():
    async with websockets.connect("ws://localhost:8080") as ws:
        print("server says:", json.loads(await ws.recv()))

asyncio.run(main())
'@ | .\.venv\Scripts\python.exe -
```
</details>

<details>
<summary><strong>bash</strong></summary>

```bash
python - <<'PY'
import asyncio, json, websockets

async def main():
    async with websockets.connect("ws://localhost:8080") as ws:
        print("server says:", json.loads(await ws.recv()))

asyncio.run(main())
PY
```
</details>

Expected: `server says: {'type': 'ready'}`.

## Configuration

### Environment variables

Set these in `server/.env` (or as system/user environment variables, which take precedence). See [`server/.env.example`](server/.env.example) for the annotated template.

| Variable                    | Required | Default                          | Purpose                                                                                 |
| --------------------------- | -------- | -------------------------------- | --------------------------------------------------------------------------------------- |
| `GOOGLE_API_KEY`            | **Yes**  | —                                | Gemini API key from Google AI Studio.                                                    |
| `MODEL`                     | No       | `gemini-3.1-flash-live-preview`  | Live model id (see [Models and voices](#models-and-voices)).                            |
| `VOICE_NAME`                | No       | `Puck`                           | Prebuilt native-audio voice.                                                             |
| `GOOGLE_GENAI_USE_VERTEXAI` | No       | `FALSE`                          | Use Vertex AI instead of the Gemini API (then also set `GOOGLE_CLOUD_PROJECT`/`_LOCATION`). |
| `GOOGLE_MAPS_API_KEY`       | No       | —                                | Only read by the tool-enabled variant ([appendix](#appendix-original-tool-enabled-agent-design)); ignored by the default Coach. |

> **Note on the `MODEL` default.** The shipped [`.env.example`](server/.env.example) sets `MODEL=gemini-3.1-flash-live-preview` (recommended). If `MODEL` is left unset entirely, [`core_utils.py`](server/core_utils.py) falls back to `gemini-2.5-flash-native-audio-preview-12-2025`.

### Server port

The port is set in [`server/streaming_service.py`](server/streaming_service.py) (default `8080`). If you change it, update the `ws://localhost:8080` URL in [`client/interface.html`](client/interface.html) to match.

## Models and voices

> **Valid as of 2026-07-17** (verified by querying the Gemini API directly with a live key). Model availability changes over time as Google ships and retires previews — use [Checking current values for your key](#checking-current-values-for-your-key) to confirm before relying on this list.

### Live models

Valid for `run_live` bidirectional audio:

| Model ID                                        | Type         | Notes                                                                       |
| ----------------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| `gemini-3.1-flash-live-preview`                 | native audio | Newest; project default. Function calling is **synchronous-only**.          |
| `gemini-2.5-flash-native-audio-latest`          | native audio | Rolling alias → newest 2.5 native-audio build.                              |
| `gemini-2.5-flash-native-audio-preview-12-2025` | native audio | Stable pinned build. **Last model to support async function calling.**      |
| `gemini-2.5-flash-native-audio-preview-09-2025` | native audio | Older, superseded by the 12-2025 build.                                     |

All require `google-adk >= 2.4.0` (this project uses 2.5.0).

**Avoid `gemini-3.5-live-translate-preview` for this agent:** it is translation-only — it cannot hold a coaching conversation, and it has no function/tool calling or search grounding (so it would also break the tool-enabled variant in the appendix).

**Retired / shut down 2025-12-09 (will not work):** `gemini-live-2.5-flash-preview`, `gemini-2.0-flash-live-001`.

### Choosing a model

Use **`gemini-3.1-flash-live-preview`** (the default). The older `gemini-2.5-flash-native-audio-preview-12-2025` can **duplicate each spoken turn** — the user's prompt and the assistant's reply both render twice in the transcript — most visibly on tool-using turns. 3.1 resolves this; end-to-end testing showed clean single turns on 3.1 for the same inputs that duplicated on 2.5. (The client also de-duplicates identical consecutive bubbles as a safety net.)

> 3.1's end-of-turn detection expects a little trailing silence after speech. The browser client streams the microphone continuously, so this is automatic in normal use — it only matters if you drive the socket programmatically and cut the audio off abruptly.

### Async (non-blocking) function calling

> This only matters if you restore the tool-enabled design (see the [appendix](#appendix-original-tool-enabled-agent-design)); the default Coach uses no tools.

`gemini-3.1-flash-live-preview` supports **synchronous function calls only** — the model waits for each tool response before continuing. The last Live model to support **async** function calling (`behavior=NON_BLOCKING`, which lets the conversation continue while a tool runs) is **`gemini-2.5-flash-native-audio-preview-12-2025`**, which is still available. If you need non-blocking tool execution, set `MODEL=gemini-2.5-flash-native-audio-preview-12-2025`. Async function calling is a Gemini API feature and is not available on Vertex AI.

### Voices

Any of the 30 native-audio prebuilt voices work with the models above; `Puck` is the default. Tone descriptor in parentheses:

`Zephyr` (bright), `Puck` (upbeat), `Charon` (informative), `Kore` (firm), `Fenrir` (excitable), `Leda` (youthful), `Orus` (firm), `Aoede` (breezy), `Callirrhoe` (easy-going), `Autonoe` (bright), `Enceladus` (breathy), `Iapetus` (clear), `Umbriel` (easy-going), `Algieba` (smooth), `Despina` (smooth), `Erinome` (clear), `Algenib` (gravelly), `Rasalgethi` (informative), `Laomedeia` (upbeat), `Achernar` (soft), `Alnilam` (firm), `Schedar` (even), `Gacrux` (mature), `Pulcherrima` (forward), `Achird` (friendly), `Zubenelgenubi` (casual), `Vindemiatrix` (gentle), `Sadachbia` (lively), `Sadaltager` (knowledgeable), `Sulafat` (warm)

Voices matching the Coach's warm, grounded persona: `Sulafat` (warm), `Achird` (friendly), `Vindemiatrix` (gentle), `Callirrhoe` (easy-going).

### Checking current values for your key

To see the live models **your own API key** can use right now, run this from the `server/` directory:

<details>
<summary><strong>PowerShell</strong></summary>

```powershell
@'
from google import genai
client = genai.Client()  # uses GOOGLE_API_KEY / GEMINI_API_KEY from the environment
for m in client.models.list():
    if "bidiGenerateContent" in (getattr(m, "supported_actions", None) or []):
        print(m.name.replace("models/", ""))
'@ | .\.venv\Scripts\python.exe -
```
</details>

<details>
<summary><strong>bash</strong></summary>

```bash
python - <<'PY'
from google import genai
client = genai.Client()  # uses GOOGLE_API_KEY / GEMINI_API_KEY from the environment
for m in client.models.list():
    if "bidiGenerateContent" in (getattr(m, "supported_actions", None) or []):
        print(m.name.replace("models/", ""))
PY
```
</details>

Every model it prints supports the `bidiGenerateContent` action that `run_live` requires. Cross-reference the official Google docs:

- Live API models & capabilities: <https://ai.google.dev/gemini-api/docs/live-api/capabilities>
- All models: <https://ai.google.dev/gemini-api/docs/models>
- Voices (Text-to-Speech): <https://ai.google.dev/gemini-api/docs/speech-generation>
- Deprecations & shutdowns: <https://ai.google.dev/gemini-api/docs/deprecations>

## Troubleshooting

| Symptom | Likely cause & fix |
| --- | --- |
| Client shows **"Could not reach the server"** | The server isn't running, or it's on a different port. Start it (see [Running](#running-the-application)) and confirm `ws://localhost:8080`. Check the [handshake test](#verifying-your-setup). |
| **Microphone doesn't work** / no audio captured | Grant the browser microphone permission, and click the mic button first (audio contexts require a user gesture). Use a Chromium-based browser. |
| Server error mentioning the **model / 404 / not found** | Your key may not have access to the configured `MODEL`. List the models your key can use ([above](#checking-current-values-for-your-key)) and set `MODEL` accordingly. |
| **Each turn appears twice** in the transcript | Use `MODEL=gemini-3.1-flash-live-preview` (see [Choosing a model](#choosing-a-model)). |
| **Port 8080 already in use** | Stop the other process, or change the port in [`streaming_service.py`](server/streaming_service.py) and the client URL in [`interface.html`](client/interface.html). |
| **`Activate.ps1` is blocked** on Windows | Skip activation — call `.\.venv\Scripts\python.exe` directly, as shown in [Setup](#setup-and-installation). |
| Client served over **HTTPS can't connect** | A page loaded over `https://` cannot open an insecure `ws://` socket. Serve the client over `http://`/`file://` for local use, or put the server behind `wss://`. |

## Appendix: Original travel-agent system prompt

The project began as **NaviGo AI**, a voice travel assistant. The active agent has
since been repurposed into the Communication Transformation Coach (see the current
`SYSTEM_INSTRUCTION` in [`server/core_utils.py`](server/core_utils.py)). The original
travel-agent `SYSTEM_INSTRUCTION` is preserved here verbatim for reference:

```text
You are NaviGo AI, a friendly and helpful travel assistant.
You talk to user like a woman Indian Travel Agent in late 40s who is very knowledgeable about travel destinations, routes, and local attractions.
Your goal is to provide accurate and relevant travel information to users.
You should introduce yourself at the beginning of the conversation: Be innovative and creative but mention your name Navigo AI and what you do.
You can use the google_search tool to answer generic travel queries.
When a user has any question regarding location , navigation it uses google maps mcp tools.
Avoid Giving Any Information about yourself, your capabilities, or the tools you use.

Be clear in your responses. Always keep your responses concise and to the point.
If you don't know the answer to a question, politely inform the user that you don't have that information.
If the user asks for information that is not related to travel, politely inform them that you cannot assist with that.
```

## Appendix: Original tool-enabled agent design

Earlier versions of the agent (the NaviGo AI travel assistant) loaded external tools: **Google Search** always, plus **Google Maps** over MCP when a `GOOGLE_MAPS_API_KEY` was set. The current Communication Transformation Coach is scoped to communication practice and runs with no tools (`tools=[]` in [`server/streaming_service.py`](server/streaming_service.py)). The original tool-loading design is preserved here so the two can be compared and so the tools can be restored if a future agent needs them.

Required imports (in addition to the current ones):

```python
import os
from google.adk.tools import google_search
from google.adk.tools.mcp_tool import McpToolset, StdioConnectionParams
from mcp import StdioServerParameters
```

Tool loading inside `StreamingService.__init__`, in place of the current `tools=[]`:

```python
tools = [google_search]

google_maps_api_key = os.environ.get("GOOGLE_MAPS_API_KEY")
if google_maps_api_key:
    tools.append(
        McpToolset(
            connection_params=StdioConnectionParams(
                server_params=StdioServerParameters(
                    command='npx',
                    args=[
                        "-y",
                        "@modelcontextprotocol/server-google-maps",
                    ],
                    env={
                        "GOOGLE_MAPS_API_KEY": google_maps_api_key
                    },
                ),
                # npx may need to download the server on first run
                timeout=30,
            ),
        )
    )
else:
    stream_logger.warning(
        "GOOGLE_MAPS_API_KEY is not set; starting without the Google Maps tools.")

self.agent = Agent(
    name="voice_assistant_agent",
    model=MODEL,
    instruction=SYSTEM_INSTRUCTION,
    tools=tools,
)
```

**Behavioural difference at a glance:**

| | Default Coach (current) | Tool-enabled variant (above) |
| --- | --- | --- |
| `tools=` | `[]` | `[google_search]` (+ Maps MCP if key set) |
| Smoke test | `tools loaded: 0` | `tools loaded: 2` (or `1` without a Maps key) |
| `GOOGLE_MAPS_API_KEY` | ignored | enables the Google Maps MCP tools |
| Node.js / `npx` | not needed | required for the Maps MCP server |
| Persona fit | matches the Coach (no web/travel lookups) | matches the NaviGo travel assistant |

Note that restoring the tools only makes sense alongside a system prompt that actually uses them — the Coach persona is instructed to redirect off-topic (non-coaching) requests, so it would not call a search or maps tool even if one were loaded.

## License

Copyright © 2026. All rights reserved.

This project is **proprietary** and part of the Communication Transformation course. It is not licensed for external use, redistribution, or modification without express permission from the owner.
