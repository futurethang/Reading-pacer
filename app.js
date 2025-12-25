// ReadPace - Reading Pace Tracker PWA
// Core timing logic is separated for testability

(function() {
    'use strict';

    // ============================================================
    // CORE TIMING LOGIC (testable, no DOM dependencies)
    // ============================================================

    function createTimer() {
        return {
            isRunning: false,
            isPaused: false,
            startTime: null,
            pausedTime: 0,
            pageCount: 0,
            // Store elapsed reading time at each page turn (not absolute timestamps)
            pageElapsedTimes: []
        };
    }

    function getElapsedTime(timer, now = Date.now()) {
        // Not started yet
        if (!timer.isRunning) return 0;
        // Paused - return accumulated time
        if (timer.isPaused) return timer.pausedTime;
        // Running - calculate current elapsed
        if (timer.startTime === null) return timer.pausedTime;
        return now - timer.startTime + timer.pausedTime;
    }

    function startTimer(timer, now = Date.now()) {
        timer.isRunning = true;
        timer.isPaused = false;
        timer.startTime = now;
        timer.pausedTime = 0;
        timer.pageCount = 0;
        timer.pageElapsedTimes = [0]; // Start at elapsed time 0
        return timer;
    }

    function pauseTimer(timer, now = Date.now()) {
        if (!timer.isRunning || timer.isPaused) return timer;

        // Calculate and store elapsed time BEFORE changing state
        timer.pausedTime = now - timer.startTime + timer.pausedTime;
        timer.startTime = null;
        timer.isPaused = true;
        return timer;
    }

    function resumeTimer(timer, now = Date.now()) {
        if (!timer.isRunning || !timer.isPaused) return timer;

        timer.startTime = now;
        timer.isPaused = false;
        return timer;
    }

    function recordPageTurn(timer, now = Date.now()) {
        if (!timer.isRunning || timer.isPaused) return timer;

        timer.pageCount++;
        // Store the elapsed reading time at this page turn
        const elapsed = getElapsedTime(timer, now);
        timer.pageElapsedTimes.push(elapsed);
        return timer;
    }

    function resetTimer(timer) {
        timer.isRunning = false;
        timer.isPaused = false;
        timer.startTime = null;
        timer.pausedTime = 0;
        timer.pageCount = 0;
        timer.pageElapsedTimes = [];
        return timer;
    }

    function getAveragePace(timer, now = Date.now()) {
        if (timer.pageCount === 0) return null;
        return getElapsedTime(timer, now) / timer.pageCount;
    }

    function getLastPace(timer) {
        if (timer.pageElapsedTimes.length < 2) return null;
        const len = timer.pageElapsedTimes.length;
        // Difference between elapsed times = actual reading time for that page
        return timer.pageElapsedTimes[len - 1] - timer.pageElapsedTimes[len - 2];
    }

    // ============================================================
    // FORMATTING UTILITIES (testable, no DOM dependencies)
    // ============================================================

    function formatTime(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        return [
            hours.toString().padStart(2, '0'),
            minutes.toString().padStart(2, '0'),
            seconds.toString().padStart(2, '0')
        ].join(':');
    }

    function formatPace(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        if (totalSeconds < 60) {
            return `0:${totalSeconds.toString().padStart(2, '0')}`;
        }
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        if (minutes < 60) {
            return `${minutes}:${seconds.toString().padStart(2, '0')}`;
        }
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        return `${hours}:${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }

    function formatEstimate(ms) {
        const totalMinutes = Math.round(ms / 60000);
        if (totalMinutes < 60) {
            return `~${totalMinutes} min`;
        }
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        if (minutes === 0) {
            return `~${hours} hr`;
        }
        return `~${hours} hr ${minutes} min`;
    }

    // ============================================================
    // EXPORT FOR TESTING (if in Node.js/test environment)
    // ============================================================

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            createTimer,
            getElapsedTime,
            startTimer,
            pauseTimer,
            resumeTimer,
            recordPageTurn,
            resetTimer,
            getAveragePace,
            getLastPace,
            formatTime,
            formatPace,
            formatEstimate
        };
        return; // Don't run DOM code in test environment
    }

    // ============================================================
    // DOM / UI CODE (browser only)
    // ============================================================

    // State
    const state = {
        timer: createTimer(),
        wakeLock: null,
        timerInterval: null
    };

    // DOM Elements
    const elements = {
        timer: document.getElementById('timer'),
        sessionStatus: document.getElementById('sessionStatus'),
        tapArea: document.getElementById('tapArea'),
        pageCount: document.getElementById('pageCount'),
        tapHint: document.getElementById('tapHint'),
        avgPace: document.getElementById('avgPace'),
        lastPace: document.getElementById('lastPace'),
        pagesInput: document.getElementById('pagesInput'),
        estimateResult: document.getElementById('estimateResult'),
        pauseBtn: document.getElementById('pauseBtn'),
        pauseIcon: document.getElementById('pauseIcon'),
        playIcon: document.getElementById('playIcon'),
        pauseLabel: document.getElementById('pauseLabel'),
        wakeLockBtn: document.getElementById('wakeLockBtn'),
        wakeLockLabel: document.getElementById('wakeLockLabel'),
        resetBtn: document.getElementById('resetBtn'),
        menuBtn: document.getElementById('menuBtn'),
        closeMenuBtn: document.getElementById('closeMenuBtn'),
        menuOverlay: document.getElementById('menuOverlay'),
        sideMenu: document.getElementById('sideMenu'),
        saveSessionBtn: document.getElementById('saveSessionBtn'),
        exportBtn: document.getElementById('exportBtn'),
        sessionsList: document.getElementById('sessionsList')
    };

    // Update timer display
    function updateTimerDisplay() {
        elements.timer.textContent = formatTime(getElapsedTime(state.timer));
    }

    // Update stats display
    function updateStats() {
        const avgPace = getAveragePace(state.timer);
        const lastPace = getLastPace(state.timer);

        elements.avgPace.textContent = avgPace ? formatPace(avgPace) : '--:--';
        elements.lastPace.textContent = lastPace ? formatPace(lastPace) : '--:--';

        updateEstimate();
    }

    // Update estimate
    function updateEstimate() {
        const pages = parseInt(elements.pagesInput.value) || 0;
        const avgPace = getAveragePace(state.timer);

        if (!avgPace || pages <= 0) {
            elements.estimateResult.textContent = '--';
            return;
        }

        const estimatedMs = avgPace * pages;
        elements.estimateResult.textContent = formatEstimate(estimatedMs);
    }

    // Update full display
    function updateDisplay() {
        elements.pageCount.textContent = state.timer.pageCount;
        updateTimerDisplay();
        updateStats();
    }

    // Start session
    function handleStart() {
        startTimer(state.timer);

        elements.pauseBtn.disabled = false;
        elements.sessionStatus.textContent = 'Reading...';
        elements.sessionStatus.className = 'session-status active';
        elements.tapHint.classList.add('hidden');

        state.timerInterval = setInterval(updateTimerDisplay, 1000);
        updateDisplay();
    }

    // Handle tap
    function handleTap() {
        if (!state.timer.isRunning) {
            handleStart();
            return;
        }

        if (state.timer.isPaused) return;

        recordPageTurn(state.timer);

        // Visual feedback
        elements.tapArea.classList.add('pulse');
        setTimeout(() => elements.tapArea.classList.remove('pulse'), 300);

        // Haptic feedback if available
        if (navigator.vibrate) {
            navigator.vibrate(10);
        }

        updateDisplay();
    }

    // Toggle pause
    function togglePause() {
        if (!state.timer.isRunning) return;

        if (state.timer.isPaused) {
            // Resume
            resumeTimer(state.timer);
            state.timerInterval = setInterval(updateTimerDisplay, 1000);

            elements.pauseIcon.style.display = 'block';
            elements.playIcon.style.display = 'none';
            elements.pauseLabel.textContent = 'Pause';
            elements.sessionStatus.textContent = 'Reading...';
            elements.sessionStatus.className = 'session-status active';
        } else {
            // Pause
            pauseTimer(state.timer);
            clearInterval(state.timerInterval);

            elements.pauseIcon.style.display = 'none';
            elements.playIcon.style.display = 'block';
            elements.pauseLabel.textContent = 'Resume';
            elements.sessionStatus.textContent = 'Paused';
            elements.sessionStatus.className = 'session-status paused';
        }

        updateDisplay();
    }

    // Reset session
    function handleReset() {
        if (state.timer.isRunning && state.timer.pageCount > 0) {
            if (!confirm('Reset current session? This cannot be undone.')) {
                return;
            }
        }

        clearInterval(state.timerInterval);
        resetTimer(state.timer);

        elements.pageCount.textContent = '0';
        elements.timer.textContent = '00:00:00';
        elements.avgPace.textContent = '--:--';
        elements.lastPace.textContent = '--:--';
        elements.estimateResult.textContent = '--';
        elements.pauseBtn.disabled = true;
        elements.pauseIcon.style.display = 'block';
        elements.playIcon.style.display = 'none';
        elements.pauseLabel.textContent = 'Pause';
        elements.sessionStatus.textContent = 'Tap to start reading';
        elements.sessionStatus.className = 'session-status';
        elements.tapHint.classList.remove('hidden');
    }

    // Wake Lock
    async function toggleWakeLock() {
        if (state.wakeLock) {
            await releaseWakeLock();
        } else {
            await requestWakeLock();
        }
    }

    async function requestWakeLock() {
        if (!('wakeLock' in navigator)) {
            alert('Wake Lock is not supported on this device');
            return;
        }

        try {
            state.wakeLock = await navigator.wakeLock.request('screen');
            elements.wakeLockBtn.classList.add('active');
            elements.wakeLockLabel.textContent = 'Awake On';

            state.wakeLock.addEventListener('release', () => {
                state.wakeLock = null;
                elements.wakeLockBtn.classList.remove('active');
                elements.wakeLockLabel.textContent = 'Keep Awake';
            });
        } catch (err) {
            console.error('Wake Lock error:', err);
        }
    }

    async function releaseWakeLock() {
        if (state.wakeLock) {
            await state.wakeLock.release();
            state.wakeLock = null;
        }
        elements.wakeLockBtn.classList.remove('active');
        elements.wakeLockLabel.textContent = 'Keep Awake';
    }

    // Re-request wake lock when page becomes visible
    document.addEventListener('visibilitychange', async () => {
        if (document.visibilityState === 'visible' && elements.wakeLockBtn.classList.contains('active') && !state.wakeLock) {
            await requestWakeLock();
        }
    });

    // Menu
    function openMenu() {
        elements.sideMenu.classList.add('open');
        elements.menuOverlay.classList.add('open');
        loadSavedSessions();
    }

    function closeMenu() {
        elements.sideMenu.classList.remove('open');
        elements.menuOverlay.classList.remove('open');
    }

    // Save session
    function saveSession() {
        if (state.timer.pageCount === 0) {
            alert('No pages to save. Start reading first!');
            return;
        }

        const sessions = JSON.parse(localStorage.getItem('readpace_sessions') || '[]');
        const session = {
            id: Date.now(),
            date: new Date().toISOString(),
            pageCount: state.timer.pageCount,
            totalTime: getElapsedTime(state.timer),
            avgPace: getAveragePace(state.timer),
            pageElapsedTimes: state.timer.pageElapsedTimes
        };

        sessions.unshift(session);
        localStorage.setItem('readpace_sessions', JSON.stringify(sessions));

        loadSavedSessions();
        alert('Session saved!');
    }

    // Load saved sessions
    function loadSavedSessions() {
        const sessions = JSON.parse(localStorage.getItem('readpace_sessions') || '[]');

        if (sessions.length === 0) {
            elements.sessionsList.innerHTML = '<p class="no-sessions">No saved sessions</p>';
            return;
        }

        elements.sessionsList.innerHTML = sessions.map(session => {
            const date = new Date(session.date);
            const dateStr = date.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
            });
            const timeStr = date.toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: '2-digit'
            });

            return `
                <div class="session-item" data-id="${session.id}">
                    <div class="session-info">
                        <div class="session-date">${dateStr} at ${timeStr}</div>
                        <div class="session-stats">${session.pageCount} pages • ${formatTime(session.totalTime)} • avg ${formatPace(session.avgPace)}/page</div>
                    </div>
                    <button class="session-delete" data-id="${session.id}" aria-label="Delete session">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                    </button>
                </div>
            `;
        }).join('');
    }

    // Delete session
    function deleteSession(id) {
        if (!confirm('Delete this session?')) return;

        const sessions = JSON.parse(localStorage.getItem('readpace_sessions') || '[]');
        const filtered = sessions.filter(s => s.id !== id);
        localStorage.setItem('readpace_sessions', JSON.stringify(filtered));
        loadSavedSessions();
    }

    // Export data
    function exportData() {
        const sessions = JSON.parse(localStorage.getItem('readpace_sessions') || '[]');

        if (sessions.length === 0 && state.timer.pageCount === 0) {
            alert('No data to export');
            return;
        }

        // Include current session if active
        const data = {
            exportDate: new Date().toISOString(),
            currentSession: state.timer.pageCount > 0 ? {
                pageCount: state.timer.pageCount,
                totalTime: getElapsedTime(state.timer),
                avgPace: getAveragePace(state.timer)
            } : null,
            savedSessions: sessions.map(s => ({
                date: s.date,
                pageCount: s.pageCount,
                totalTime: s.totalTime,
                avgPace: s.avgPace,
                avgPaceFormatted: formatPace(s.avgPace),
                totalTimeFormatted: formatTime(s.totalTime)
            }))
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `readpace-export-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // Event Listeners
    elements.tapArea.addEventListener('click', handleTap);
    elements.pauseBtn.addEventListener('click', togglePause);
    elements.wakeLockBtn.addEventListener('click', toggleWakeLock);
    elements.resetBtn.addEventListener('click', handleReset);
    elements.menuBtn.addEventListener('click', openMenu);
    elements.closeMenuBtn.addEventListener('click', closeMenu);
    elements.menuOverlay.addEventListener('click', closeMenu);
    elements.saveSessionBtn.addEventListener('click', saveSession);
    elements.exportBtn.addEventListener('click', exportData);
    elements.pagesInput.addEventListener('input', updateEstimate);

    // Session list click handling (delegation)
    elements.sessionsList.addEventListener('click', (e) => {
        const deleteBtn = e.target.closest('.session-delete');
        if (deleteBtn) {
            e.stopPropagation();
            deleteSession(parseInt(deleteBtn.dataset.id));
        }
    });

    // Prevent double-tap zoom on tap area
    elements.tapArea.addEventListener('touchend', (e) => {
        e.preventDefault();
        handleTap();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT') return;

        switch(e.code) {
            case 'Space':
                e.preventDefault();
                handleTap();
                break;
            case 'KeyP':
                if (state.timer.isRunning) togglePause();
                break;
            case 'KeyR':
                if (e.metaKey || e.ctrlKey) return; // Don't override browser refresh
                handleReset();
                break;
        }
    });

    // Register service worker
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('Service Worker registered'))
            .catch(err => console.log('Service Worker registration failed:', err));
    }

    // Initialize
    updateDisplay();
})();
