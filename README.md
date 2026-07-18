# Real-Time Voice Assistant with Google ADK

This project implements a real-time, multimodal voice assistant using the Google Agent Development Kit (ADK). It features a Python-based server that handles audio and video streaming, and a web-based client for user interaction.

## Features

- **Real-Time Audio Streaming**: Captures microphone input and streams it to the server for processing.
- **Multimodal Capabilities**: Supports both audio and video data streams.
- **Google ADK Integration**: Leverages the Google ADK for conversational AI, including live speech-to-speech interaction with transcription.
- **Tool Use**: Integrated with Google Search and Google Maps (via MCP) for travel and location queries.
- **Web-Based Client**: Simple HTML and JavaScript client for interacting with the assistant.

## Project Structure

```
.
├── client/
│   ├── interface.html       # The main HTML file for the client UI
│   ├── sound_handler.js     # WebSocket connection, mic capture, and audio playback
│   └── stream_manager.js    # Extends SoundHandler with webcam/screen video streaming
├── server/
│   ├── streaming_service.py # Main Python server using WebSockets and Google ADK
│   ├── core_utils.py        # Core utilities and configurations
│   ├── requirements.txt     # Python dependencies
│   ├── .env.example         # Template for required environment variables
│   └── start_servers.sh     # Script to start the server
└── README.md                # This file
```

## Setup and Installation

### Prerequisites

- Python 3.10+
- `pip` for package management
- A Gemini API key (from [Google AI Studio](https://aistudio.google.com/apikey))
- Node.js (optional — only needed for the Google Maps tools, which run via `npx`)

### 1. Set Up Environment Variables

Copy `server/.env.example` to `server/.env` and fill in your keys:

```
GOOGLE_API_KEY="YOUR_GEMINI_API_KEY_HERE"
GOOGLE_MAPS_API_KEY="YOUR_MAPS_API_KEY_HERE"   # optional
```

If `GOOGLE_MAPS_API_KEY` is omitted, the assistant still runs — just without the Google Maps tools.

### 2. Install Dependencies

It is recommended to use a virtual environment to manage the project's dependencies.

```bash
# Navigate to the server directory
cd server

# Create a virtual environment
python3 -m venv .venv

# Activate the virtual environment
# On macOS and Linux:
source .venv/bin/activate
# On Windows:
# .\.venv\Scripts\activate

# Install the required Python packages
pip install -r requirements.txt
```

## Running the Application

1.  **Start the Server**:
    Open a terminal, navigate to the `server/` directory, and run the start script (it automatically uses the `.venv` interpreter):

    ```bash
    cd server
    ./start_servers.sh
    ```

    The WebSocket server will start listening on `ws://localhost:8080`.

2.  **Open the Client**:
    Open the [`client/interface.html`](client/interface.html) file in your web browser. The client will automatically connect to the WebSocket server.

3.  **Interact with the Assistant**:
    - Click the microphone icon to begin capturing audio.
    - The assistant will respond with both audio and a live transcript.

## Testing the Setup (Windows 11, PowerShell)

All commands below are run in PowerShell from the `server/` directory:

```powershell
cd server
```

1. **Create the venv and install dependencies** (first time only):

    ```powershell
    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    ```

    There is no need to activate the venv — the steps below call its interpreter directly, which also sidesteps PowerShell script execution policy issues with `Activate.ps1`.

2. **Check your API keys are visible**:

    ```powershell
    if ($env:GOOGLE_API_KEY) { "Gemini key: OK" } else { "Gemini key: MISSING" }
    if ($env:GOOGLE_MAPS_API_KEY) { "Maps key: OK (Maps tools enabled)" } else { "Maps key: not set (Maps tools disabled)" }
    ```

    Keys can come from Windows environment variables or from `server/.env`. If you just added an environment variable, open a fresh PowerShell window first.

3. **Smoke-test the server code** (imports, agent creation, configuration):

    ```powershell
    .\.venv\Scripts\python.exe -c "import streaming_service; svc = streaming_service.StreamingService(); print('OK - tools loaded:', len(svc.agent.tools))"
    ```

    Expected: `OK - tools loaded: 2` (or `1` if no Maps key is set).

4. **Start the server**:

    ```powershell
    .\.venv\Scripts\python.exe streaming_service.py
    ```

    Expected log lines: `Starting stream server on 0.0.0.0:8080` and `server listening`.

5. **Verify it is listening** (in a second PowerShell window):

    ```powershell
    Test-NetConnection localhost -Port 8080 | Select-Object TcpTestSucceeded
    ```

    Expected: `TcpTestSucceeded : True`.

6. **(Optional) Full WebSocket handshake test** — from the `server/` directory in the second window:

    ```powershell
    @'
    import asyncio, json, websockets

    async def main():
        async with websockets.connect("ws://localhost:8080") as ws:
            print("server says:", json.loads(await ws.recv()))

    asyncio.run(main())
    '@ | .\.venv\Scripts\python.exe -
    ```

    Expected: `server says: {'type': 'ready'}`.

7. **Open the client and talk to it**:

    ```powershell
    Start-Process ..\client\interface.html
    ```

    The status under the mic button should read "Click the icon to start recording" — click it, allow microphone access, and speak. If the server is not running, the status shows "Could not reach the server. Click the icon to retry." instead.

## Configuration

- **Server Port**: The WebSocket server port can be configured in [`server/streaming_service.py`](server/streaming_service.py). The default is `8080`.
- **Model and Voice**: Set `MODEL` and `VOICE_NAME` in `server/.env` (see [`server/core_utils.py`](server/core_utils.py) for the defaults). Valid values are listed under [Models and Voices](#models-and-voices) below.

## Models and Voices

> **Valid as of 2026-07-17** (verified by querying the Gemini API directly with a live key). Model availability changes over time as Google ships and retires previews — use [How to check for current values](#how-to-check-for-current-values) to confirm before relying on this list.

### Live models (valid for `run_live` bidirectional audio)

| Model ID | Type | Notes |
| --- | --- | --- |
| `gemini-3.1-flash-live-preview` | native audio | Newest; project default. Function calling is **synchronous-only**. |
| `gemini-2.5-flash-native-audio-latest` | native audio | Rolling alias → newest 2.5 native-audio build. |
| `gemini-2.5-flash-native-audio-preview-12-2025` | native audio | Stable pinned build. **Last model to support async function calling.** |
| `gemini-2.5-flash-native-audio-preview-09-2025` | native audio | Older, superseded by the 12-2025 build. |

All require `google-adk >= 2.4.0` (this project uses 2.5.0).

**Avoid `gemini-3.5-live-translate-preview` for this agent**: it is translation-only, with no function/tool calling or search grounding, so it would break `google_search` and the Maps tools.

**Retired / shut down 2025-12-09 (will not work)**: `gemini-live-2.5-flash-preview`, `gemini-2.0-flash-live-001`.

#### A note on async (non-blocking) function calling

`gemini-3.1-flash-live-preview` supports **synchronous function calls only** — the model waits for each tool response before continuing. The last Live model to support **async** function calling (`behavior=NON_BLOCKING`, which lets the conversation continue while a tool runs) is **`gemini-2.5-flash-native-audio-preview-12-2025`**, which is still available. If your agent needs non-blocking tool execution, set `MODEL=gemini-2.5-flash-native-audio-preview-12-2025`. (The older half-cascade models that also supported async were both shut down on 2025-12-09.) Async function calling is a Gemini API feature and is not available on Vertex AI.

#### Recommended model: use `gemini-3.1-flash-live-preview`

The `gemini-2.5-flash-native-audio-preview-12-2025` model can **duplicate each spoken turn** — the user's prompt and the assistant's reply both render twice in the transcript — during voice conversations, most visibly on tool-using turns. `gemini-3.1-flash-live-preview` resolves this and is the project default; end-to-end testing showed clean single turns on 3.1 for the same inputs that duplicated on 2.5. The client also de-duplicates identical consecutive bubbles as a safety net. Trade-off: 3.1 is synchronous-only for function calls (see above), so pick 2.5 only if you specifically need async tool execution.

> Note: 3.1's end-of-turn detection expects a little trailing silence after speech. The browser client streams the microphone continuously, so this is automatic in normal use — it only matters if you drive the socket programmatically and cut the audio off abruptly.

### Voices

Any of the 30 native-audio prebuilt voices work with the models above; `Puck` is the default. Tone descriptor in parentheses:

`Zephyr` (bright), `Puck` (upbeat), `Charon` (informative), `Kore` (firm), `Fenrir` (excitable), `Leda` (youthful), `Orus` (firm), `Aoede` (breezy), `Callirrhoe` (easy-going), `Autonoe` (bright), `Enceladus` (breathy), `Iapetus` (clear), `Umbriel` (easy-going), `Algieba` (smooth), `Despina` (smooth), `Erinome` (clear), `Algenib` (gravelly), `Rasalgethi` (informative), `Laomedeia` (upbeat), `Achernar` (soft), `Alnilam` (firm), `Schedar` (even), `Gacrux` (mature), `Pulcherrima` (forward), `Achird` (friendly), `Zubenelgenubi` (casual), `Vindemiatrix` (gentle), `Sadachbia` (lively), `Sadaltager` (knowledgeable), `Sulafat` (warm)

Voices matching NaviGo's warm travel-agent persona: `Sulafat`, `Achird`, `Vindemiatrix`, `Callirrhoe`.

### How to check for current values

To see the live models **your own API key** can use right now, run this from the `server/` directory (PowerShell):

```powershell
@'
from google import genai
client = genai.Client()  # uses GOOGLE_API_KEY / GEMINI_API_KEY from the environment
for m in client.models.list():
    if "bidiGenerateContent" in (getattr(m, "supported_actions", None) or []):
        print(m.name.replace("models/", ""))
'@ | .\.venv\Scripts\python.exe -
```

Every model it prints supports the `bidiGenerateContent` action that `run_live` requires. Cross-reference the official Google docs for status, capabilities, and the current voice list:

- Live API models & capabilities: <https://ai.google.dev/gemini-api/docs/live-api/capabilities>
- All models: <https://ai.google.dev/gemini-api/docs/models>
- Voices (Text-to-Speech): <https://ai.google.dev/gemini-api/docs/speech-generation>
- Deprecations & shutdowns: <https://ai.google.dev/gemini-api/docs/deprecations>
