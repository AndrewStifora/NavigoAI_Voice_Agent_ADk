#!/bin/bash

# Start the ADK multimodal server
cd "$(dirname "$0")"

# Prefer the project virtual environment's interpreter
if [ -x ".venv/bin/python" ]; then
    PYTHON=".venv/bin/python"
elif [ -x ".venv/Scripts/python.exe" ]; then
    PYTHON=".venv/Scripts/python.exe"
else
    PYTHON="$(command -v python3 || command -v python)"
fi

echo "Starting the streaming service on port 8080..."
"$PYTHON" streaming_service.py &
ADK_PID=$!

# Wait a moment to ensure the server starts properly
sleep 2

if ! kill -0 "$ADK_PID" 2>/dev/null; then
    echo "ERROR: the streaming service failed to start (see output above)."
    exit 1
fi

echo "Streaming service is now active with PID: $ADK_PID"
echo ""
echo "To stop the server, press Ctrl+C."

# Trap Ctrl+C to properly shut down server
trap "echo 'Shutting down the streaming service...'; kill $ADK_PID; exit 0" INT

# Wait until the user presses Ctrl+C
wait
