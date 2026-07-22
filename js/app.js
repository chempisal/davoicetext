/* ==========================================================================
   Main Application Controller & Speech Recognition Engine (Continuous & Timestamps)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    // UI Element References
    const elements = {
        languageSelect: document.getElementById('languageSelect'),
        themeToggleBtn: document.getElementById('themeToggleBtn'),
        
        recordingStatus: document.getElementById('recordingStatus'),
        timerMinutes: document.getElementById('timerMinutes'),
        timerSeconds: document.getElementById('timerSeconds'),
        timerMillis: document.getElementById('timerMillis'),
        canvasWrapper: document.querySelector('.canvas-wrapper'),
        
        startRecordBtn: document.getElementById('startRecordBtn'),
        pauseRecordBtn: document.getElementById('pauseRecordBtn'),
        stopRecordBtn: document.getElementById('stopRecordBtn'),
        
        audioPlaybackCard: document.getElementById('audioPlaybackCard'),
        audioPlayer: document.getElementById('audioPlayer'),
        downloadAudioBtn: document.getElementById('downloadAudioBtn'),
        
        transcriptionTextarea: document.getElementById('transcriptionTextarea'),
        listeningIndicator: document.getElementById('listeningIndicator'),
        lineCount: document.getElementById('lineCount'),
        wordCount: document.getElementById('wordCount'),
        
        toggleTimestampBtn: document.getElementById('toggleTimestampBtn'),
        copyTextBtn: document.getElementById('copyTextBtn'),
        speakTextBtn: document.getElementById('speakTextBtn'),
        clearTextBtn: document.getElementById('clearTextBtn'),
        saveHistoryBtn: document.getElementById('saveHistoryBtn'),
        
        exportDropdownBtn: document.getElementById('exportDropdownBtn'),
        exportMenu: document.getElementById('exportMenu'),
        exportTxtBtn: document.getElementById('exportTxtBtn'),
        exportJsonBtn: document.getElementById('exportJsonBtn'),
        exportDocBtn: document.getElementById('exportDocBtn'),
        
        historySearchInput: document.getElementById('historySearchInput'),
        historyList: document.getElementById('historyList'),
        toastContainer: document.getElementById('toastContainer')
    };

    // State Variables
    let audioEngine = new AudioRecorderEngine('visualizerCanvas', 'volumeMeterBar', 'volumePercent');
    let recognition = null;
    let isRecording = false;
    let isPaused = false;
    let isRecognitionActive = false;
    let recognitionLanguage = 'km-KH';
    
    let timerInterval = null;
    let timerStartTime = 0;
    let elapsedTimeBeforePause = 0;
    let watchdogInterval = null;

    // Transcript Segments Array: [{ time: "00:05", text: "..." }]
    let transcriptSegments = [];
    let showTimestamps = true; // Enabled by default as requested by user
    let currentInterimText = '';

    // Setup Event Listeners
    setupEventListeners();

    // Load Initial History & Saved Theme
    renderHistory();
    initTheme();

    /* ==========================================================================
       Non-Stop Unlimited Speech Recognition Engine Loop
       ========================================================================== */
    function startRecognitionLoop() {
        if (!isRecording || isPaused) return;

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) return;

        // Cleanly disconnect previous instance listeners
        if (recognition) {
            recognition.onstart = null;
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.onend = null;
            try { recognition.abort(); } catch (e) {}
        }

        recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.lang = recognitionLanguage;

        recognition.onstart = () => {
            isRecognitionActive = true;
            elements.listeningIndicator.classList.remove('hidden');
        };

        recognition.onresult = (event) => {
            currentInterimText = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                const segmentText = event.results[i][0].transcript;

                if (event.results[i].isFinal) {
                    const cleaned = segmentText.trim();
                    if (cleaned.length > 0) {
                        const currentTimeStr = getFormattedTimer();
                        transcriptSegments.push({
                            time: currentTimeStr,
                            text: cleaned
                        });
                    }
                } else {
                    currentInterimText += segmentText;
                }
            }

            renderTranscriptionText();
        };

        recognition.onerror = (event) => {
            console.warn('Speech Recognition Event Error:', event.error);
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                showToast('សិទ្ធិប្រើប្រាស់ Microphone ត្រូវបានបដិសេធ! សូមបើកសិទ្ធិក្នុង Browser របស់អ្នក។', 'danger');
                stopRecordingProcess();
                return;
            }
            // Seamless instant re-spin on any browser timeout or network error
            if (isRecording && !isPaused) {
                setTimeout(startRecognitionLoop, 10);
            }
        };

        recognition.onend = () => {
            isRecognitionActive = false;
            // Immediate seamless auto-re-spin (10ms) for 100% non-stop continuous speech-to-text
            if (isRecording && !isPaused) {
                setTimeout(startRecognitionLoop, 10);
            } else {
                elements.listeningIndicator.classList.add('hidden');
            }
        };

        try {
            recognition.start();
        } catch (err) {
            console.warn('Error starting speech recognition:', err);
        }
    }

    // Render formatted text based on showTimestamps setting
    function renderTranscriptionText() {
        let fullContent = '';

        if (showTimestamps) {
            const lines = transcriptSegments.map(seg => `[${seg.time}] ${seg.text}`);
            if (currentInterimText) {
                const currentTimeStr = getFormattedTimer();
                lines.push(`[${currentTimeStr}] ${currentInterimText}...`);
            }
            fullContent = lines.join('\n');
        } else {
            const paragraphs = transcriptSegments.map(seg => seg.text).join(' ');
            fullContent = paragraphs + (currentInterimText ? ' ' + currentInterimText : '');
        }

        elements.transcriptionTextarea.value = fullContent;
        updateStats();

        // Auto-scroll to bottom of textarea during live long recording
        elements.transcriptionTextarea.scrollTop = elements.transcriptionTextarea.scrollHeight;
    }

    /* ==========================================================================
       Recording Controls (Start, Pause, Stop)
       ========================================================================== */
    async function startRecordingProcess() {
        try {
            await audioEngine.startRecording();

            recognitionLanguage = elements.languageSelect.value;
            transcriptSegments = [];
            currentInterimText = '';

            isRecording = true;
            isPaused = false;

            // Start continuous non-stop speech recognition loop
            startRecognitionLoop();

            // UI Updates
            elements.recordingStatus.className = 'status-pill recording';
            elements.recordingStatus.innerHTML = '<i class="fa-solid fa-microphone"></i> កំពុងថត និងបម្លែងរហូត... (Non-Stop)';
            elements.canvasWrapper.classList.add('recording');
            
            elements.startRecordBtn.disabled = true;
            elements.pauseRecordBtn.disabled = false;
            elements.stopRecordBtn.disabled = false;
            elements.audioPlaybackCard.classList.add('hidden');

            startTimer();
            startWatchdog();

            showToast('បានចាប់ផ្តើមថតសំឡេង និងបម្លែងជាអក្សររហូតគ្មានដែនកំណត់!', 'success');

        } catch (err) {
            showToast('មិនអាចថតសំឡេងបានទេ! សូមពិនិត្យមើល Microphone របស់អ្នក។', 'danger');
            console.error(err);
        }
    }

    function pauseRecordingProcess() {
        if (!isRecording) return;

        if (!isPaused) {
            audioEngine.pauseRecording();
            try { recognition.abort(); } catch (e) {}
            isRecognitionActive = false;

            isPaused = true;
            pauseTimer();
            stopWatchdog();

            elements.recordingStatus.className = 'status-pill paused';
            elements.recordingStatus.innerHTML = '<i class="fa-solid fa-pause"></i> ត្រូវបានផ្អាក (Paused)';
            elements.pauseRecordBtn.innerHTML = '<i class="fa-solid fa-play"></i> <span>បន្ត (Resume)</span>';
            elements.canvasWrapper.classList.remove('recording');
            showToast('បានផ្អាកការថតសំឡេង', 'warning');
        } else {
            audioEngine.resumeRecording();
            isPaused = false;
            resumeTimer();

            startRecognitionLoop();
            startWatchdog();

            elements.recordingStatus.className = 'status-pill recording';
            elements.recordingStatus.innerHTML = '<i class="fa-solid fa-microphone"></i> កំពុងថត និងបម្លែងរហូត... (Non-Stop)';
            elements.pauseRecordBtn.innerHTML = '<i class="fa-solid fa-pause"></i> <span>ផ្អាក (Pause)</span>';
            elements.canvasWrapper.classList.add('recording');
            showToast('បានបន្តការថត និងបម្លែងសំឡេងរហូត!', 'success');
        }
    }

    async function stopRecordingProcess() {
        if (!isRecording && !isPaused) return;

        isRecording = false;
        isPaused = false;
        stopWatchdog();

        try { recognition.stop(); } catch (e) {}

        const audioResult = await audioEngine.stopRecording();
        stopTimer();

        elements.recordingStatus.className = 'status-pill idle';
        elements.recordingStatus.innerHTML = 'រួចរាល់ (Ready)';
        elements.canvasWrapper.classList.remove('recording');
        elements.listeningIndicator.classList.add('hidden');

        elements.startRecordBtn.disabled = false;
        elements.pauseRecordBtn.disabled = true;
        elements.stopRecordBtn.disabled = true;
        elements.pauseRecordBtn.innerHTML = '<i class="fa-solid fa-pause"></i> <span>ផ្អាក (Pause)</span>';

        currentInterimText = '';
        renderTranscriptionText();

        if (audioResult && audioResult.url) {
            elements.audioPlayer.src = audioResult.url;
            elements.downloadAudioBtn.href = audioResult.url;
            elements.downloadAudioBtn.download = `recording_${Date.now()}.webm`;
            elements.audioPlaybackCard.classList.remove('hidden');
        }

        showToast('បានបញ្ឈប់ការថតសំឡេងវែង និងរក្សាទុករួចរាល់!', 'success');
    }

    /* Watchdog Timer to keep continuous recognition active indefinitely */
    function startWatchdog() {
        stopWatchdog();
        watchdogInterval = setInterval(() => {
            if (isRecording && !isPaused && !isRecognitionActive) {
                console.log('Watchdog restarting active recognition...');
                try {
                    recognition.start();
                } catch (e) {
                    console.log('Watchdog restart info:', e);
                }
            }
        }, 3000);
    }

    function stopWatchdog() {
        if (watchdogInterval) {
            clearInterval(watchdogInterval);
            watchdogInterval = null;
        }
    }

    /* ==========================================================================
       Timer Functions
       ========================================================================== */
    function startTimer() {
        timerStartTime = Date.now();
        elapsedTimeBeforePause = 0;
        updateTimerDisplay(0);

        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            const elapsed = (Date.now() - timerStartTime) + elapsedTimeBeforePause;
            updateTimerDisplay(elapsed);
        }, 30);
    }

    function pauseTimer() {
        clearInterval(timerInterval);
        elapsedTimeBeforePause += Date.now() - timerStartTime;
    }

    function resumeTimer() {
        timerStartTime = Date.now();
        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            const elapsed = (Date.now() - timerStartTime) + elapsedTimeBeforePause;
            updateTimerDisplay(elapsed);
        }, 30);
    }

    function stopTimer() {
        clearInterval(timerInterval);
    }

    function updateTimerDisplay(elapsedMs) {
        const totalSecs = Math.floor(elapsedMs / 1000);
        const mins = Math.floor(totalSecs / 60);
        const secs = totalSecs % 60;
        const millis = Math.floor((elapsedMs % 1000) / 10);

        elements.timerMinutes.textContent = String(mins).padStart(2, '0');
        elements.timerSeconds.textContent = String(secs).padStart(2, '0');
        elements.timerMillis.textContent = String(millis).padStart(2, '0');
    }

    function getFormattedTimer() {
        return `${elements.timerMinutes.textContent}:${elements.timerSeconds.textContent}`;
    }

    /* ==========================================================================
       Toolbar Actions (Timestamp Toggle, Copy, Clear, TTS, Save)
       ========================================================================== */
    elements.toggleTimestampBtn.addEventListener('click', () => {
        showTimestamps = !showTimestamps;
        if (showTimestamps) {
            elements.toggleTimestampBtn.classList.add('active');
            elements.toggleTimestampBtn.innerHTML = '<i class="fa-solid fa-clock"></i> ត្រាពេល (On)';
            showToast('បានបើកត្រាពេលវេលាថត [MM:SS]', 'success');
        } else {
            elements.toggleTimestampBtn.classList.remove('active');
            elements.toggleTimestampBtn.innerHTML = '<i class="fa-solid fa-clock-rotate-left"></i> ត្រាពេល (Off)';
            showToast('បានបិទត្រាពេលវេលាថត', 'info');
        }
        renderTranscriptionText();
    });

    function updateStats() {
        const rawText = elements.transcriptionTextarea.value;
        const text = rawText.trim();
        const words = text ? text.split(/[\s\u200B\u200C]+/).filter(w => w.length > 0).length : 0;
        const lines = text ? rawText.split('\n').filter(l => l.trim().length > 0).length : 0;

        if (elements.lineCount) elements.lineCount.textContent = lines;
        if (elements.wordCount) elements.wordCount.textContent = words;
    }

    elements.languageSelect.addEventListener('change', (e) => {
        recognitionLanguage = e.target.value;
        if (recognition) {
            recognition.lang = recognitionLanguage;
        }
        showToast(`បានផ្លាស់ប្តូរភាសាទៅជា៖ ${e.target.options[e.target.selectedIndex].text}`, 'success');
    });

    elements.copyTextBtn.addEventListener('click', () => {
        const text = elements.transcriptionTextarea.value;
        if (!text.trim()) {
            showToast('គ្មានអក្សរសម្រាប់ចម្លងទេ!', 'warning');
            return;
        }

        navigator.clipboard.writeText(text).then(() => {
            showToast('បានចម្លងអក្សរទៅ Clipboard រួចរាល់!', 'success');
        }).catch(err => {
            showToast('មិនអាចចម្លងអក្សរបានទេ', 'danger');
        });
    });

    elements.clearTextBtn.addEventListener('click', () => {
        if (!elements.transcriptionTextarea.value.trim()) return;
        if (confirm('តើអ្នកប្រាកដជាចង់លុបអក្សរទាំងអស់នេះមែនទេ?')) {
            elements.transcriptionTextarea.value = '';
            transcriptSegments = [];
            currentInterimText = '';
            updateStats();
            showToast('បានលុបអក្សរទាំងអស់', 'success');
        }
    });

    elements.speakTextBtn.addEventListener('click', () => {
        const rawText = elements.transcriptionTextarea.value.trim();
        if (!rawText) {
            showToast('គ្មានអក្សរសម្រាប់អានទេ!', 'warning');
            return;
        }

        // Clean out timestamp headers like [00:12] before speaking
        const cleanTextForSpeech = rawText.replace(/\[\d{2}:\d{2}\]/g, '');

        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(cleanTextForSpeech);
            utterance.lang = recognitionLanguage;
            utterance.rate = 0.95;
            
            showToast('កំពុងអានអក្សរ...', 'success');
            window.speechSynthesis.speak(utterance);
        } else {
            showToast('Browser របស់អ្នកមិនគាំទ្រ Text-to-Speech (TTS) ទេ។', 'danger');
        }
    });

    // Export Handlers
    elements.exportDropdownBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        elements.exportMenu.classList.toggle('hidden');
    });

    document.addEventListener('click', () => {
        elements.exportMenu.classList.add('hidden');
    });

    elements.exportTxtBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const text = elements.transcriptionTextarea.value;
        if (!text.trim()) {
            showToast('គ្មានអក្សរសម្រាប់ Export ទេ!', 'warning');
            return;
        }
        Exporter.downloadTxt(text);
        showToast('បានទាញយកឯកសារ .txt រួចរាល់!', 'success');
    });

    elements.exportJsonBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const text = elements.transcriptionTextarea.value;
        if (!text.trim()) {
            showToast('គ្មានអក្សរសម្រាប់ Export ទេ!', 'warning');
            return;
        }
        const data = {
            title: "Khmer Speech Transcript",
            timestamp: new Date().toISOString(),
            language: recognitionLanguage,
            segments: transcriptSegments,
            fullText: text,
            wordCount: parseInt(elements.wordCount.textContent)
        };
        Exporter.downloadJson(data);
        showToast('បានទាញយកឯកសារ .json រួចរាល់!', 'success');
    });

    elements.exportDocBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const text = elements.transcriptionTextarea.value;
        if (!text.trim()) {
            showToast('គ្មានអក្សរសម្រាប់ Export ទេ!', 'warning');
            return;
        }
        Exporter.downloadDoc(text);
        showToast('បានទាញយកឯកសារ .doc រួចរាល់!', 'success');
    });

    elements.saveHistoryBtn.addEventListener('click', () => {
        const text = elements.transcriptionTextarea.value.trim();
        if (!text) {
            showToast('គ្មានអក្សរសម្រាប់រក្សាទុកទេ!', 'warning');
            return;
        }

        const savedItem = StorageManager.saveRecord({
            text: text,
            segments: transcriptSegments,
            duration: getFormattedTimer(),
            language: recognitionLanguage
        });

        if (savedItem) {
            renderHistory();
            showToast('បានរក្សាទុកក្នុងប្រវត្តិថតរួចរាល់!', 'success');
        }
    });

    /* ==========================================================================
       History Rendering
       ========================================================================== */
    function renderHistory(filterText = '') {
        const history = StorageManager.getHistory();
        elements.historyList.innerHTML = '';

        const filtered = history.filter(item => 
            item.text.toLowerCase().includes(filterText.toLowerCase()) ||
            item.formattedDate.includes(filterText)
        );

        if (filtered.length === 0) {
            elements.historyList.innerHTML = `
                <div class="empty-history">
                    <i class="fa-solid fa-folder-open"></i>
                    <p>${filterText ? 'មិនរកឃើញទិន្នន័យស្វែងរកទេ' : 'មិនទាន់មានប្រវត្តិថតនៅឡើយទេ'}</p>
                </div>
            `;
            return;
        }

        filtered.forEach(item => {
            const itemEl = document.createElement('div');
            itemEl.className = 'history-item';
            itemEl.innerHTML = `
                <div class="item-meta">
                    <span><i class="fa-regular fa-clock"></i> ${item.formattedDate} | <i class="fa-solid fa-stopwatch"></i> ${item.duration}</span>
                    <span class="item-lang">${item.language}</span>
                </div>
                <div class="item-text">${escapeHtml(item.text)}</div>
                <div class="item-actions">
                    <button class="btn btn-sm btn-secondary load-history-btn" data-id="${item.id}">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> យកមកកែ
                    </button>
                    <button class="btn btn-sm btn-outline-danger delete-history-btn" data-id="${item.id}">
                        <i class="fa-solid fa-trash"></i> លុប
                    </button>
                </div>
            `;
            elements.historyList.appendChild(itemEl);
        });

        elements.historyList.querySelectorAll('.load-history-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const rec = history.find(h => h.id === id);
                if (rec) {
                    elements.transcriptionTextarea.value = rec.text;
                    if (rec.segments && Array.isArray(rec.segments)) {
                        transcriptSegments = rec.segments;
                    } else {
                        // parse existing text into segments if available
                        transcriptSegments = [{ time: rec.duration || "00:00", text: rec.text }];
                    }
                    updateStats();
                    showToast('បានយកអក្សរពីប្រវត្តិមកក្នុងប្រអប់កែសម្រួល', 'success');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
            });
        });

        elements.historyList.querySelectorAll('.delete-history-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                if (confirm('តើអ្នកប្រាកដជាចង់លុបកំណត់ត្រានេះមែនទេ?')) {
                    StorageManager.deleteRecord(id);
                    renderHistory(elements.historySearchInput.value);
                    showToast('បានលុបកំណត់ត្រារួចរាល់', 'success');
                }
            });
        });
    }

    elements.historySearchInput.addEventListener('input', (e) => {
        renderHistory(e.target.value);
    });

    /* ==========================================================================
       Theme Toggle & Helpers
       ========================================================================== */
    function initTheme() {
        const savedTheme = localStorage.getItem('khmer_speech_theme');
        if (savedTheme === 'light') {
            document.body.classList.remove('dark-theme');
        } else {
            document.body.classList.add('dark-theme');
        }
    }

    elements.themeToggleBtn.addEventListener('click', () => {
        document.body.classList.toggle('dark-theme');
        const isDark = document.body.classList.contains('dark-theme');
        localStorage.setItem('khmer_speech_theme', isDark ? 'dark' : 'light');
    });

    /* ==========================================================================
       PWA Mobile App Service Worker & Installation Prompt
       ========================================================================== */
    let deferredPrompt = null;
    const installAppBtn = document.getElementById('installAppBtn');

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js').then((reg) => {
                console.log('PWA ServiceWorker registered:', reg.scope);
            }).catch((err) => {
                console.log('ServiceWorker registration error:', err);
            });
        });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        if (installAppBtn) {
            installAppBtn.classList.remove('hidden');
        }
    });

    if (installAppBtn) {
        installAppBtn.addEventListener('click', () => {
            if (deferredPrompt) {
                deferredPrompt.prompt();
                deferredPrompt.userChoice.then((choiceResult) => {
                    if (choiceResult.outcome === 'accepted') {
                        showToast('អរគុណសម្រាប់ការដំឡើងកម្មវិធីលើទូរស័ព្ទ!', 'success');
                    }
                    deferredPrompt = null;
                    installAppBtn.classList.add('hidden');
                });
            }
        });
    }

    function setupEventListeners() {
        elements.startRecordBtn.addEventListener('click', startRecordingProcess);
        elements.pauseRecordBtn.addEventListener('click', pauseRecordingProcess);
        elements.stopRecordBtn.addEventListener('click', stopRecordingProcess);
        elements.transcriptionTextarea.addEventListener('input', updateStats);
    }

    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        
        let iconClass = 'fa-info-circle';
        if (type === 'success') iconClass = 'fa-circle-check';
        if (type === 'danger') iconClass = 'fa-circle-exclamation';
        if (type === 'warning') iconClass = 'fa-triangle-exclamation';

        toast.innerHTML = `<i class="fa-solid ${iconClass}"></i> <span>${escapeHtml(message)}</span>`;
        elements.toastContainer.appendChild(toast);

        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 3000);
    }

    function escapeHtml(str) {
        return str.replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;");
    }
});
