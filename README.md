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

## Configuration

- **Server Port**: The WebSocket server port can be configured in [`server/streaming_service.py`](server/streaming_service.py). The default is `8080`.
- **Model and Voice**: Set `MODEL` and `VOICE_NAME` in `server/.env` to override the defaults (see [`server/core_utils.py`](server/core_utils.py)). The default model is `gemini-2.5-flash-native-audio-preview-12-2025`; `gemini-3.1-flash-live-preview` also works with `google-adk >= 2.4.0`.
