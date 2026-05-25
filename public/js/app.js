let dynamicRegisteredExercises = [];
let masterWorkoutLogs = [];
let layoutDebounceTimers = {};
let activeChartInstances = {};

let isSortingModeActive = false;
let currentlyDraggedTileNode = null;

// Track the current resolution filter state per exercise key ("day", "week", "month")
let exerciseChartTimeframes = {};

// Keep track of the currently viewed calendar month
let currentDisplayedDate = new Date(); 

// Default microcycle payload configuration
const defaultWeekDays = [
    { key: 'Mon', label: 'Monday', type: 'work', assignment: 'High Volume Pull + Core Matrix' },
    { key: 'Tue', label: 'Tuesday', type: 'work', assignment: 'Absolute Statics Overload' },
    { key: 'Wed', label: 'Wednesday', type: 'off', assignment: 'Strategic Neural Recovery Day' },
    { key: 'Thu', label: 'Thursday', type: 'work', assignment: 'Kinematic Explosive Block' },
    { key: 'Fri', label: 'Friday', type: 'work', assignment: 'Full-Stack Conditioning Splice' },
    { key: 'Sat', label: 'Saturday', type: 'off', assignment: 'Deep Muscle De-loading Window' },
    { key: 'Sun', label: 'Sunday', type: 'off', assignment: 'Complete System Re-calibration' }
];

// INITIALIZATION ROUTINE ON SITE STARTUP
window.addEventListener('DOMContentLoaded', async () => {
    const cachedTheme = localStorage.getItem('coach-panel-theme') || 'dark';
    document.documentElement.setAttribute('data-theme', cachedTheme);
    updateThemeToggleButtonUI(cachedTheme);
    
    initializeWeeklyScheduleFramework();
    renderMonthlyCalendarView(); 
    await loadDynamicExerciseSchemaList();
});

// RENDER MICROCYCLE PLANNING TILES
function initializeWeeklyScheduleFramework() {
    const scheduleContainer = document.getElementById('weeklyScheduleGrid');
    if (!scheduleContainer) return;
    scheduleContainer.innerHTML = '';

    const storedSchedule = JSON.parse(localStorage.getItem('coach-weekly-schedule')) || defaultWeekDays;

    storedSchedule.forEach((day, index) => {
        const card = document.createElement('div');
        card.className = `schedule-day-card ${day.type === 'off' ? 'off-day' : 'work-day'}`;
        card.id = `schedule-${day.key}`;
        
        card.innerHTML = `
            <div class="day-label">
                <span>${day.label}</span>
                <span class="day-type-badge ${day.type === 'off' ? 'badge-off' : 'badge-work'}" 
                      style="cursor:pointer;" onclick="toggleDayTypeAssignment('${day.key}')">
                    ${day.type === 'off' ? 'OFF' : 'WORK'}
                </span>
            </div>
            <textarea class="schedule-textarea" id="textarea-${day.key}" placeholder="Add prescriptions..." oninput="saveWeeklyScheduleState()">${day.assignment}</textarea>
            <button class="day-action-btn coach-suggest-btn" onclick="coachAutoRegulateDayPlan('${day.key}', ${index})">🤖 Auto-Regulate</button>
        `;
        scheduleContainer.appendChild(card);
    });
    localStorage.setItem('coach-weekly-schedule', JSON.stringify(storedSchedule));
}

function toggleDayTypeAssignment(dayKey) {
    const storedSchedule = JSON.parse(localStorage.getItem('coach-weekly-schedule'));
    const targetDay = storedSchedule.find(d => d.key === dayKey);
    if(targetDay) {
        targetDay.type = targetDay.type === 'work' ? 'off' : 'work';
        targetDay.assignment = targetDay.type === 'off' ? 'Rest Day Recommended' : 'Custom High Volume Track';
        localStorage.setItem('coach-weekly-schedule', JSON.stringify(storedSchedule));
        initializeWeeklyScheduleFramework();
    }
}

function saveWeeklyScheduleState() {
    const storedSchedule = JSON.parse(localStorage.getItem('coach-weekly-schedule'));
    storedSchedule.forEach(day => {
        const area = document.getElementById(`textarea-${day.key}`);
        if(area) day.assignment = area.value;
    });
    localStorage.setItem('coach-weekly-schedule', JSON.stringify(storedSchedule));
}

function coachAutoRegulateDayPlan(dayKey, index) {
    const storedSchedule = JSON.parse(localStorage.getItem('coach-weekly-schedule'));
    const targetDay = storedSchedule.find(d => d.key === dayKey);
    if (!targetDay) return;

    let cumulativeRepsRealized = 0;
    masterWorkoutLogs.slice(0, 5).forEach(l => cumulativeRepsRealized += l.actualRepsTotal);

    if (cumulativeRepsRealized > 180 && index % 3 === 0) {
        targetDay.type = 'off';
        targetDay.assignment = '🤖 Instructor Alert: System Fatigue high. Switched to Off Day.';
    } else {
        targetDay.type = 'work';
        if (dynamicRegisteredExercises.length > 0) {
            const rotationIdx = index % dynamicRegisteredExercises.length;
            const selectedDiscipline = dynamicRegisteredExercises[rotationIdx].exercise_name;
            targetDay.assignment = `🤖 Focus: Progression on ${selectedDiscipline} Block.`;
        } else {
            targetDay.assignment = '🤖 Dynamic Matrix Active: Focus on Compound Metrics.';
        }
    }

    localStorage.setItem('coach-weekly-schedule', JSON.stringify(storedSchedule));
    initializeWeeklyScheduleFramework();
}

// MONTHLY WORKOUT LOG MATRIX CALENDAR RENDER ENGINE
function shiftCalendarMonth(directionMultiplier) {
    currentDisplayedDate.setMonth(currentDisplayedDate.getMonth() + directionMultiplier);
    renderMonthlyCalendarView();
}

function renderMonthlyCalendarView() {
    const calendarGrid = document.getElementById('monthlyCalendarGrid');
    const titleLabel = document.getElementById('calendarMonthYearTitle');
    if (!calendarGrid || !titleLabel) return;

    calendarGrid.innerHTML = '';
    const year = currentDisplayedDate.getFullYear();
    const month = currentDisplayedDate.getMonth();
    
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    titleLabel.textContent = `${monthNames[month]} ${year}`;

    const firstDayIndex = new Date(year, month, 1).getDay();
    const adjustedStartDay = firstDayIndex === 0 ? 6 : firstDayIndex - 1;
    const totalDaysInMonth = new Date(year, month + 1, 0).getDate();

    for (let i = 0; i < adjustedStartDay; i++) {
        const paddingCell = document.createElement('div');
        paddingCell.className = 'calendar-day-cell empty-cell';
        calendarGrid.appendChild(paddingCell);
    }

    const todayDate = new Date();

    for (let dayNum = 1; dayNum <= totalDaysInMonth; dayNum++) {
        const dayCell = document.createElement('div');
        dayCell.className = 'calendar-day-cell';
        
        if (todayDate.getDate() === dayNum && todayDate.getMonth() === month && todayDate.getFullYear() === year) {
            dayCell.classList.add('current-today');
        }

        dayCell.innerHTML = `<div class="cell-date-num">${dayNum}</div>`;

        const matchesDateString = (logTimestamp) => {
            if (!logTimestamp) return false;
            const parsedLogDate = new Date(logTimestamp);
            if (!isNaN(parsedLogDate.getTime())) {
                return parsedLogDate.getDate() === dayNum && parsedLogDate.getMonth() === month && parsedLogDate.getFullYear() === year;
            }
            const pad = (n) => String(n).padStart(2, '0');
            return logTimestamp.includes(`${pad(dayNum)}.${pad(month + 1)}.${year}`) || logTimestamp.includes(`${month + 1}/${dayNum}/${year}`);
        };

        const daysWorkouts = masterWorkoutLogs.filter(log => matchesDateString(log.timestamp));

        daysWorkouts.forEach(workout => {
            const indicator = document.createElement('div');
            indicator.className = 'calendar-workout-indicator';
            indicator.title = `${workout.exercise} (${workout.splitSignature}) \nVol Done: ${workout.actualRepsTotal}`;
            indicator.textContent = `${workout.exercise}: ${workout.actualRepsTotal}`;
            indicator.onclick = (e) => { e.stopPropagation(); showSavedRowDetails(workout.id); };
            dayCell.appendChild(indicator);
        });

        calendarGrid.appendChild(dayCell);
    }
}

// VISUAL INTERFACE THEME CONTROLLER
function toggleDashboardTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
    
    document.documentElement.setAttribute('data-theme', nextTheme);
    localStorage.setItem('coach-panel-theme', nextTheme);
    updateThemeToggleButtonUI(nextTheme);
    
    if (document.getElementById('analyticsBlock').classList.contains('visible')) {
        generateTrendCharts();
    }
}

function updateThemeToggleButtonUI(theme) {
    const btn = document.getElementById('themeToggleBtn');
    if (!btn) return;
    btn.textContent = theme === 'dark' ? "☀️ Light Mode" : "🌙 Dark Mode";
}

// BACKEND API SYNC DATA ROUTINES
async function loadDynamicExerciseSchemaList() {
    try {
        const res = await fetch('/api/exercises');
        if (res.status === 401) { window.location.href = '/login'; return; }
        dynamicRegisteredExercises = await res.json();
        
        // Initialize time filter arrays for tracking metrics natively
        dynamicRegisteredExercises.forEach(ex => {
            if (!exerciseChartTimeframes[ex.exercise_key]) {
                exerciseChartTimeframes[ex.exercise_key] = 'day';
            }
        });

        buildExerciseHTMLCardsStructure();
        buildDatabaseFilterMenuDropdown();
        buildChartCanvasesGridElements();
        
        await syncUserPreferencesFromServer();
        await syncLogsFromServer();
    } catch (e) { console.error("Error building system interface layout engine:", e); }
}

function buildExerciseHTMLCardsStructure() {
    const wrapper = document.getElementById('dynamicCardsWrapperContainer');
    if (!wrapper) return;
    wrapper.innerHTML = '';

    dynamicRegisteredExercises.forEach(ex => {
        const tile = document.createElement('div');
        tile.className = 'exercise-tile';
        tile.id = `tile-${ex.exercise_key}`;
        tile.setAttribute('data-key', ex.exercise_key);
        
        tile.innerHTML = `
            <div class="tile-title" data-name="${ex.exercise_name}">
                <span class="title-text-span" title="${ex.exercise_name}">${ex.exercise_name}</span>
                <span class="exercise-icon">${ex.icon}</span>
                <button class="tile-action-inline-btn edit-action-btn" title="Rename" onclick="renameExerciseRoutineType('${ex.exercise_key}')">✏️</button>
                <button class="tile-action-inline-btn delete-action-btn" title="Remove" onclick="deleteExerciseRoutineType('${ex.exercise_key}')">❌</button>
            </div>
            <div class="tile-setup-inputs">
                <div class="setup-group"><label>Sets</label><input type="number" class="input-sets" min="1" value="4" oninput="handleSetsInputUpdate('${ex.exercise_key}')"></div>
                <div class="setup-group"><label>Reps</label><input type="number" class="input-reps" min="1" value="10" oninput="handleInputUpdate('${ex.exercise_key}')"></div>
            </div>
            <button class="generate-workout-btn" onclick="generateSmartProgressionWorkout('${ex.exercise_key}')">📋 Auto-Regulate Targets</button>
            <div class="sets-tracking-area">
                <div class="sets-rows-container" id="container-${ex.exercise_key}"></div>
                <div class="tile-summary-box">Prescribed Vol: <span id="tgt-${ex.exercise_key}">0</span> | Executed: <span id="act-${ex.exercise_key}" style="font-weight:bold; color:#10b981;">0</span></div>
                <button class="btn log-btn save-action-btn" onclick="commitRowToDatabase('${ex.exercise_key}')">Log Single Exercise</button>
            </div>
        `;
        wrapper.appendChild(tile);
        regenerateWorkoutRows(ex.exercise_key);
    });

    if (isSortingModeActive) applyDragSortingEventListeners();
}

function generateSmartProgressionWorkout(tileId) {
    const tile = document.getElementById(`tile-${tileId}`);
    const cleanExerciseName = tile.querySelector('.tile-title').getAttribute('data-name');
    const historyRows = masterWorkoutLogs.filter(log => log.exercise === cleanExerciseName);
    
    let targetSets = 4;
    let targetReps = 10;

    if (historyRows.length > 0) {
        const lastLog = historyRows[0]; 
        const configSplit = lastLog.splitSignature.split('x');
        const prevSets = parseInt(configSplit[0]) || 4;
        const expectedTotal = lastLog.expectedRepsTotal;
        const actualTotal = lastLog.actualRepsTotal;
        const actualAverageRepsPerSet = Math.round(actualTotal / prevSets);

        if (expectedTotal > 0) {
            const efficiencyRate = actualTotal / expectedTotal;
            if (actualTotal >= expectedTotal) {
                let progressiveReps = actualAverageRepsPerSet + (efficiencyRate >= 1.5 ? 2 : 1);
                if (progressiveReps > 25) {
                    targetSets = Math.min(6, prevSets + 1); 
                    targetReps = 12; 
                } else {
                    targetSets = prevSets;
                    targetReps = progressiveReps;
                }
            } else if (efficiencyRate >= 0.85 && efficiencyRate < 1.00) {
                targetSets = prevSets;
                targetReps = Math.max(actualAverageRepsPerSet, 5);
            } else {
                targetSets = prevSets;
                targetReps = Math.max(5, actualAverageRepsPerSet - 2);
            }
        }
    }

    tile.querySelector('.input-sets').value = targetSets;
    tile.querySelector('.input-reps').value = targetReps;
    handleInputUpdate(tileId);
}

// DRAG AND DROP REORDER SYSTEM
function toggleRearrangeLayoutMode() {
    const toggleBtn = document.getElementById('reorderToggleBtn');
    isSortingModeActive = !isSortingModeActive;

    if (isSortingModeActive) {
        toggleBtn.textContent = "💾 Freeze Ordered Sequence";
        toggleBtn.classList.add('sorting-active');
        applyDragSortingEventListeners();
    } else {
        toggleBtn.textContent = "↕️ Re-order Prescriptions";
        toggleBtn.classList.remove('sorting-active');
        saveNewLayoutSequenceToServer();
    }
}

function applyDragSortingEventListeners() {
    const tiles = document.querySelectorAll('.exercise-tile');
    tiles.forEach(tile => {
        tile.classList.add('sorting-mode');
        tile.setAttribute('draggable', 'true');
        tile.querySelectorAll('input, button').forEach(el => el.style.pointerEvents = 'none');

        tile.addEventListener('dragstart', (e) => {
            currentlyDraggedTileNode = tile;
            e.dataTransfer.effectAllowed = 'move';
            tile.style.opacity = '0.4';
        });

        tile.addEventListener('dragend', () => {
            currentlyDraggedTileNode.style.opacity = '1';
            tiles.forEach(t => t.classList.remove('drag-over-active'));
            currentlyDraggedTileNode = null;
        });

        tile.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (tile !== currentlyDraggedTileNode) tile.classList.add('drag-over-active');
            return false;
        });

        tile.addEventListener('dragleave', () => tile.classList.remove('drag-over-active'));

        tile.addEventListener('drop', (e) => {
            e.stopPropagation();
            if (currentlyDraggedTileNode !== tile) {
                const gridContainer = document.getElementById('dynamicCardsWrapperContainer');
                const elementsArray = [...gridContainer.querySelectorAll('.exercise-tile')];
                const draggedIndex = elementsArray.indexOf(currentlyDraggedTileNode);
                const targetIndex = elementsArray.indexOf(tile);

                if (draggedIndex < targetIndex) {
                    gridContainer.insertBefore(currentlyDraggedTileNode, tile.nextSibling);
                } else {
                    gridContainer.insertBefore(currentlyDraggedTileNode, tile);
                }
            }
            return false;
        });
    });
}

async function saveNewLayoutSequenceToServer() {
    const gridContainer = document.getElementById('dynamicCardsWrapperContainer');
    const elementsArray = [...gridContainer.querySelectorAll('.exercise-tile')];
    const keysOrderArray = elementsArray.map(tile => tile.getAttribute('data-key'));

    elementsArray.forEach(tile => {
        tile.classList.remove('sorting-mode');
        tile.removeAttribute('draggable');
        tile.querySelectorAll('input, button').forEach(el => el.style.pointerEvents = 'auto');
    });

    try {
        const res = await fetch('/api/exercises/reorder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keysOrderArray })
        });
        if (res.ok) await loadDynamicExerciseSchemaList();
    } catch (e) { console.error("Could not write order mapping adjustments:", e); }
}

function buildDatabaseFilterMenuDropdown() {
    const filterMenu = document.getElementById('dbFilter');
    if (!filterMenu) return;
    filterMenu.innerHTML = '<option value="All">Review All Block Entries</option>';
    dynamicRegisteredExercises.forEach(ex => {
        filterMenu.innerHTML += `<option value="${ex.exercise_name}">${ex.exercise_name}</option>`;
    });
}

// INJECT INTERACTIVE TIMELINE CHARTS CONTROL BAR LAYER
function buildChartCanvasesGridElements() {
    const grid = document.getElementById('dynamicChartsGridWrapper');
    if (!grid) return;
    grid.innerHTML = '';
    
    dynamicRegisteredExercises.forEach(ex => {
        grid.innerHTML += `
            <div class="chart-wrapper" id="wrapper-chart-${ex.exercise_key}">
                <div class="chart-controls-header">
                    <span class="chart-title-label">${ex.exercise_name} Trends</span>
                    <div style="display: flex; gap: 6px; align-items: center;">
                        <div class="timeframe-switch-group">
                            <button class="time-tab-btn active" id="tab-day-${ex.exercise_key}" onclick="changeChartIntervalTimeline('${ex.exercise_key}', 'day')">Days</button>
                            <button class="time-tab-btn" id="tab-week-${ex.exercise_key}" onclick="changeChartIntervalTimeline('${ex.exercise_key}', 'week')">Weeks</button>
                            <button class="time-tab-btn" id="tab-month-${ex.exercise_key}" onclick="changeChartIntervalTimeline('${ex.exercise_key}', 'month')">Months</button>
                        </div>
                        <button class="fullscreen-toggle-btn" title="Toggle Fullscreen Size" onclick="toggleFullscreenGraphView('${ex.exercise_key}')">👁️ Fullscreen</button>
                    </div>
                </div>
                <div class="chart-canvas-container">
                    <canvas id="chart-${ex.exercise_key}"></canvas>
                </div>
            </div>`;
    });
}

function toggleFullscreenGraphView(key) {
    const wrapper = document.getElementById(`wrapper-chart-${key}`);
    if (!wrapper) return;
    
    wrapper.classList.toggle('fullscreen-active');
    
    // Check if the graph is currently fullscreen
    if (wrapper.classList.contains('fullscreen-active')) {
        // Disable scroll on the main page body
        document.body.style.overflow = 'hidden';
    } else {
        // Re-enable scroll when exiting fullscreen mode
        document.body.style.overflow = '';
    }
    
    // Automatically trigger refit parameters on resizing instances
    if (activeChartInstances[key]) {
        activeChartInstances[key].resize();
    }
}

function changeChartIntervalTimeline(key, selectedFrame) {
    exerciseChartTimeframes[key] = selectedFrame;
    
    const container = document.getElementById(`wrapper-chart-${key}`);
    container.querySelectorAll('.time-tab-btn').forEach(b => b.classList.remove('active'));
    
    const activeTab = document.getElementById(`tab-${selectedFrame}-${key}`);
    if (activeTab) activeTab.classList.add('active');
    
    generateTrendCharts();
}

async function renameExerciseRoutineType(key) {
    const matchingEx = dynamicRegisteredExercises.find(ex => ex.exercise_key === key);
    if (!matchingEx) return;

    const updatedName = prompt(`Modify tracking label profile for "${matchingEx.exercise_name}":`, matchingEx.exercise_name);
    if (!updatedName || updatedName.trim() === "" || updatedName.trim() === matchingEx.exercise_name) return;

    try {
        const res = await fetch(`/api/exercises/${key}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newName: updatedName.trim() })
        });
        if (res.ok) await loadDynamicExerciseSchemaList();
    } catch(e) { console.error("Rename transaction sequence error:", e); }
}

async function deleteExerciseRoutineType(key) {
    const matchingEx = dynamicRegisteredExercises.find(ex => ex.exercise_key === key);
    if (!matchingEx) return;

    if (confirm(`Confirm permanent removal of prescription block "${matchingEx.exercise_name}"?\nAll history logs under this tag will be removed.`)) {
        try {
            const res = await fetch(`/api/exercises/${key}`, { method: 'DELETE' });
            if (res.ok) await loadDynamicExerciseSchemaList();
        } catch (e) { console.error("Delete process routing failure:", e); }
    }
}

async function submitNewExerciseTypeToServer() {
    const nameInput = document.getElementById('newExerciseName');
    const iconSelect = document.getElementById('newExerciseIcon');
    if (!nameInput || !iconSelect) return;
    const name = nameInput.value.trim();
    const icon = iconSelect.value;

    if (!name) { alert("Label name is blank."); return; }

    try {
        const res = await fetch('/api/exercises', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, icon })
        });
        if (res.ok) {
            nameInput.value = '';
            await loadDynamicExerciseSchemaList();
        }
    } catch (e) { console.error("Failed to post configuration data:", e); }
}

async function syncUserPreferencesFromServer() {
    try {
        const res = await fetch('/api/preferences');
        const prefs = await res.json();
        prefs.forEach(pref => {
            const tile = document.getElementById(`tile-${pref.exercise_id}`);
            if (tile) {
                tile.querySelector('.input-sets').value = pref.sets;
                tile.querySelector('.input-reps').value = pref.reps;
                regenerateWorkoutRows(pref.exercise_id);
            }
        });
    } catch (e) { console.error("Could not load tracking split profiles:", e); }
}

function handleInputUpdate(tileId) {
    regenerateWorkoutRows(tileId);
    clearTimeout(layoutDebounceTimers[tileId]);
    layoutDebounceTimers[tileId] = setTimeout(async () => {
        const tile = document.getElementById(`tile-${tileId}`);
        const sets = parseInt(tile.querySelector('.input-sets').value) || 1;
        const reps = parseInt(tile.querySelector('.input-reps').value) || 0;
        await fetch('/api/preferences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ exerciseId: tileId, sets, reps })
        });
    }, 800);
}

function handleSetsInputUpdate(tileId) {
    regenerateWorkoutRows(tileId);
    clearTimeout(layoutDebounceTimers[tileId]);
    layoutDebounceTimers[tileId] = setTimeout(async () => {
        const tile = document.getElementById(`tile-${tileId}`);
        const sets = parseInt(tile.querySelector('.input-sets').value) || 1;
        const reps = parseInt(tile.querySelector('.input-reps').value) || 0;
        await fetch('/api/preferences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ exerciseId: tileId, sets, reps })
        });
    }, 800);
}

async function syncLogsFromServer() {
    try {
        const res = await fetch('/api/logs');
        masterWorkoutLogs = await res.json();
        
        renderGlobalDatabaseTable();
        renderMonthlyCalendarView(); 
        
        if (document.getElementById('analyticsBlock').classList.contains('visible')) {
            generateTrendCharts();
        }
    } catch (e) { console.error("Logs synchronization error:", e); }
}

function toggleAnalyticsBlock() {
    const panel = document.getElementById('analyticsBlock');
    if (!panel) return;
    panel.classList.toggle('visible');
    if (panel.classList.contains('visible')) {
        generateTrendCharts();
        panel.scrollIntoView({ behavior: 'smooth' });
    }
}

// HELPER ROUTINE FOR GRAPH INTERVAL BUCKETS GROUPING
function getISOWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1));
    return Math.ceil((((d - yearStart) / 86400000) + 1)/7);
}

// HELPER ROUTINE FOR ROBUST DATE PARSING
function safelyParseTimestamp(dateStr) {
    if (!dateStr) return new Date();
    
    // If it's already a clean ISO or standard format, parse it directly
    let parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) return parsed;

    // Handle dot-separated dates common in local environments (e.g., "25.05.2026 21:00")
    try {
        const parts = dateStr.split(' ');
        const dateParts = parts[0].split('.');
        if (dateParts.length === 3) {
            const day = parseInt(dateParts[0], 10);
            const month = parseInt(dateParts[1], 10) - 1; // JS Months are 0-11
            const year = parseInt(dateParts[2], 10);
            
            if (parts[1]) {
                const timeParts = parts[1].split(':');
                return new Date(year, month, day, parseInt(timeParts[0], 10), parseInt(timeParts[1], 10));
            }
            return new Date(year, month, day);
        }
    } catch (e) {
        console.error("Custom parsing failed for:", dateStr, e);
    }
    
    return new Date(); // Fallback to avoid breaking charts
}

// HELPER ROUTINE FOR GRAPH INTERVAL BUCKETS GROUPING
function getISOWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1));
    return Math.ceil((((d - yearStart) / 86400000) + 1)/7);
}

function generateTrendCharts() {
    const baseLogs = [...masterWorkoutLogs].reverse();
    const colorsList = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#0284c7', '#ef4444', '#ec4899', '#f97316'];
    const activeTheme = document.documentElement.getAttribute('data-theme');
    const gridLinesColor = activeTheme === 'dark' ? '#334155' : '#cbd5e1';
    const textTicksColor = activeTheme === 'dark' ? '#94a3b8' : '#475569';

    dynamicRegisteredExercises.forEach((ex, index) => {
        const filteredRawData = baseLogs.filter(log => log.exercise === ex.exercise_name);
        const activeInterval = exerciseChartTimeframes[ex.exercise_key] || 'day';
        
        let labels = [];
        let datasetValues = [];

        if (activeInterval === 'day') {
            labels = filteredRawData.map(log => log.timestamp.split(' ')[0]);
            datasetValues = filteredRawData.map(log => log.actualRepsTotal);
        } 
        else if (activeInterval === 'week') {
            let weeklyBuckets = {};
            filteredRawData.forEach(log => {
                const parsedDate = safelyParseTimestamp(log.timestamp);
                const year = parsedDate.getFullYear();
                const weekNum = getISOWeekNumber(parsedDate);
                const bucketKey = `${year}-W${String(weekNum).padStart(2, '0')}`;
                
                if (!weeklyBuckets[bucketKey]) weeklyBuckets[bucketKey] = 0;
                weeklyBuckets[bucketKey] += log.actualRepsTotal;
            });
            labels = Object.keys(weeklyBuckets);
            datasetValues = Object.values(weeklyBuckets);
        } 
        else if (activeInterval === 'month') {
            let monthlyBuckets = {};
            const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            filteredRawData.forEach(log => {
                const parsedDate = safelyParseTimestamp(log.timestamp);
                const bucketKey = `${shortMonths[parsedDate.getMonth()]} ${parsedDate.getFullYear()}`;
                
                if (!monthlyBuckets[bucketKey]) monthlyBuckets[bucketKey] = 0;
                monthlyBuckets[bucketKey] += log.actualRepsTotal;
            });
            labels = Object.keys(monthlyBuckets);
            datasetValues = Object.values(monthlyBuckets);
        }

        const color = colorsList[index % colorsList.length];
        const canvas = document.getElementById(`chart-${ex.exercise_key}`);
        if (!canvas) return;
        
        const canvasContext = canvas.getContext('2d');
        if (activeChartInstances[ex.exercise_key]) { activeChartInstances[ex.exercise_key].destroy(); }

        activeChartInstances[ex.exercise_key] = new Chart(canvasContext, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Structural Volume Completed',
                    data: datasetValues,
                    borderColor: color,
                    backgroundColor: color + '1A',
                    borderWidth: 2.5,
                    tension: 0.25,
                    fill: true,
                    pointBackgroundColor: color,
                    pointRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: false },
                    legend: { display: false }
                },
                scales: {
                    y: { beginAtZero: true, grid: { color: gridLinesColor }, ticks: { color: textTicksColor } },
                    x: { grid: { display: false }, ticks: { color: textTicksColor, maxRotation: 45, autoSkip: true, maxTicksLimit: 8 } }
                }
            }
        });
    });
}

function regenerateWorkoutRows(tileId) {
    const tile = document.getElementById(`tile-${tileId}`);
    if (!tile) return;
    const setsInput = tile.querySelector('.input-sets');
    const repsInput = tile.querySelector('.input-reps');
    
    let requestedSets = parseInt(setsInput.value);
    let requestedReps = parseInt(repsInput.value);

    if (isNaN(requestedSets) || requestedSets < 1) requestedSets = 1;
    if (isNaN(requestedReps) || requestedReps < 0) requestedReps = 0;

    document.getElementById(`tgt-${tileId}`).textContent = requestedSets * requestedReps;
    const container = document.getElementById(`container-${tileId}`);
    if (!container) return;
    
    let existingRows = container.querySelectorAll('.set-row');
    let currentCount = existingRows.length;

    if (currentCount < requestedSets) {
        for (let i = currentCount + 1; i <= requestedSets; i++) {
            const row = document.createElement('div');
            row.className = 'set-row';
            row.innerHTML = `
                <div style="font-weight:700; font-size:0.85rem; color:var(--text-secondary);">Set ${i}</div>
                <div class="status-buttons">
                    <button class="status-btn tick" onclick="toggleSetProgress(this, true, ${requestedReps}, '${tileId}')">✓</button>
                    <button class="status-btn cross" onclick="toggleSetProgress(this, false, ${requestedReps}, '${tileId}')">✗</button>
                </div>
                <div class="custom-input-wrap">
                    <input type="number" class="custom-input" min="0" value="${requestedReps}" oninput="sumUpTileActualReps('${tileId}')">
                </div>
            `;
            container.appendChild(row);
        }
    } else if (currentCount > requestedSets) {
        for (let i = currentCount; i > requestedSets; i--) {
            container.removeChild(existingRows[i - 1]);
        }
    } else {
        existingRows.forEach(row => {
            const tick = row.querySelector('.status-btn.tick');
            const cross = row.querySelector('.status-btn.cross');
            const inputField = row.querySelector('.custom-input');
            
            row.querySelector('.status-btn.tick').setAttribute('onclick', `toggleSetProgress(this, true, ${requestedReps}, '${tileId}')`);
            row.querySelector('.status-btn.cross').setAttribute('onclick', `toggleSetProgress(this, false, ${requestedReps}, '${tileId}')`);
            
            if (!tick.classList.contains('active') && !cross.classList.contains('active')) {
                inputField.value = requestedReps;
            }
        });
    }
    sumUpTileActualReps(tileId);
}

function toggleSetProgress(btnElement, isSuccessful, baseReps, tileId) {
    const mainRow = btnElement.closest('.set-row');
    const parentButtonGroup = btnElement.parentElement;
    const inputWrap = mainRow.querySelector('.custom-input-wrap');
    const inputField = mainRow.querySelector('.custom-input');

    if (btnElement.classList.contains('active')) {
        btnElement.classList.remove('active');
        mainRow.classList.remove('status-success', 'status-danger');
        inputWrap.classList.remove('visible');
        inputField.value = 0;
        sumUpTileActualReps(tileId);
        return;
    }

    parentButtonGroup.querySelectorAll('.status-btn').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');

    if (isSuccessful) {
        mainRow.classList.remove('status-danger');
        mainRow.classList.add('status-success');
        inputWrap.classList.remove('visible');
        inputField.value = baseReps; 
    } else {
        mainRow.classList.remove('status-success');
        mainRow.classList.add('status-danger');
        inputWrap.classList.add('visible');
        inputField.value = baseReps; 
        inputField.focus();
    }
    sumUpTileActualReps(tileId);
}

function sumUpTileActualReps(tileId) {
    const container = document.getElementById(`container-${tileId}`);
    if (!container) return;
    const rows = container.querySelectorAll('.set-row');
    let combinedTotal = 0;
    rows.forEach(row => {
        const tick = row.querySelector('.status-btn.tick');
        const cross = row.querySelector('.status-btn.cross');
        const inputField = row.querySelector('.custom-input');
        if (tick.classList.contains('active') || cross.classList.contains('active')) {
            combinedTotal += (parseInt(inputField.value) || 0);
        }
    });
    document.getElementById(`act-${tileId}`).textContent = combinedTotal;
}

function executeLogCalculation(tileId) {
    const tile = document.getElementById(`tile-${tileId}`);
    const cleanExerciseName = tile.querySelector('.tile-title').getAttribute('data-name');
    const targetSets = tile.querySelector('.input-sets').value;
    const targetReps = tile.querySelector('.input-reps').value;
    const actualTotal = parseInt(document.getElementById(`act-${tileId}`).textContent) || 0;

    const now = new Date();
    const uniqueId = 'log_' + now.getTime() + '_' + Math.random().toString(36).substr(2, 5);
    const formattedTimestamp = `${now.toLocaleDateString()} ${now.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
    const setsContainer = document.getElementById(`container-${tileId}`);
    const singleSetRows = setsContainer.querySelectorAll('.set-row');
    const detailedSnapshotBreakdown = [];

    singleSetRows.forEach((row, idx) => {
        const inputField = row.querySelector('.custom-input');
        const tickBtn = row.querySelector('.status-btn.tick');
        const crossBtn = row.querySelector('.status-btn.cross');
        let loggedActualVal = 0;
        if (tickBtn.classList.contains('active') || crossBtn.classList.contains('active')) {
            loggedActualVal = parseInt(inputField.value) || 0;
        }
        detailedSnapshotBreakdown.push({ setNum: idx + 1, targetReps: parseInt(targetReps) || 0, actualReps: loggedActualVal });
    });

    return {
        id: uniqueId, timestamp: formattedTimestamp, exercise: cleanExerciseName,
        splitSignature: `${targetSets}x${targetReps}`, expectedRepsTotal: targetSets * targetReps,
        actualRepsTotal: actualTotal, setBreakdown: detailedSnapshotBreakdown
    };
}

async function commitRowToDatabase(tileId) {
    const newLogEntryRow = executeLogCalculation(tileId);
    const res = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLogEntryRow)
    });
    if (res.ok) { syncLogsFromServer(); clearTileSelections(tileId); }
}

async function commitAllColumnsToDatabase() {
    if (dynamicRegisteredExercises.length === 0) {
        alert("There are no active tracking blocks configuration profiles loaded to save.");
        return;
    }

    if (confirm("Log all current tracking blocks parameters into database?")) {
        for (const ex of dynamicRegisteredExercises) {
            const logData = executeLogCalculation(ex.exercise_key);
            await fetch('/api/logs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(logData)
            });
            clearTileSelections(ex.exercise_key);
        }
        syncLogsFromServer();
    }
}

async function deleteCurrentRow(logId) {
    if(confirm("Expunge logged training block record line?")) {
        const res = await fetch(`/api/logs/${logId}`, { method: 'DELETE' });
        if (res.ok) syncLogsFromServer();
    }
}

function showSavedRowDetails(logId) {
    const entry = masterWorkoutLogs.find(item => item.id === logId);
    if (!entry) return;

    document.getElementById('modalExerciseTitle').textContent = `${entry.exercise} Load Distribution`;
    document.getElementById('modalTimestampLabel').textContent = `Recorded: ${entry.timestamp} | Matrix Config: ${entry.splitSignature}`;

    const container = document.getElementById('modalDetailedRowsContainer');
    if (!container) return;
    container.innerHTML = '';

    entry.setBreakdown.forEach(set => {
        const row = document.createElement('div');
        row.className = 'modal-list-item';
        const statusColor = set.actualReps === 0 ? 'var(--danger-color)' : (set.actualReps >= set.targetReps ? '#10b981' : '#f59e0b');
        row.innerHTML = `<div style="font-weight:600;">Set ${set.setNum}</div><div>Target: <strong>${set.targetReps}</strong> | Completed: <span style="font-weight:bold; color:${statusColor};">${set.actualReps}</span></div>`;
        container.appendChild(row);
    });
    document.getElementById('detailsModalOverlay').classList.add('active');
}

function closeModalWindow() { document.getElementById('detailsModalOverlay').classList.remove('active'); }

function formatSetBreakdownList(setBreakdown) {
    if (!setBreakdown || setBreakdown.length === 0) return "0";
    return setBreakdown.map(s => s.actualReps ?? 0).join(',');
}

function clearTileSelections(tileId) {
    const container = document.getElementById(`container-${tileId}`);
    if (!container) return;
    container.querySelectorAll('.set-row').forEach(row => row.classList.remove('status-success', 'status-danger'));
    container.querySelectorAll('.status-btn').forEach(btn => btn.classList.remove('active'));
    container.querySelectorAll('.custom-input-wrap').forEach(w => w.classList.remove('visible'));
    document.getElementById(`act-${tileId}`).textContent = 0;
}

function renderGlobalDatabaseTable() {
    const currentFilterSetting = document.getElementById('dbFilter').value;
    const targetTbody = document.getElementById('databaseTableBody');
    if (!targetTbody) return;
    targetTbody.innerHTML = '';

    const filteredRowsList = masterWorkoutLogs.filter(log => currentFilterSetting === 'All' || log.exercise === currentFilterSetting);

    if(filteredRowsList.length === 0) {
        targetTbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--text-secondary); padding:20px;">No prescriptive entries recorded in block ledger.</td></tr>`;
        return;
    }

    filteredRowsList.forEach(log => {
        const tableRow = document.createElement('tr');
        tableRow.innerHTML = `
            <td>${log.timestamp}</td><td><strong>${log.exercise}</strong></td><td>${log.splitSignature}</td><td>${log.expectedRepsTotal}</td>
            <td style="font-weight:700; color:#10b981;">${log.actualRepsTotal}</td>
            <td>
                <div class="action-cell">
                    <button class="view-row-btn" onclick="showSavedRowDetails('${log.id}')">👁️</button>
                    <button class="delete-row-btn" onclick="deleteCurrentRow('${log.id}')">🗑️</button>
                </div>
            </td>`;
        targetTbody.appendChild(tableRow);
    });
}

async function wipeLocalLogs() {
    if(confirm("Completely flush workout data tables? This can't be undone.")) {
        const res = await fetch('/api/logs', { method: 'DELETE' });
        if (res.ok) syncLogsFromServer();
    }
}

async function handleApplicationLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
}

function promptExportChoice() {
    if(masterWorkoutLogs.length === 0) { alert("Dataset empty."); return; }
    generateAndDownloadCSV(masterWorkoutLogs, "AthletePerformanceExport");
}

function generateAndDownloadCSV(dataRowsArray, fileLabel) {
    let csvString = "data:text/csv;charset=utf-8,Timestamp,Exercise Title,Target Configuration,Expected Reps,Actual Reps,Reps Per Set\n";
    dataRowsArray.forEach(item => {
        const repsList = formatSetBreakdownList(item.setBreakdown);
        csvString += `"${item.timestamp}","${item.exercise}","${item.splitSignature}",${item.expectedRepsTotal},${item.actualRepsTotal},"${repsList}"\n`;
    });
    const encodedDataUri = encodeURI(csvString);
    const physicalAnchorNode = document.createElement("a");
    physicalAnchorNode.setAttribute("href", encodedDataUri);
    physicalAnchorNode.setAttribute("download", `${fileLabel}.csv`);
    document.body.appendChild(physicalAnchorNode);
    physicalAnchorNode.click();
    document.body.removeChild(physicalAnchorNode);
}