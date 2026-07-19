import asyncio
import base64
import json

from core_utils import (
    BaseStreamServer,
    stream_logger,
    MODEL,
    VOICE_NAME,
    SEND_SAMPLE_RATE,
    SYSTEM_INSTRUCTION
)

# Import Google ADK components
from google.adk.agents import Agent, LiveRequestQueue
from google.adk.runners import Runner
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.sessions.in_memory_session_service import InMemorySessionService
from google.genai import types


# Injected as the first turn when the client requests the opening greeting
# (sent on the user's first mic click, so browser autoplay allows it to speak).
GREETING_TRIGGER = (
    "[Session start. Greet the student now, before they say anything: warmly "
    "introduce yourself as their Communication Transformation Coach in one or two "
    "short sentences, and invite them to name the one thing they'd like to work "
    "on today. Keep it brief and speakable.]"
)


class StreamingService(BaseStreamServer):
    """Real-time streaming service for audio and video data."""

    def __init__(self, host="0.0.0.0", port=8080):
        super().__init__(host, port)

        # The Communication Transformation Coach persona is scoped to
        # communication practice and does not use external tools. The original
        # tool-enabled design (Google Search + Google Maps over MCP), from the
        # NaviGo AI travel-assistant era, is preserved in the README appendix
        # "Original tool-enabled agent design" if it needs to be restored.
        self.agent = Agent(
            name="voice_assistant_agent",
            model=MODEL,
            instruction=SYSTEM_INSTRUCTION,
            tools=[],
        )

        # Create session service
        self.session_service = InMemorySessionService()

    async def handle_stream(self, websocket, client_id):
        """Process real-time data streams from the client."""
        # Store client reference
        self.active_connections[client_id] = websocket

        # Create a new session for the client
        user_id = f"user_{client_id}"
        session_id = f"session_{client_id}"
        await self.session_service.create_session(
            app_name="streaming_assistant",
            user_id=user_id,
            session_id=session_id,
        )

        # Create runner
        runner = Runner(
            app_name="streaming_assistant",
            agent=self.agent,
            session_service=self.session_service,
        )

        # Create live request queue
        live_request_queue = LiveRequestQueue()

        # Create run config with audio settings
        run_config = RunConfig(
            streaming_mode=StreamingMode.BIDI,
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=VOICE_NAME
                    )
                )
            ),
            response_modalities=["AUDIO"],
            output_audio_transcription=types.AudioTranscriptionConfig(),
            input_audio_transcription=types.AudioTranscriptionConfig(),
        )

        # Task to process incoming WebSocket messages
        async def receive_client_messages():
            async for message in websocket:
                try:
                    data = json.loads(message)
                    msg_type = data.get("type")
                    if msg_type == "audio":
                        audio_bytes = base64.b64decode(data.get("data", ""))
                        live_request_queue.send_realtime(
                            types.Blob(
                                data=audio_bytes,
                                mime_type=f"audio/pcm;rate={SEND_SAMPLE_RATE}")
                        )
                    elif msg_type == "video":
                        video_bytes = base64.b64decode(data.get("data", ""))
                        video_mode = data.get("mode", "webcam")
                        stream_logger.info(
                            f"Transmitting video frame from source: {video_mode}")
                        live_request_queue.send_realtime(
                            types.Blob(data=video_bytes, mime_type="image/jpeg")
                        )
                    elif msg_type == "end":
                        stream_logger.info(
                            "Client has concluded data transmission for this turn.")
                    elif msg_type == "text":
                        stream_logger.info(
                            f"Received text from client: {data.get('data')}")
                    elif msg_type == "greet":
                        stream_logger.info(
                            "Client requested the opening greeting.")
                        live_request_queue.send_content(
                            types.Content(
                                role="user",
                                parts=[types.Part(text=GREETING_TRIGGER)],
                            )
                        )
                except json.JSONDecodeError:
                    stream_logger.error(
                        "Could not decode incoming JSON message.")

        async def receive_service_responses():
            # Track user and model outputs between turn completion events
            input_texts = []
            output_texts = []

            # Flag to track if we've seen an interruption in the current turn
            interrupted = False

            # Process responses from the agent
            async for event in runner.run_live(
                user_id=user_id,
                session_id=session_id,
                live_request_queue=live_request_queue,
                run_config=run_config,
            ):
                # Surface model/service errors to the client instead of
                # dropping them silently.
                if event.error_code or event.error_message:
                    stream_logger.error(
                        f"Agent error {event.error_code}: {event.error_message}")
                    await websocket.send(json.dumps({
                        "type": "error",
                        "data": event.error_message or str(event.error_code),
                    }))
                    continue

                # User speech transcription. Incremental fragments arrive with
                # finished=False; a final event repeats the full turn text with
                # finished=True, so the client appends fragments and replaces
                # on the final one.
                if event.input_transcription and event.input_transcription.text:
                    finished = bool(event.input_transcription.finished)
                    if finished:
                        input_texts = [event.input_transcription.text]
                    else:
                        input_texts.append(event.input_transcription.text)
                    await websocket.send(json.dumps({
                        "type": "user_transcript",
                        "data": event.input_transcription.text,
                        "finished": finished,
                    }))

                # Model speech transcription, same fragment/final scheme.
                if event.output_transcription and event.output_transcription.text:
                    finished = bool(event.output_transcription.finished)
                    if finished:
                        output_texts = [event.output_transcription.text]
                    else:
                        output_texts.append(event.output_transcription.text)
                    await websocket.send(json.dumps({
                        "type": "text",
                        "data": event.output_transcription.text,
                        "finished": finished,
                    }))

                # Model audio output
                if event.content and event.content.parts:
                    for part in event.content.parts:
                        if part.inline_data and part.inline_data.data:
                            b64_audio = base64.b64encode(
                                part.inline_data.data).decode("utf-8")
                            await websocket.send(json.dumps({"type": "audio", "data": b64_audio}))

                # Check for interruption
                if event.interrupted and not interrupted:
                    stream_logger.warning(
                        "User has interrupted the stream.")
                    await websocket.send(json.dumps({
                        "type": "interrupted",
                        "data": "Response interrupted by user input"
                    }))
                    interrupted = True

                # Check for turn completion
                if event.turn_complete:
                    # Only send turn_complete if there was no interruption
                    if not interrupted:
                        stream_logger.info(
                            "The model has completed its turn.")
                        await websocket.send(json.dumps({
                            "type": "turn_complete"
                        }))

                    # Log collected transcriptions for debugging
                    if input_texts:
                        stream_logger.info(
                            f"Transcribed user speech: {''.join(input_texts)}")
                    if output_texts:
                        stream_logger.info(
                            f"Generated model response: {''.join(output_texts)}")

                    # Reset for next turn
                    input_texts = []
                    output_texts = []
                    interrupted = False

        # Run both directions until either side finishes (client disconnect or
        # agent stream end), then tear the other down so nothing leaks.
        client_task = asyncio.create_task(
            receive_client_messages(), name="ClientMessageReceiver")
        agent_task = asyncio.create_task(
            receive_service_responses(), name="ServiceResponseReceiver")
        try:
            done, pending = await asyncio.wait(
                {client_task, agent_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            for task in done:
                task.result()  # Re-raise errors (e.g. ConnectionClosed)
        finally:
            live_request_queue.close()


async def main():
    """Main function to start the server"""
    server = StreamingService()
    await server.start_server()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        stream_logger.info("Server is shutting down.")
    except Exception as e:
        stream_logger.critical(f"A fatal unhandled exception occurred: {e}")
        import traceback
        traceback.print_exc()
