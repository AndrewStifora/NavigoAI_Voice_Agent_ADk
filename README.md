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
- **Model and Voice**: Set `MODEL` and `VOICE_NAME` in `server/.env` to override the defaults (see [`server/core_utils.py`](server/core_utils.py)). The default model is `gemini-2.5-flash-native-audio-preview-12-2025`; `gemini-3.1-flash-live-preview` also works with `google-adk >= 2.4.0`.
