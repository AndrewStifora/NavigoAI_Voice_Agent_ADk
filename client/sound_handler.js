/**
 * Audio processing client for bidirectional audio AI communication
 */

class SoundHandler {
    constructor(serverUrl = 'ws://localhost:8080') {
        this.serverUrl = serverUrl;
        this.ws = null;
        this.recorder = null;
        this.audioContext = null;      // 16 kHz context for microphone capture
        this.playbackContext = null;   // 24 kHz context for assistant audio
        this.isConnected = false;
        this.isRecording = false;
        this.isModelSpeaking = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 3;
        this.sessionId = null;

        // Callbacks
        this.onReady = () => { };
        this.onAudioReceived = () => { };
        this.onTextReceived = () => { };
        this.onUserTranscript = () => { };
        this.onTurnComplete = () => { };
        this.onError = () => { };
        this.onInterrupted = () => { };
        this.onSessionIdReceived = (sessionId) => { };
        this.onConnectionClosed = () => { };

        // Audio playback scheduling
        this.scheduledSources = [];
        this.nextPlayTime = 0;
    }

    // Connect to the WebSocket server
    async openConnection() {
        // Close existing connection if any, detaching its handlers first so a
        // late close event from the old socket can't clobber the new one.
        if (this.ws) {
            try {
                this.ws.onopen = null;
                this.ws.onclose = null;
                this.ws.onerror = null;
                this.ws.onmessage = null;
                this.ws.close();
            } catch (e) {
                console.error("Error closing WebSocket:", e);
            }
        }

        // Reset reconnect attempts if this is a new connection
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            this.reconnectAttempts = 0;
        }

        return new Promise((resolve, reject) => {
            try {
                this.ws = new WebSocket(this.serverUrl);

                const connectionTimeout = setTimeout(() => {
                    if (!this.isConnected) {
                        console.error('Connection timed out');
                        try {
                            this.ws.close();
                        } catch (e) { /* ignore */ }
                        this.attemptReconnect();
                        reject(new Error('Connection timeout'));
                    }
                }, 5000);

                this.ws.onopen = () => {
                    console.log('Connection established');
                    clearTimeout(connectionTimeout);
                    this.reconnectAttempts = 0; // Reset on successful connection
                };

                this.ws.onclose = (event) => {
                    console.log('Connection closed:', event.code, event.reason);
                    const wasConnected = this.isConnected;
                    this.isConnected = false;
                    if (wasConnected) {
                        this.onConnectionClosed();
                    }

                    // Try to reconnect if it wasn't a normal closure
                    if (event.code !== 1000 && event.code !== 1001) {
                        this.attemptReconnect();
                    }
                };

                this.ws.onerror = (error) => {
                    console.error('Connection error:', error);
                    clearTimeout(connectionTimeout);
                    this.onError(error);
                    reject(error);
                };

                this.ws.onmessage = async (event) => {
                    try {
                        const message = JSON.parse(event.data);

                        if (message.type === 'ready') {
                            this.isConnected = true;
                            this.onReady();
                            resolve();
                        }
                        else if (message.type === 'audio') {
                            // Handle receiving audio data from server
                            const audioData = message.data;
                            this.onAudioReceived(audioData);
                            await this.playSound(audioData);
                        }
                        else if (message.type === 'text') {
                            // Assistant transcript: fragments stream in with
                            // finished=false; a final message repeats the full
                            // turn text with finished=true.
                            this.onTextReceived(message.data, message.finished === true);
                        }
                        else if (message.type === 'user_transcript') {
                            this.onUserTranscript(message.data, message.finished === true);
                        }
                        else if (message.type === 'turn_complete') {
                            // Model is done speaking
                            this.isModelSpeaking = false;
                            this.onTurnComplete();
                        }
                        else if (message.type === 'interrupted') {
                            // Response was interrupted
                            this.isModelSpeaking = false;
                            this.onInterrupted(message.data);
                        }
                        else if (message.type === 'error') {
                            // Handle server error
                            this.onError(message.data);
                        }
                        else if (message.type === 'session_id') {
                            // Handle session ID
                            console.log('Session ID received:', message.data);
                            this.sessionId = message.data;
                            this.onSessionIdReceived(message.data);
                        }
                    } catch (error) {
                        console.error('Error handling message:', error);
                    }
                };
            } catch (error) {
                console.error('Error creating connection:', error);
                reject(error);
            }
        });
    }

    // Try to reconnect with exponential backoff
    async attemptReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error('Max reconnection attempts reached');
            return;
        }

        this.reconnectAttempts++;
        const backoffTime = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 10000);

        console.log(`Reconnecting in ${backoffTime}ms (attempt ${this.reconnectAttempts})`);

        setTimeout(async () => {
            try {
                await this.openConnection();
                console.log('Reconnected successfully');
            } catch (error) {
                console.error('Reconnection failed:', error);
            }
        }, backoffTime);
    }

    // Initialize the audio context and recorder
    async setupAudio() {
        try {
            // Request microphone access
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            // Reuse existing audio context if available or create a new one
            if (!this.audioContext || this.audioContext.state === 'closed') {
                console.log("Creating new sound context");
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
                    sampleRate: 16000 // Match the sample rate expected by server
                });
            }

            // Create MediaStreamSource
            const source = this.audioContext.createMediaStreamSource(stream);

            // Create ScriptProcessor for audio processing
            const processor = this.audioContext.createScriptProcessor(4096, 1, 1);

            processor.onaudioprocess = (e) => {
                if (!this.isRecording) return;

                // Get audio data
                const inputData = e.inputBuffer.getChannelData(0);

                // Convert float32 to int16
                const int16Data = new Int16Array(inputData.length);
                for (let i = 0; i < inputData.length; i++) {
                    int16Data[i] = Math.max(-32768, Math.min(32767, Math.floor(inputData[i] * 32768)));
                }

                // Send to server if connected
                if (this.isConnected && this.isRecording) {
                    const audioBuffer = new Uint8Array(int16Data.buffer);
                    const base64Audio = this._arrayBufferToBase64(audioBuffer);

                    this.ws.send(JSON.stringify({
                        type: 'audio',
                        data: base64Audio
                    }));
                }
            };

            // Connect the audio nodes
            source.connect(processor);
            processor.connect(this.audioContext.destination);

            this.recorder = {
                source: source,
                processor: processor,
                stream: stream
            };

            return true;
        } catch (error) {
            console.error('Error setting up audio:', error);
            this.onError(error);
            return false;
        }
    }

    // Start recording audio
    async start() {
        if (!this.recorder) {
            const initialized = await this.setupAudio();
            if (!initialized) return false;
        }

        if (!this.isConnected) {
            try {
                await this.openConnection();
            } catch (error) {
                console.error('Failed to open connection:', error);
                return false;
            }
        }

        // Audio contexts start suspended until a user gesture
        if (this.audioContext && this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }

        this.isRecording = true;
        return true;
    }

    // Stop recording audio
    stop() {
        this.isRecording = false;

        // Send end message to server
        if (this.isConnected) {
            this.ws.send(JSON.stringify({
                type: 'end'
            }));
        }
    }

    // Send a small control/JSON message to the server (e.g. a greeting request).
    sendMessage(message) {
        if (this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
                this.ws.send(JSON.stringify(message));
                return true;
            } catch (e) {
                console.error('Error sending message:', e);
            }
        }
        return false;
    }

    // Decode and schedule received audio for gapless playback
    async playSound(base64Audio) {
        try {
            // Dedicated 24 kHz context so assistant audio isn't resampled
            // through the 16 kHz capture context
            if (!this.playbackContext || this.playbackContext.state === 'closed') {
                this.playbackContext = new (window.AudioContext || window.webkitAudioContext)({
                    sampleRate: 24000 // Match the sample rate received from server
                });
                this.nextPlayTime = 0;
            }

            // Resume audio context if suspended
            if (this.playbackContext.state === 'suspended') {
                await this.playbackContext.resume();
            }

            // Decode the base64 audio data (16-bit PCM, mono, 24 kHz)
            const audioData = this._base64ToArrayBuffer(base64Audio);
            const int16Array = new Int16Array(audioData);
            const float32Array = new Float32Array(int16Array.length);
            for (let i = 0; i < int16Array.length; i++) {
                float32Array[i] = int16Array[i] / 32768.0;
            }

            const audioBuffer = this.playbackContext.createBuffer(1, float32Array.length, 24000);
            audioBuffer.getChannelData(0).set(float32Array);

            const source = this.playbackContext.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(this.playbackContext.destination);

            // Schedule each chunk right after the previous one so chunks play
            // back-to-back without audible gaps
            const startTime = Math.max(this.playbackContext.currentTime, this.nextPlayTime);
            source.start(startTime);
            this.nextPlayTime = startTime + audioBuffer.duration;

            this.scheduledSources.push(source);
            source.onended = () => {
                const index = this.scheduledSources.indexOf(source);
                if (index !== -1) {
                    this.scheduledSources.splice(index, 1);
                }
            };

            // Set flag to indicate model is speaking
            this.isModelSpeaking = true;
        } catch (error) {
            console.error('Error playing sound:', error);
        }
    }

    // Interrupt current playback
    interrupt() {
        this.isModelSpeaking = false;

        // Stop everything that is playing or scheduled
        for (const source of this.scheduledSources) {
            try {
                source.onended = null;
                source.stop();
                source.disconnect();
            } catch (e) {
                // Ignore errors if already stopped
            }
        }
        this.scheduledSources = [];
        this.nextPlayTime = 0;
    }

    // Cleanup resources
    close() {
        this.stop();

        // Reset session ID
        this.sessionId = null;

        // Stop any audio playback
        this.interrupt();
        this.isModelSpeaking = false;

        // Clean up recorder
        if (this.recorder) {
            try {
                this.recorder.stream.getTracks().forEach(track => track.stop());
                this.recorder.source.disconnect();
                this.recorder.processor.disconnect();
                this.recorder = null;
            } catch (e) {
                console.error("Error cleaning up recorder:", e);
            }
        }

        // Close audio contexts
        for (const ctx of [this.audioContext, this.playbackContext]) {
            if (ctx && ctx.state !== 'closed') {
                try {
                    ctx.close().catch(e => console.error("Error closing audio context:", e));
                } catch (e) {
                    console.error("Error closing audio context:", e);
                }
            }
        }
        this.audioContext = null;
        this.playbackContext = null;

        // Close WebSocket
        if (this.ws) {
            try {
                if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
                    this.ws.close();
                }
                this.ws = null;
            } catch (e) {
                console.error("Error closing WebSocket:", e);
            }
        }

        this.isConnected = false;
    }

    // Utility: Convert ArrayBuffer to Base64
    _arrayBufferToBase64(buffer) {
        let binary = '';
        const bytes = new Uint8Array(buffer);
        const len = bytes.byteLength;
        for (let i = 0; i < len; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    // Utility: Convert Base64 to ArrayBuffer
    _base64ToArrayBuffer(base64) {
        const binaryString = atob(base64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes.buffer;
    }
}
