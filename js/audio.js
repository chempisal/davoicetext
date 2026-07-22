/* ==========================================================================
   Audio Recorder & Canvas Visualizer Engine
   ========================================================================== */

class AudioRecorderEngine {
    constructor(canvasId, volumeMeterBarId, volumePercentId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
        this.volumeBar = document.getElementById(volumeMeterBarId);
        this.volumePercent = document.getElementById(volumePercentId);

        this.mediaRecorder = null;
        this.audioChunks = [];
        this.stream = null;
        this.audioContext = null;
        this.analyser = null;
        this.source = null;
        this.animationId = null;

        this.audioBlob = null;
        this.audioUrl = null;
        this.isRecording = false;

        // Resize Canvas dynamically
        this.initCanvasSize();
        window.addEventListener('resize', () => this.initCanvasSize());
    }

    initCanvasSize() {
        if (!this.canvas) return;
        const rect = this.canvas.parentElement.getBoundingClientRect();
        this.canvas.width = rect.width * (window.devicePixelRatio || 1);
        this.canvas.height = rect.height * (window.devicePixelRatio || 1);
        if (this.ctx) {
            this.ctx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);
        }
    }

    async startRecording() {
        try {
            // Get microphone stream
            this.stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });

            // Initialize MediaRecorder
            this.audioChunks = [];
            let mimeType = 'audio/webm';
            if (!MediaRecorder.isTypeSupported(mimeType)) {
                if (MediaRecorder.isTypeSupported('audio/mp4')) mimeType = 'audio/mp4';
                else if (MediaRecorder.isTypeSupported('audio/ogg')) mimeType = 'audio/ogg';
                else mimeType = '';
            }

            this.mediaRecorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);

            this.mediaRecorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) {
                    this.audioChunks.push(e.data);
                }
            };

            this.mediaRecorder.start(200); // chunk every 200ms
            this.isRecording = true;

            // Initialize Web Audio API Visualizer
            this.setupAudioContext();
            this.drawVisualizer();

            return true;
        } catch (err) {
            console.error('Error accessing microphone:', err);
            throw err;
        }
    }

    pauseRecording() {
        if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
            this.mediaRecorder.pause();
            return true;
        }
        return false;
    }

    resumeRecording() {
        if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
            this.mediaRecorder.resume();
            return true;
        }
        return false;
    }

    async stopRecording() {
        return new Promise((resolve) => {
            if (!this.mediaRecorder) {
                resolve(null);
                return;
            }

            this.mediaRecorder.onstop = () => {
                const mime = this.mediaRecorder.mimeType || 'audio/webm';
                this.audioBlob = new Blob(this.audioChunks, { type: mime });
                if (this.audioUrl) {
                    URL.revokeObjectURL(this.audioUrl);
                }
                this.audioUrl = URL.createObjectURL(this.audioBlob);
                
                // Cleanup Audio Context & Stream
                this.cleanup();

                resolve({
                    blob: this.audioBlob,
                    url: this.audioUrl,
                    mimeType: mime
                });
            };

            if (this.mediaRecorder.state !== 'inactive') {
                this.mediaRecorder.stop();
            }
            this.isRecording = false;
        });
    }

    setupAudioContext() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        this.audioContext = new AudioCtx();
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.8;

        this.source = this.audioContext.createMediaStreamSource(this.stream);
        this.source.connect(this.analyser);
    }

    drawVisualizer() {
        if (!this.ctx || !this.analyser) return;

        const width = this.canvas.parentElement.clientWidth;
        const height = this.canvas.parentElement.clientHeight;
        const bufferLength = this.analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const draw = () => {
            this.animationId = requestAnimationFrame(draw);
            this.analyser.getByteFrequencyData(dataArray);

            this.ctx.clearRect(0, 0, width, height);

            // Calculate Volume level
            let sum = 0;
            for (let i = 0; i < bufferLength; i++) {
                sum += dataArray[i];
            }
            const average = sum / bufferLength;
            const volumePercentVal = Math.min(100, Math.round((average / 128) * 100));

            // Update Volume Meter UI
            if (this.volumeBar && this.volumePercent) {
                this.volumeBar.style.width = volumePercentVal + '%';
                this.volumePercent.textContent = volumePercentVal + '%';
            }

            // Render Frequency Bars Visualizer
            const barWidth = (width / bufferLength) * 2.2;
            let x = 0;

            const isDark = document.body.classList.contains('dark-theme');

            for (let i = 0; i < bufferLength; i++) {
                const barHeight = (dataArray[i] / 255) * (height * 0.85);

                // Dynamic gradient
                const gradient = this.ctx.createLinearGradient(0, height, 0, 0);
                if (isDark) {
                    gradient.addColorStop(0, '#4f46e5');
                    gradient.addColorStop(0.5, '#0d9488');
                    gradient.addColorStop(1, '#6366f1');
                } else {
                    gradient.addColorStop(0, '#6366f1');
                    gradient.addColorStop(0.6, '#0d9488');
                    gradient.addColorStop(1, '#ef4444');
                }

                this.ctx.fillStyle = gradient;
                this.ctx.beginPath();
                this.ctx.roundRect(x, height - barHeight, barWidth - 2, barHeight, 4);
                this.ctx.fill();

                x += barWidth + 1;
            }
        };

        draw();
    }

    cleanup() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }

        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }

        if (this.audioContext && this.audioContext.state !== 'closed') {
            this.audioContext.close();
            this.audioContext = null;
        }

        if (this.ctx) {
            const width = this.canvas.parentElement.clientWidth;
            const height = this.canvas.parentElement.clientHeight;
            this.ctx.clearRect(0, 0, width, height);
        }

        if (this.volumeBar && this.volumePercent) {
            this.volumeBar.style.width = '0%';
            this.volumePercent.textContent = '0%';
        }
    }
}
