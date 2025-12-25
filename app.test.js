// Unit tests for ReadPace timing logic
// Run with: node app.test.js

const {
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
} = require('./app.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        console.log(`✓ ${name}`);
        passed++;
    } catch (e) {
        console.log(`✗ ${name}`);
        console.log(`  Error: ${e.message}`);
        failed++;
    }
}

function assertEqual(actual, expected, message = '') {
    if (actual !== expected) {
        throw new Error(`Expected ${expected}, got ${actual}. ${message}`);
    }
}

function assertClose(actual, expected, tolerance = 10, message = '') {
    if (Math.abs(actual - expected) > tolerance) {
        throw new Error(`Expected ~${expected} (±${tolerance}), got ${actual}. ${message}`);
    }
}

function assertNull(actual, message = '') {
    if (actual !== null) {
        throw new Error(`Expected null, got ${actual}. ${message}`);
    }
}

// ============================================================
// Timer Creation Tests
// ============================================================

console.log('\n--- Timer Creation ---');

test('createTimer returns fresh state', () => {
    const timer = createTimer();
    assertEqual(timer.isRunning, false);
    assertEqual(timer.isPaused, false);
    assertEqual(timer.startTime, null);
    assertEqual(timer.pausedTime, 0);
    assertEqual(timer.pageCount, 0);
    assertEqual(timer.pageElapsedTimes.length, 0);
});

// ============================================================
// Elapsed Time Tests
// ============================================================

console.log('\n--- Elapsed Time ---');

test('getElapsedTime returns 0 when not running', () => {
    const timer = createTimer();
    assertEqual(getElapsedTime(timer, 1000), 0);
});

test('getElapsedTime calculates correctly while running', () => {
    const timer = createTimer();
    startTimer(timer, 1000);
    assertEqual(getElapsedTime(timer, 1500), 500);
    assertEqual(getElapsedTime(timer, 2000), 1000);
    assertEqual(getElapsedTime(timer, 5000), 4000);
});

test('getElapsedTime returns pausedTime when paused', () => {
    const timer = createTimer();
    startTimer(timer, 1000);
    pauseTimer(timer, 3000); // 2 seconds elapsed
    assertEqual(getElapsedTime(timer, 5000), 2000); // Should still be 2000, not 4000
    assertEqual(getElapsedTime(timer, 10000), 2000); // Even much later
});

// ============================================================
// Pause/Resume Tests (the main bug fix)
// ============================================================

console.log('\n--- Pause/Resume (Bug Fix) ---');

test('pause correctly captures elapsed time', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    pauseTimer(timer, 60000); // Pause after 1 minute

    assertEqual(timer.pausedTime, 60000, 'pausedTime should be 60000');
    assertEqual(timer.isPaused, true);
    assertEqual(getElapsedTime(timer, 120000), 60000, 'elapsed should still be 60000 after pause');
});

test('resume and continue tracking correctly', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    pauseTimer(timer, 60000); // Pause after 1 minute
    resumeTimer(timer, 120000); // Resume 1 minute later

    assertEqual(timer.isPaused, false);
    assertEqual(timer.pausedTime, 60000, 'pausedTime preserved');
    // At time 180000 (1 min after resume), total should be 2 minutes reading time
    assertEqual(getElapsedTime(timer, 180000), 120000);
});

test('multiple pause/resume cycles work correctly', () => {
    const timer = createTimer();

    // Start at t=0
    startTimer(timer, 0);

    // Read for 2 minutes, pause
    pauseTimer(timer, 120000);
    assertEqual(getElapsedTime(timer), 120000, 'After first pause: 2 min');

    // Wait 5 minutes (simulating break), resume
    resumeTimer(timer, 420000);

    // Read for 1 more minute
    const elapsed1 = getElapsedTime(timer, 480000);
    assertEqual(elapsed1, 180000, 'After resume + 1 min: 3 min total');

    // Pause again
    pauseTimer(timer, 480000);
    assertEqual(getElapsedTime(timer), 180000, 'After second pause: still 3 min');

    // Resume and read 30 more seconds
    resumeTimer(timer, 600000);
    assertEqual(getElapsedTime(timer, 630000), 210000, 'Final: 3.5 min');
});

test('average pace correct after pause/resume', () => {
    const timer = createTimer();

    // Start and read 3 pages over 6 minutes (2 min per page)
    startTimer(timer, 0);
    recordPageTurn(timer, 120000); // Page 1 at 2 min
    recordPageTurn(timer, 240000); // Page 2 at 4 min

    // Pause for 10 minutes
    pauseTimer(timer, 360000); // Total reading: 6 min, 2 pages
    resumeTimer(timer, 960000); // 10 min break

    // Read 1 more page in 2 more minutes
    recordPageTurn(timer, 1080000); // Page 3 at 8 min reading time

    // Average should be 8 min / 3 pages = 160000 ms
    const avg = getAveragePace(timer, 1080000);
    assertEqual(avg, 160000, 'Average should be 2:40 per page');
});

// ============================================================
// Page Turn Recording Tests
// ============================================================

console.log('\n--- Page Turn Recording ---');

test('recordPageTurn increments page count', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    recordPageTurn(timer, 1000);
    assertEqual(timer.pageCount, 1);
    recordPageTurn(timer, 2000);
    assertEqual(timer.pageCount, 2);
});

test('recordPageTurn stores elapsed times', () => {
    const timer = createTimer();
    startTimer(timer, 0);

    // Initial elapsed time of 0 is stored at start
    assertEqual(timer.pageElapsedTimes.length, 1);
    assertEqual(timer.pageElapsedTimes[0], 0);

    recordPageTurn(timer, 60000); // 1 minute
    assertEqual(timer.pageElapsedTimes.length, 2);
    assertEqual(timer.pageElapsedTimes[1], 60000);

    recordPageTurn(timer, 180000); // 3 minutes total
    assertEqual(timer.pageElapsedTimes.length, 3);
    assertEqual(timer.pageElapsedTimes[2], 180000);
});

test('recordPageTurn ignored when paused', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    recordPageTurn(timer, 1000);
    pauseTimer(timer, 2000);
    recordPageTurn(timer, 3000); // Should be ignored
    assertEqual(timer.pageCount, 1);
});

// ============================================================
// Last Pace Tests
// ============================================================

console.log('\n--- Last Pace ---');

test('getLastPace returns null with no pages', () => {
    const timer = createTimer();
    assertNull(getLastPace(timer));
});

test('getLastPace returns null with only start marker', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    assertNull(getLastPace(timer)); // Only has [0], need at least 2 entries
});

test('getLastPace calculates first page correctly', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    recordPageTurn(timer, 90000); // 1.5 minutes for first page
    assertEqual(getLastPace(timer), 90000);
});

test('getLastPace calculates subsequent pages correctly', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    recordPageTurn(timer, 60000);  // Page 1: 1 min
    recordPageTurn(timer, 180000); // Page 2: 2 min (from 1:00 to 3:00)
    assertEqual(getLastPace(timer), 120000); // 2 minutes

    recordPageTurn(timer, 210000); // Page 3: 30 sec (from 3:00 to 3:30)
    assertEqual(getLastPace(timer), 30000);
});

test('getLastPace correct after pause/resume', () => {
    const timer = createTimer();
    startTimer(timer, 0);

    recordPageTurn(timer, 60000);  // Page 1 at 1 min elapsed

    // Pause at 2 min elapsed
    pauseTimer(timer, 120000);

    // Resume 10 minutes later (wall clock)
    resumeTimer(timer, 720000);

    // Read for 1 more minute and turn page
    recordPageTurn(timer, 780000); // Page 2 at 3 min elapsed (1+2 from before pause + 1 after)

    // Last page should be from elapsed 60000 to 180000 = 120000 (2 minutes)
    assertEqual(getLastPace(timer), 120000, 'Last page should be 2 minutes reading time');
});

// ============================================================
// Average Pace Tests
// ============================================================

console.log('\n--- Average Pace ---');

test('getAveragePace returns null with no pages', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    assertNull(getAveragePace(timer, 1000));
});

test('getAveragePace calculates correctly', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    recordPageTurn(timer, 60000);  // 1 page in 1 min
    assertEqual(getAveragePace(timer, 60000), 60000);

    recordPageTurn(timer, 180000); // 2 pages in 3 min
    assertEqual(getAveragePace(timer, 180000), 90000); // 1.5 min per page
});

// ============================================================
// Reset Tests
// ============================================================

console.log('\n--- Reset ---');

test('resetTimer clears all state', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    recordPageTurn(timer, 1000);
    recordPageTurn(timer, 2000);
    pauseTimer(timer, 3000);

    resetTimer(timer);

    assertEqual(timer.isRunning, false);
    assertEqual(timer.isPaused, false);
    assertEqual(timer.startTime, null);
    assertEqual(timer.pausedTime, 0);
    assertEqual(timer.pageCount, 0);
    assertEqual(timer.pageElapsedTimes.length, 0);
});

// ============================================================
// Format Functions Tests
// ============================================================

console.log('\n--- Format Functions ---');

test('formatTime formats correctly', () => {
    assertEqual(formatTime(0), '00:00:00');
    assertEqual(formatTime(1000), '00:00:01');
    assertEqual(formatTime(60000), '00:01:00');
    assertEqual(formatTime(3600000), '01:00:00');
    assertEqual(formatTime(3661000), '01:01:01');
    assertEqual(formatTime(36061000), '10:01:01');
});

test('formatPace formats correctly', () => {
    assertEqual(formatPace(0), '0:00');
    assertEqual(formatPace(30000), '0:30');
    assertEqual(formatPace(60000), '1:00');
    assertEqual(formatPace(90000), '1:30');
    assertEqual(formatPace(3600000), '1:00:00');
    assertEqual(formatPace(3661000), '1:01:01');
});

test('formatEstimate formats correctly', () => {
    assertEqual(formatEstimate(60000), '~1 min');
    assertEqual(formatEstimate(300000), '~5 min');
    assertEqual(formatEstimate(3600000), '~1 hr');
    assertEqual(formatEstimate(5400000), '~1 hr 30 min');
    assertEqual(formatEstimate(7200000), '~2 hr');
});

// ============================================================
// Edge Cases
// ============================================================

console.log('\n--- Edge Cases ---');

test('pause when already paused does nothing', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    pauseTimer(timer, 60000);
    const pausedTime1 = timer.pausedTime;
    pauseTimer(timer, 120000); // Should be ignored
    assertEqual(timer.pausedTime, pausedTime1);
});

test('resume when not paused does nothing', () => {
    const timer = createTimer();
    startTimer(timer, 0);
    const startTime1 = timer.startTime;
    resumeTimer(timer, 60000); // Should be ignored
    assertEqual(timer.startTime, startTime1);
});

test('pause when not running does nothing', () => {
    const timer = createTimer();
    pauseTimer(timer, 1000);
    assertEqual(timer.isPaused, false);
    assertEqual(timer.pausedTime, 0);
});

test('very long reading session', () => {
    const timer = createTimer();
    startTimer(timer, 0);

    // Simulate reading 100 pages over 3 hours
    const paceMs = 108000; // 1:48 per page
    for (let i = 1; i <= 100; i++) {
        recordPageTurn(timer, i * paceMs);
    }

    assertEqual(timer.pageCount, 100);
    assertEqual(getAveragePace(timer, 100 * paceMs), paceMs);
});

test('rapid page turns', () => {
    const timer = createTimer();
    startTimer(timer, 0);

    // Flip through pages quickly (10 sec each)
    for (let i = 1; i <= 10; i++) {
        recordPageTurn(timer, i * 10000);
    }

    assertEqual(timer.pageCount, 10);
    assertEqual(getAveragePace(timer, 100000), 10000);
    assertEqual(getLastPace(timer), 10000);
});

// ============================================================
// Results
// ============================================================

console.log('\n========================================');
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log('========================================\n');

if (failed > 0) {
    process.exit(1);
}
