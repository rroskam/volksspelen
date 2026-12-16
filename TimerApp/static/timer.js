        const SPEED_OPTIONS = [1, 2, 5, 10, 20];
        const DEFAULTS = {
            mode: 'test',
            startTime: '10:30',
            gameDuration: 3,
            numberOfGames: 12,
            teamsPerGame: 2,
            numberOfGroups: 4,
            roundsPerCycle: 4,
            cyclesPerGroup: 3,
            smallPause: 2,
            bigPause: 4,
            alertBefore: 60,
            volume: 70,
            speedMultiplier: 1
        };
        let schedule = [];
        let currentIndex = -1;
        let isRunning = false;
        let isFinished = false;
        let hasAlerted = {};
        let tournamentStartOffset = null;
        let tournamentBaseMidnightTimestamp = null;
        let simulationBaseRealTime = null;
        let speedMultiplier = DEFAULTS.speedMultiplier;
        let currentStage = null; // 'game' or 'pause'
        let stageStartTime = null;
        let pausedElapsedSeconds = 0;
        let lastCountdownSecond = -1;
        let startCountdownLastSecond = -1;
        let restartCountdownLastSecond = -1;
        let storedRuntimeState = null;
        let mode = DEFAULTS.mode;
        let realtimeStartTimestamp = null;
        let waitingForRealtimeStart = false;
        let resumeOnNextMinute = false;
        let scheduledResumeTimestamp = null;
        let scheduledRestartTimestamp = null;
        let scheduledRestartRoundIndex = null;
        let scheduleShiftStartIndex = null;
        let scheduleShiftTargetTimestamp = null;
        let statusMessageTimeout = null;
        let currentStatusMessage = '';
        let previousStatusMessage = '';
        let lastRuntimeSaveTime = 0;
        let lastRealtimeOptionRefreshSecond = -1;
        let sharedAudioContext = null;
        let pendingSoundType = null;
        let startFlashAlerted = false;
        let resumeFlashAlerted = false;
        let restartFlashAlerted = false;
        let screenWakeLock = null;
        let screenWakeLockRequestPending = false;

        async function syncScreenWakeLock() {
            if (!('wakeLock' in navigator)) return;

            if (!isRunning || document.hidden) {
                const lock = screenWakeLock;
                screenWakeLock = null;
                if (lock && !lock.released) {
                    await lock.release().catch(() => {});
                }
                return;
            }

            if (screenWakeLock && !screenWakeLock.released) return;
            if (screenWakeLockRequestPending) return;

            screenWakeLockRequestPending = true;
            try {
                const lock = await navigator.wakeLock.request('screen');
                if (!isRunning || document.hidden) {
                    await lock.release();
                    return;
                }

                screenWakeLock = lock;
                lock.addEventListener('release', () => {
                    if (screenWakeLock === lock) screenWakeLock = null;
                    if (isRunning && !document.hidden) syncScreenWakeLock();
                }, { once: true });
            } catch (error) {
                screenWakeLock = null;
            } finally {
                screenWakeLockRequestPending = false;
            }
        }

        function normalizeTimeInput(rawValue) {
            const value = String(rawValue || '').trim();
            const digits = value.replace(/\D/g, '');
            let hours = '';
            let minutes = '';

            if (digits.length <= 2) {
                hours = digits;
                minutes = '00';
            } else if (digits.length <= 4) {
                hours = digits.slice(0, -2);
                minutes = digits.slice(-2);
            } else {
                hours = digits.slice(0, 2);
                minutes = digits.slice(2, 4);
            }

            const hourNumber = Math.max(0, Math.min(23, parseInt(hours || '0', 10) || 0));
            const minuteNumber = Math.max(0, Math.min(59, parseInt(minutes || '0', 10) || 0));
            return `${String(hourNumber).padStart(2, '0')}:${String(minuteNumber).padStart(2, '0')}`;
        }

        function parseTimeInputValue(rawValue) {
            const normalized = normalizeTimeInput(rawValue);
            const [hours, minutes] = normalized.split(':').map(Number);
            return { hours, minutes };
        }

        function formatClockTime(dateOrTs) {
            const value = dateOrTs instanceof Date ? dateOrTs : new Date(dateOrTs);
            return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
        }

        function getNextRealtimeResumeTimestamp() {
            const now = new Date();
            const candidate = new Date(now.getTime());
            candidate.setSeconds(0, 0);
            candidate.setMinutes(candidate.getMinutes() + 1);

            // Keep the resume at least 60 seconds ahead.
            if ((candidate.getTime() - now.getTime()) < 60000) {
                candidate.setMinutes(candidate.getMinutes() + 1);
            }

            return candidate.getTime();
        }

        function getRealtimeResumeCandidates() {
            const option1 = getNextRealtimeResumeTimestamp();

            const option2Date = new Date(option1);
            option2Date.setSeconds(0, 0);
            do {
                option2Date.setMinutes(option2Date.getMinutes() + 1);
            } while (option2Date.getMinutes() % 5 !== 0);
            const option2 = option2Date.getTime();

            const option3Date = new Date(option2);
            option3Date.setMinutes(option3Date.getMinutes() + 10);
            const option3 = option3Date.getTime();

            return [option1, option2, option3];
        }

        function scheduleRealtimeResumeAt(targetTs) {
            if (mode !== 'realtime' || isRunning || currentIndex < 0 || isFinished) return;

            const resumeIndex = getResumeTargetRoundIndex();
            const resumeItem = schedule[resumeIndex];
            if (!resumeItem || resumeItem.isPause) return;

            scheduleShiftStartIndex = resumeIndex;
            scheduleShiftTargetTimestamp = targetTs;
            shiftScheduleFromIndex(resumeIndex, targetTs);

            scheduledResumeTimestamp = targetTs;
            restartCountdownLastSecond = -1;
            resumeOnNextMinute = false;
            updateStatus(t('status.resumeScheduled', { time: formatClockTime(targetTs) }), false);
            setToggleButtonLabel();
            setControlsForMode();
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            saveState();
        }

        function scheduleRealtimeResumeOption(index) {
            const candidates = getRealtimeResumeCandidates();
            const target = candidates[index];
            if (!target) return;
            scheduleRealtimeResumeAt(target);
        }

        function scheduleRealtimeResumeOriginal() {
            const resumeIndex = getResumeTargetRoundIndex();
            const targetRound = schedule[resumeIndex];
            if (!targetRound || targetRound.isPause) {
                updateStatus(t('status.noPlayableRound'), true);
                return;
            }

            const targetTs = getTodayTimestampForScheduleMinutes(targetRound.startMinutes);
            if (targetTs <= Date.now()) {
                updateStatus(t('status.resumeOriginalPassed'), true);
                updateRealtimeResumeOptions();
                return;
            }
            scheduleRealtimeResumeAt(targetTs);
        }

        function getRestartSelectedRoundIndex() {
            const select = document.getElementById('restartRoundSelect');
            if (!select) return Math.max(0, currentIndex >= 0 ? currentIndex : 0);

            const parsedIndex = parseInt(select.value, 10);
            if (Number.isNaN(parsedIndex)) {
                return Math.max(0, currentIndex >= 0 ? currentIndex : 0);
            }
            return Math.max(0, Math.min(schedule.length - 1, parsedIndex));
        }

        function getFirstPlayableRoundIndex() {
            const firstPlayable = schedule.findIndex(item => !item.isPause);
            return firstPlayable >= 0 ? firstPlayable : 0;
        }

        function getResumeTargetRoundIndex() {
            if (currentIndex < 0 || currentIndex >= schedule.length) {
                return getFirstPlayableRoundIndex();
            }

            const currentItem = schedule[currentIndex];
            if (currentItem && !currentItem.isPause) {
                return currentIndex;
            }

            for (let i = currentIndex + 1; i < schedule.length; i++) {
                if (!schedule[i].isPause) {
                    return i;
                }
            }

            return currentIndex;
        }

        function getNextTimestampForScheduleMinutes(totalMinutes) {
            const minutesInDay = ((totalMinutes % 1440) + 1440) % 1440;
            const hours = Math.floor(minutesInDay / 60);
            const minutes = minutesInDay % 60;

            const now = new Date();
            const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
            if (candidate.getTime() <= now.getTime()) {
                candidate.setDate(candidate.getDate() + 1);
            }
            return candidate.getTime();
        }

        function getTodayTimestampForScheduleMinutes(totalMinutes) {
            const minutesInDay = ((totalMinutes % 1440) + 1440) % 1440;
            const hours = Math.floor(minutesInDay / 60);
            const minutes = minutesInDay % 60;
            const now = new Date();
            return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0).getTime();
        }

        function setMinutePickerDisplayValue(minuteSelect, minutes) {
            if (!minuteSelect) return;

            const minuteValue = String(minutes);
            Array.from(minuteSelect.querySelectorAll('option[data-custom-minute="true"]')).forEach(option => option.remove());

            const hasBoundaryOption = Array.from(minuteSelect.options).some(option => option.value === minuteValue);
            if (!hasBoundaryOption) {
                const customOption = document.createElement('option');
                customOption.value = minuteValue;
                customOption.textContent = String(minutes).padStart(2, '0');
                customOption.hidden = true;
                customOption.setAttribute('data-custom-minute', 'true');
                minuteSelect.appendChild(customOption);
            }

            minuteSelect.value = minuteValue;
        }

        function syncStartInputsFromRound(roundItem) {
            if (!roundItem) return;

            const hidden = document.getElementById('tournamentStartTime');
            const startHourSelect = document.getElementById('startHour');
            const startMinuteSelect = document.getElementById('startMinute');
            const [hours, minutes] = String(roundItem.time).split(':').map(Number);

            if (hidden) hidden.value = roundItem.time;
            if (startHourSelect) startHourSelect.value = String(hours);
            if (startMinuteSelect) {
                setMinutePickerDisplayValue(startMinuteSelect, minutes);
            }
        }

        function syncRestartRoundSelect() {
            const select = document.getElementById('restartRoundSelect');
            if (!select || schedule.length === 0) return;

            const restartableItems = schedule
                .map((item, index) => ({ item, index }))
                .filter(entry => !entry.item.isPause);

            if (select.options.length !== restartableItems.length) {
                select.innerHTML = restartableItems.map(entry => {
                    const { item, index } = entry;
                    const label = `${item.round} - ${item.time} (${item.teams})`;
                    return `<option value="${index}" data-label="${label}">${label}</option>`;
                }).join('');
            }

            const fallbackIndex = getResumeTargetRoundIndex();
            const targetIndex = scheduledRestartRoundIndex !== null
                ? scheduledRestartRoundIndex
                : fallbackIndex;

            restartableItems.forEach(({ item, index }, optionIndex) => {
                const option = select.options[optionIndex];
                const label = `${item.round} - ${item.time} (${item.teams})`;
                option.dataset.label = label;
                option.textContent = label;
                option.value = String(index);
            });

            const targetOptionExists = Array.from(select.options).some(option => option.value === String(targetIndex));
            if (targetOptionExists) {
                select.value = String(targetIndex);
            } else if (restartableItems.length > 0) {
                select.value = String(restartableItems[0].index);
            }

            if (mode === 'realtime' && !isRunning && currentIndex >= 0) {
                const firstPlayableIndex = getFirstPlayableRoundIndex();
                const hasRestartSelection = scheduledRestartRoundIndex !== null && scheduledRestartRoundIndex !== firstPlayableIndex;
                const hasScheduledRestart = scheduledRestartTimestamp !== null;
                if (hasRestartSelection || hasScheduledRestart) {
                    return;
                }

                const selectedIndex = parseInt(select.value, 10);
                if (!Number.isNaN(selectedIndex)) {
                    syncStartInputsFromRound(schedule[selectedIndex]);
                }
            }
        }

        function handleRestartRoundSelectionChange() {
            const select = document.getElementById('restartRoundSelect');
            if (!select) return;

            const selectedIndex = getRestartSelectedRoundIndex();
            const selectedRound = schedule[selectedIndex];
            if (!selectedRound) return;

            const firstPlayableIndex = getFirstPlayableRoundIndex();
            scheduledRestartRoundIndex = selectedIndex;
            scheduledRestartTimestamp = null;

            if (mode === 'realtime' && !isRunning) {
                if (selectedIndex !== firstPlayableIndex) {
                    waitingForRealtimeStart = false;
                    realtimeStartTimestamp = null;
                    currentIndex = selectedIndex;
                    updateStatus(t('status.restartModeChoose', { round: selectedRound.round }), false);
                } else {
                    scheduleShiftStartIndex = null;
                    scheduleShiftTargetTimestamp = null;
                    waitingForRealtimeStart = true;
                    realtimeStartTimestamp = getConfiguredStartTimestamp();
                    currentIndex = -1;
                    updateStatus(t('status.waitingFor', { time: document.getElementById('tournamentStartTime').value }), false);
                }
            }

            syncRestartRoundSelect();
            if (selectedIndex === firstPlayableIndex) {
                syncStartInputsFromRound(selectedRound);
            }

            if (!isRunning) {
                updateStatus(t('status.restartRoundSet', { round: selectedRound.round, time: selectedRound.time }), true);
            }

            renderSchedule();
            updateCurrentRound();
            updateTimer();
            setToggleButtonLabel();
            setControlsForMode();
            updateRealtimeRestartOptions();
            saveState();
        }

        function updateRealtimeRestartOptions() {
            const row = document.getElementById('realtimeRestartOptions');
            const optionButtons = [
                document.getElementById('restartOption1'),
                document.getElementById('restartOption2'),
                document.getElementById('restartOption3')
            ];
            const originalButton = document.getElementById('restartOptionOriginal');

            if (!row || optionButtons.some(btn => !btn) || !originalButton) return;

            const firstPlayableIndex = getFirstPlayableRoundIndex();
            const selectedIndex = getRestartSelectedRoundIndex();
            const hasRestartSelection = selectedIndex !== firstPlayableIndex;
            const hasScheduledRestart = scheduledRestartTimestamp !== null;
            const shouldShow = mode === 'realtime' && !isRunning && !isFinished && (hasRestartSelection || hasScheduledRestart);
            row.style.display = shouldShow ? 'flex' : 'none';

            if (!shouldShow) return;

            const labels = [t('restartOption.label'), t('restartOption.label5m'), t('restartOption.label10m')];
            const candidates = getRealtimeResumeCandidates();

            optionButtons.forEach((button, idx) => {
                const ts = candidates[idx];
                button.textContent = `${labels[idx]} ${formatClockTime(ts)}`;
                button.disabled = false;
                button.style.opacity = '1';
            });

            syncRestartRoundSelect();

            const selectedRound = schedule[selectedIndex];
            if (selectedRound) {
                const originalTs = getTodayTimestampForScheduleMinutes(selectedRound.startMinutes);
                const isPassed = originalTs <= Date.now();
                originalButton.textContent = isPassed
                    ? t('restartOption.originalPassed', { time: formatClockTime(originalTs) })
                    : t('restartOption.original', { time: formatClockTime(originalTs) });
                originalButton.disabled = isPassed;
                originalButton.style.opacity = isPassed ? '0.5' : '1';
            }
        }

        function scheduleRealtimeRestartOriginal() {
            const roundIndex = getRestartSelectedRoundIndex();
            const selectedRound = schedule[roundIndex];
            if (!selectedRound) return;
            const targetTs = getTodayTimestampForScheduleMinutes(selectedRound.startMinutes);
            if (targetTs <= Date.now()) {
                updateStatus(t('status.restartOriginalPassed'), true);
                updateRealtimeRestartOptions();
                return;
            }
            scheduleRealtimeRestartAt(roundIndex, targetTs);
        }

        function scheduleRealtimeRestartAt(roundIndex, targetTs) {
            if (mode !== 'realtime' || isFinished || schedule.length === 0) return;

            const safeIndex = Math.max(0, Math.min(schedule.length - 1, roundIndex));
            scheduleShiftStartIndex = safeIndex;
            scheduleShiftTargetTimestamp = targetTs;
            shiftScheduleFromIndex(safeIndex, targetTs);
            scheduledRestartRoundIndex = safeIndex;
            scheduledRestartTimestamp = targetTs;
            scheduledResumeTimestamp = null;
            resumeOnNextMinute = false;
            waitingForRealtimeStart = false;
            isRunning = false;
            currentIndex = safeIndex;
            currentStage = 'game';
            pausedElapsedSeconds = 0;
            hasAlerted = {};
            lastCountdownSecond = -1;
            startCountdownLastSecond = -1;
            restartCountdownLastSecond = -1;
            const selectedRound = schedule[safeIndex];
            updateStatus(t('status.restartScheduled', { round: selectedRound.round, time: formatClockTime(targetTs) }), false);
            setToggleButtonLabel();
            setControlsForMode();
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            saveState();
        }

        function scheduleRealtimeRestartOption(index) {
            const candidates = getRealtimeResumeCandidates();
            const target = candidates[index];
            if (!target) return;
            const roundIndex = getRestartSelectedRoundIndex();
            scheduleRealtimeRestartAt(roundIndex, target);
        }

        function shiftScheduleFromIndex(roundIndex, targetTs) {
            const selectedRound = schedule[roundIndex];
            if (!selectedRound) return;

            const targetDate = new Date(targetTs);
            const targetStartMinutes = targetDate.getHours() * 60 + targetDate.getMinutes();
            const deltaMinutes = targetStartMinutes - selectedRound.startMinutes;
            if (deltaMinutes === 0) return;

            for (let i = roundIndex; i < schedule.length; i++) {
                schedule[i].startMinutes += deltaMinutes;
                schedule[i].time = minutesToTime(schedule[i].startMinutes);
            }
        }

        function startScheduledRealtimeRestart() {
            if (scheduledRestartTimestamp === null || scheduledRestartRoundIndex === null) return;

            const targetTs = scheduledRestartTimestamp;
            const roundIndex = scheduledRestartRoundIndex;
            const selectedRound = schedule[roundIndex];
            if (!selectedRound) return;

            if (scheduleShiftStartIndex === null || scheduleShiftTargetTimestamp === null) {
                scheduleShiftStartIndex = roundIndex;
                scheduleShiftTargetTimestamp = targetTs;
            }

            const midnight = new Date(targetTs);
            midnight.setHours(0, 0, 0, 0);
            tournamentBaseMidnightTimestamp = midnight.getTime();
            tournamentStartOffset = midnight.getTime() + selectedRound.startMinutes * 60 * 1000 - targetTs;
            simulationBaseRealTime = Date.now();
            isRunning = true;
            isFinished = false;
            currentIndex = roundIndex;
            currentStage = 'game';
            hasAlerted = {};
            stageStartTime = Date.now();
            lastCountdownSecond = -1;
            startCountdownLastSecond = -1;
            restartCountdownLastSecond = -1;
            pausedElapsedSeconds = 0;
            resumeOnNextMinute = false;
            scheduledRestartTimestamp = null;
            scheduledRestartRoundIndex = null;
            playSound('gong');
            updateStatus(t('status.restarting', { round: selectedRound.round }), true);
            setToggleButtonLabel();
            setSettingsVisible(false);
            setControlsForMode();
            renderSchedule();
            saveState();
        }

        function refreshStartTimeDependentState() {
            if (mode !== 'realtime') return;

            if (!isRunning && currentIndex < 0 && !isFinished) {
                realtimeStartTimestamp = getConfiguredStartTimestamp();
                waitingForRealtimeStart = true;
                updateStatus(t('status.waitingFor', { time: document.getElementById('tournamentStartTime').value }), false);
            } else if (!isRunning && currentIndex >= 0 && !isFinished) {
                waitingForRealtimeStart = false;
                if (scheduledRestartTimestamp !== null && scheduledRestartRoundIndex !== null) {
                    const selectedRound = schedule[scheduledRestartRoundIndex];
                    const roundLabel = selectedRound ? selectedRound.round : 'selected';
                    updateStatus(t('status.restartScheduled', { round: roundLabel, time: formatClockTime(scheduledRestartTimestamp) }), false);
                } else if (scheduledResumeTimestamp !== null) {
                    updateStatus(t('status.resumeScheduled', { time: formatClockTime(scheduledResumeTimestamp) }), false);
                } else {
                    updateStatus(t('status.paused'), false);
                }
            }
        }

        function updateRealtimeResumeOptions() {
            const row = document.getElementById('realtimeResumeOptions');
            const optionButtons = [
                document.getElementById('resumeOption1'),
                document.getElementById('resumeOption2'),
                document.getElementById('resumeOption3')
            ];
            const originalButton = document.getElementById('resumeOptionOriginal');

            if (!row || optionButtons.some(btn => !btn) || !originalButton) return;

            const firstPlayableIndex = getFirstPlayableRoundIndex();
            const hasRestartSelection = scheduledRestartRoundIndex !== null && scheduledRestartRoundIndex !== firstPlayableIndex;
            const hasScheduledRestart = scheduledRestartTimestamp !== null;
            const shouldShow = mode === 'realtime'
                && !isRunning
                && currentIndex >= 0
                && !isFinished
                && !waitingForRealtimeStart
                && !hasRestartSelection
                && !hasScheduledRestart;
            row.style.display = shouldShow ? 'flex' : 'none';

            if (!shouldShow) return;

            const labels = [t('resumeOption.label'), t('resumeOption.label5m'), t('resumeOption.label10m')];
            const candidates = getRealtimeResumeCandidates();

            optionButtons.forEach((button, idx) => {
                const ts = candidates[idx];
                button.textContent = `${labels[idx]} ${formatClockTime(ts)}`;
                button.disabled = false;
                button.style.opacity = '1';
            });

            if (currentIndex >= 0 && currentIndex < schedule.length) {
                const resumeIndex = getResumeTargetRoundIndex();
                const targetRound = schedule[resumeIndex];
                if (!targetRound || targetRound.isPause) {
                    originalButton.textContent = t('resumeOption.originalNone');
                    originalButton.disabled = true;
                    originalButton.style.opacity = '0.5';
                    return;
                }

                const originalTs = getTodayTimestampForScheduleMinutes(targetRound.startMinutes);
                const isPassed = originalTs <= Date.now();
                originalButton.textContent = isPassed
                    ? t('resumeOption.originalPassed', { time: formatClockTime(originalTs), round: targetRound.round })
                    : t('resumeOption.original', { time: formatClockTime(originalTs), round: targetRound.round });
                originalButton.disabled = isPassed;
                originalButton.style.opacity = isPassed ? '0.5' : '1';
            }
        }

        function syncTimePickerFromHiddenInput() {
            const hidden = document.getElementById('tournamentStartTime');
            const hourSelect = document.getElementById('startHour');
            const minuteSelect = document.getElementById('startMinute');
            if (!hidden || !hourSelect || !minuteSelect) return;

            const value = normalizeTimeInput(hidden.value || DEFAULTS.startTime);
            const [hours, minutes] = value.split(':').map(Number);
            hidden.value = value;
            hourSelect.value = String(hours);
            setMinutePickerDisplayValue(minuteSelect, minutes);
        }

        function syncHiddenInputFromTimePicker() {
            const hidden = document.getElementById('tournamentStartTime');
            const hourSelect = document.getElementById('startHour');
            const minuteSelect = document.getElementById('startMinute');
            if (!hidden || !hourSelect || !minuteSelect) return;

            const value = `${String(hourSelect.value).padStart(2, '0')}:${String(minuteSelect.value).padStart(2, '0')}`;
            hidden.value = value;
            if (!isRunning) {
                const shouldRestoreRuntime = !!storedRuntimeState && mode !== 'realtime';
                regenerateSchedule(shouldRestoreRuntime);
                refreshStartTimeDependentState();
                updateCurrentRound();
                updateTimer();
            }
            saveState();
        }

        function applyDefaultSettingsToForm() {
            document.getElementById('tournamentStartTime').value = DEFAULTS.startTime;
            document.getElementById('gameDuration').value = DEFAULTS.gameDuration;
            document.getElementById('numberOfGames').value = DEFAULTS.numberOfGames;
            document.getElementById('teamsPerGame').value = DEFAULTS.teamsPerGame;
            document.getElementById('numberOfGroups').value = DEFAULTS.numberOfGroups;
            document.getElementById('roundsPerCycle').value = DEFAULTS.roundsPerCycle;
            document.getElementById('cyclesPerGroup').value = DEFAULTS.cyclesPerGroup;
            document.getElementById('smallPause').value = DEFAULTS.smallPause;
            document.getElementById('bigPause').value = DEFAULTS.bigPause;
            document.getElementById('alertBefore').value = DEFAULTS.alertBefore;
            document.getElementById('volumeControl').value = DEFAULTS.volume;
            document.getElementById('volumeLabel').textContent = `${DEFAULTS.volume}%`;
            syncTimePickerFromHiddenInput();
        }

        function ensureFutureStartTimeOnReset() {
            const hidden = document.getElementById('tournamentStartTime');
            if (!hidden) return false;

            const { hours, minutes } = parseTimeInputValue(hidden.value || DEFAULTS.startTime);
            const now = Date.now();
            const todayStart = new Date();
            todayStart.setHours(hours, minutes, 0, 0);

            if (todayStart.getTime() > now) {
                syncTimePickerFromHiddenInput();
                return false;
            }

            const oneMinuteAheadTs = now + 60 * 1000;
            const nextFiveMinuteTs = Math.ceil(oneMinuteAheadTs / (5 * 60 * 1000)) * (5 * 60 * 1000);
            const shifted = new Date(nextFiveMinuteTs);
            hidden.value = `${String(shifted.getHours()).padStart(2, '0')}:${String(shifted.getMinutes()).padStart(2, '0')}`;
            syncTimePickerFromHiddenInput();
            return true;
        }

        function getOrCreateAudioContext() {
            if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
                return sharedAudioContext;
            }

            const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextCtor) {
                return null;
            }

            sharedAudioContext = new AudioContextCtor();
            return sharedAudioContext;
        }

        function unlockAudioIfNeeded() {
            const context = getOrCreateAudioContext();
            if (!context) return;

            if (context.state === 'running') {
                if (pendingSoundType) {
                    const soundToReplay = pendingSoundType;
                    pendingSoundType = null;
                    playSound(soundToReplay);
                }
                updateAudioLockBanner();
                return;
            }

            if (context.state === 'suspended' || context.state === 'interrupted') {
                context.resume()
                    .then(() => {
                        if (pendingSoundType && context.state === 'running') {
                            const soundToReplay = pendingSoundType;
                            pendingSoundType = null;
                            playSound(soundToReplay);
                        }
                        updateAudioLockBanner();
                    })
                    .catch(() => {});
            }
        }

        function updateAudioLockBanner() {
            const banner = document.getElementById('audioLockBanner');
            if (!banner) return;
            const context = getOrCreateAudioContext();
            const isLocked = !!context && context.state !== 'running';
            banner.style.display = isLocked ? 'block' : 'none';
        }

        // Initialize
        function init() {
            const enBtn = document.getElementById('langEnBtn');
            const nlBtn = document.getElementById('langNlBtn');
            if (enBtn) enBtn.classList.toggle('active', currentLanguage === 'en');
            if (nlBtn) nlBtn.classList.toggle('active', currentLanguage === 'nl');
            applyStaticTranslations();
            loadState();
            regenerateSchedule(true);
            setInterval(updateDisplay, 50); // More frequent updates for smooth countdown

            // Browser autoplay policies can suspend audio after refresh until a user gesture occurs.
            const unlockHandler = () => unlockAudioIfNeeded();
            document.addEventListener('pointerdown', unlockHandler);
            document.addEventListener('click', unlockHandler);
            document.addEventListener('touchstart', unlockHandler, { passive: true });
            document.addEventListener('keydown', unlockHandler);
            const resumePageHandlers = () => {
                unlockHandler();
                syncScreenWakeLock();
            };
            window.addEventListener('focus', resumePageHandlers);
            window.addEventListener('pageshow', resumePageHandlers);
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden) unlockHandler();
                syncScreenWakeLock();
            });
            unlockAudioIfNeeded();
            updateAudioLockBanner();

            document.getElementById('volumeControl').addEventListener('input', (e) => {
                document.getElementById('volumeLabel').textContent = e.target.value + '%';
                saveState();
            });

            const tournamentStartInput = document.getElementById('tournamentStartTime');
            const startHourSelect = document.getElementById('startHour');
            const startMinuteSelect = document.getElementById('startMinute');
            if (tournamentStartInput) {
                tournamentStartInput.addEventListener('change', () => {
                    syncTimePickerFromHiddenInput();
                    if (!isRunning) {
                        regenerateSchedule(true);
                        refreshStartTimeDependentState();
                    }
                });
            }
            if (startHourSelect) {
                startHourSelect.addEventListener('change', syncHiddenInputFromTimePicker);
            }
            if (startMinuteSelect) {
                startMinuteSelect.addEventListener('change', syncHiddenInputFromTimePicker);
            }

            // Auto-regenerate schedule when inputs change
            const scheduleInputs = ['gameDuration', 'numberOfGames', 'teamsPerGame', 'numberOfGroups', 'roundsPerCycle', 'cyclesPerGroup', 'smallPause', 'bigPause'];
            scheduleInputs.forEach(id => {
                const element = document.getElementById(id);
                if (element) {
                    element.addEventListener('change', () => {
                        if (!isRunning) {
                            if (id === 'tournamentStartTime') {
                                element.value = normalizeTimeInput(element.value);
                            }
                            regenerateSchedule(true);
                            refreshStartTimeDependentState();
                        }
                    });
                }
            });

            syncTimePickerFromHiddenInput();
            setToggleButtonLabel();
            setSpeedButtonLabel();
            setSettingsVisible(false);
            setMode(mode, true);
            updateSettingsToggle();
            syncScreenWakeLock();
        }

        function translateScheduleLabels() {
            schedule.forEach(item => {
                if (item.isFinish) {
                    item.round = t('pause.finish.round');
                    item.teams = '';
                } else if (item.isPause) {
                    const pauseKindKey = item.pauseKind === 'group-switch'
                        ? 'groupSwitch'
                        : (item.pauseKind === 'cycle-break' ? 'cycleBreak' : 'transition');
                    item.round = t(`pause.${pauseKindKey}.round`);
                    item.teams = t(`pause.${pauseKindKey}.label`);
                }
            });
        }

        function regenerateSchedule(preserveState = false) {
            schedule = [];
            const gameDuration = parseInt(document.getElementById('gameDuration').value);
            const numberOfGames = parseInt(document.getElementById('numberOfGames').value);
            const teamsPerGame = parseInt(document.getElementById('teamsPerGame').value);
            const numberOfGroups = Math.max(1, Math.min(4, parseInt(document.getElementById('numberOfGroups').value) || 1));
            const roundsPerCycle = parseInt(document.getElementById('roundsPerCycle').value);
            const cyclesPerGroup = parseInt(document.getElementById('cyclesPerGroup').value);
            const smallPause = parseInt(document.getElementById('smallPause').value);
            const bigPause = parseInt(document.getElementById('bigPause').value);
            const startTime = document.getElementById('tournamentStartTime').value;
            const { hours: startHour, minutes: startMin } = parseTimeInputValue(startTime);
            let currentMinutes = startHour * 60 + startMin;

            const teamsPerGroup = numberOfGames * teamsPerGame;
            const numberOfTeams = numberOfGroups * teamsPerGroup;
            let roundNumber = 1;

            // Loop structure: cycles (outer) → groups (middle) → rounds (inner)
            // This way all groups play their rounds before the next cycle begins
            for (let cycleIndex = 0; cycleIndex < cyclesPerGroup; cycleIndex++) {
                for (let groupIndex = 0; groupIndex < numberOfGroups; groupIndex++) {
                    const startTeam = groupIndex * teamsPerGroup + 1;
                    const endTeam = Math.min(numberOfTeams, startTeam + teamsPerGroup - 1);
                    const teamLabel = `${startTeam}-${endTeam}`;

                    for (let roundIndex = 0; roundIndex < roundsPerCycle; roundIndex++) {
                        const timeStr = minutesToTime(currentMinutes);
                        schedule.push({
                            round: roundNumber.toString(),
                            time: timeStr,
                            startMinutes: currentMinutes,
                            durationMinutes: gameDuration,
                            teams: teamLabel,
                            isPause: false
                        });

                        currentMinutes += gameDuration;

                        const isLastRoundInCycle = roundIndex === roundsPerCycle - 1;
                        const isLastGroup = groupIndex === numberOfGroups - 1;
                        const isLastCycle = cycleIndex === cyclesPerGroup - 1;
                        
                        // At very end (last group of last cycle), no pause needed
                        if (isLastRoundInCycle && isLastGroup && isLastCycle) {
                            roundNumber++;
                            continue;
                        }

                        let pauseDuration = smallPause;
                        let pauseKind = 'transition';

                        if (isLastRoundInCycle && !isLastGroup) {
                            pauseDuration = bigPause;
                            pauseKind = 'group-switch';
                        } else if (isLastRoundInCycle && isLastGroup && !isLastCycle) {
                            pauseDuration = bigPause;
                            pauseKind = 'cycle-break';
                        }

                        const pauseTimeStr = minutesToTime(currentMinutes);
                        const pauseKindKey = pauseKind === 'group-switch' ? 'groupSwitch' : (pauseKind === 'cycle-break' ? 'cycleBreak' : 'transition');

                        schedule.push({
                            round: t(`pause.${pauseKindKey}.round`),
                            time: pauseTimeStr,
                            startMinutes: currentMinutes,
                            durationMinutes: pauseDuration,
                            teams: t(`pause.${pauseKindKey}.label`),
                            pauseKind,
                            isPause: true
                        });

                        currentMinutes += pauseDuration;
                        roundNumber++;
                    }
                }
            }

            schedule.push({
                round: t('pause.finish.round'),
                time: minutesToTime(currentMinutes),
                startMinutes: currentMinutes,
                durationMinutes: 0,
                teams: '',
                isPause: true,
                isFinish: true
            });

            renderSchedule();
            updateStatus(t('status.scheduleRegenerated'), true);
            if (preserveState && storedRuntimeState) {
                restoreRuntimeState();
            } else {
                setToggleButtonLabel();
                setControlsForMode();
                updateCurrentRound();
                updateTimer();
            }

            if (scheduleShiftStartIndex !== null && scheduleShiftTargetTimestamp !== null && scheduleShiftStartIndex < schedule.length) {
                shiftScheduleFromIndex(scheduleShiftStartIndex, scheduleShiftTargetTimestamp);
                renderSchedule();
            }

            syncRestartRoundSelect();
            if (mode === 'realtime' && !isRunning) {
                const hasScheduledRestart = scheduledRestartTimestamp !== null && scheduledRestartRoundIndex !== null;

                if (hasScheduledRestart) {
                    shiftScheduleFromIndex(scheduledRestartRoundIndex, scheduledRestartTimestamp);
                    waitingForRealtimeStart = false;
                    realtimeStartTimestamp = null;
                    currentIndex = scheduledRestartRoundIndex;
                } else if (currentIndex < 0 && scheduledResumeTimestamp === null) {
                    realtimeStartTimestamp = storedRuntimeState?.realtimeStartTimestamp || getConfiguredStartTimestamp();
                    waitingForRealtimeStart = storedRuntimeState?.waitingForRealtimeStart === true;
                    if (!waitingForRealtimeStart) {
                        realtimeStartTimestamp = null;
                    }
                } else {
                    waitingForRealtimeStart = false;
                    realtimeStartTimestamp = null;
                }

                currentStage = 'game';
                renderSchedule();
                updateTimer();
                updateCurrentRound();
            }
            updateSettingsToggle();
            saveState();
        }

        function saveState() {
            const config = {
                tournamentStartTime: document.getElementById('tournamentStartTime').value,
                gameDuration: parseInt(document.getElementById('gameDuration').value),
                numberOfGames: parseInt(document.getElementById('numberOfGames').value),
                teamsPerGame: parseInt(document.getElementById('teamsPerGame').value),
                numberOfGroups: Math.max(1, Math.min(4, parseInt(document.getElementById('numberOfGroups').value) || 1)),
                roundsPerCycle: parseInt(document.getElementById('roundsPerCycle').value),
                cyclesPerGroup: parseInt(document.getElementById('cyclesPerGroup').value),
                smallPause: parseInt(document.getElementById('smallPause').value),
                bigPause: parseInt(document.getElementById('bigPause').value),
                alertBefore: parseInt(document.getElementById('alertBefore').value),
                volume: parseInt(document.getElementById('volumeControl').value),
                speedMultiplier,
                mode
            };

            const runtime = {
                currentIndex,
                isRunning,
                isFinished,
                currentStage,
                tournamentStartOffset,
                tournamentBaseMidnightTimestamp,
                simulationBaseRealTime,
                hasAlerted,
                stageStartTime,
                pausedElapsedSeconds,
                waitingForRealtimeStart,
                realtimeStartTimestamp,
                resumeOnNextMinute,
                scheduledResumeTimestamp,
                scheduledRestartTimestamp,
                scheduledRestartRoundIndex,
                scheduleShiftStartIndex,
                scheduleShiftTargetTimestamp,
                mode
            };

            localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, runtime }));
        }

        function loadState() {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                applyDefaultSettingsToForm();
                return;
            }

            try {
                const state = JSON.parse(raw);
                
                // Migrate old config format: if it has 'gamesPerTeam' or if teamsPerGame is clearly old-format
                const hasOldFormat = state.config && (
                    state.config.gamesPerTeam !== undefined ||
                    state.config.numberOfGames === undefined ||
                    state.config.teamsPerGame > 10 ||
                    (state.config.numberOfGroups !== undefined && (state.config.numberOfGroups < 1 || state.config.numberOfGroups > 4))
                );

                if (hasOldFormat) {
                    console.log('Detected old config format, resetting to defaults');
                    state.config = null;
                    state.runtime = null;
                    localStorage.removeItem(STORAGE_KEY);
                }

                if (state.config) {
                    document.getElementById('tournamentStartTime').value = state.config.tournamentStartTime || DEFAULTS.startTime;
                    document.getElementById('gameDuration').value = state.config.gameDuration ?? DEFAULTS.gameDuration;
                    document.getElementById('numberOfGames').value = state.config.numberOfGames ?? DEFAULTS.numberOfGames;
                    document.getElementById('teamsPerGame').value = state.config.teamsPerGame ?? DEFAULTS.teamsPerGame;
                    const teamsPerGroup = (state.config.numberOfGames ?? DEFAULTS.numberOfGames) * (state.config.teamsPerGame ?? DEFAULTS.teamsPerGame);
                    const fallbackGroups = Math.max(1, Math.min(4, Math.ceil((state.config.numberOfTeams ?? (DEFAULTS.numberOfGroups * teamsPerGroup)) / teamsPerGroup)));
                    document.getElementById('numberOfGroups').value = String(
                        Math.max(1, Math.min(4, state.config.numberOfGroups ?? fallbackGroups))
                    );
                    document.getElementById('roundsPerCycle').value = state.config.roundsPerCycle ?? DEFAULTS.roundsPerCycle;
                    document.getElementById('cyclesPerGroup').value = state.config.cyclesPerGroup ?? DEFAULTS.cyclesPerGroup;
                    document.getElementById('smallPause').value = state.config.smallPause ?? DEFAULTS.smallPause;
                    document.getElementById('bigPause').value = state.config.bigPause ?? DEFAULTS.bigPause;
                    document.getElementById('alertBefore').value = state.config.alertBefore ?? DEFAULTS.alertBefore;
                    document.getElementById('volumeControl').value = state.config.volume ?? DEFAULTS.volume;
                    document.getElementById('volumeLabel').textContent = (state.config.volume ?? DEFAULTS.volume) + '%';
                    speedMultiplier = state.config.speedMultiplier ?? DEFAULTS.speedMultiplier;
                    mode = state.config.mode ?? DEFAULTS.mode;
                }
                if (state.runtime) {
                    storedRuntimeState = state.runtime;
                }
            } catch (e) {
                console.log('Could not restore timer state', e);
            }
        }

        function restoreRuntimeState() {
            if (!storedRuntimeState) return;

            isRunning = storedRuntimeState.isRunning;
            currentIndex = storedRuntimeState.currentIndex ?? -1;
            isFinished = storedRuntimeState.isFinished || false;
            currentStage = storedRuntimeState.currentStage ?? 'game';
            tournamentStartOffset = storedRuntimeState.tournamentStartOffset;
            tournamentBaseMidnightTimestamp = storedRuntimeState.tournamentBaseMidnightTimestamp ?? null;
            simulationBaseRealTime = storedRuntimeState.simulationBaseRealTime || Date.now();
            hasAlerted = storedRuntimeState.hasAlerted || {};
            stageStartTime = storedRuntimeState.stageStartTime || Date.now();
            pausedElapsedSeconds = storedRuntimeState.pausedElapsedSeconds || 0;
            waitingForRealtimeStart = storedRuntimeState.waitingForRealtimeStart || false;
            realtimeStartTimestamp = storedRuntimeState.realtimeStartTimestamp || null;
            resumeOnNextMinute = false;
            scheduledResumeTimestamp = storedRuntimeState.scheduledResumeTimestamp || null;
            scheduledRestartTimestamp = storedRuntimeState.scheduledRestartTimestamp || null;
            scheduledRestartRoundIndex = storedRuntimeState.scheduledRestartRoundIndex ?? null;
            scheduleShiftStartIndex = storedRuntimeState.scheduleShiftStartIndex ?? null;
            scheduleShiftTargetTimestamp = storedRuntimeState.scheduleShiftTargetTimestamp ?? null;
            mode = storedRuntimeState.mode || mode;

            if (isRunning) {
                updateStatus(t('status.runningRestored'));
            } else if (currentIndex >= 0) {
                updateStatus(t('status.pausedRestored'));
            }

            setToggleButtonLabel();
            setSpeedButtonLabel();
            setControlsForMode();
            renderSchedule();
            updateSettingsToggle();
            syncRestartRoundSelect();
        }

        function setControlsForMode() {
            const speedButton = document.getElementById('speedButton');
            const resetButton = document.getElementById('resetButton');
            const nextRoundButton = document.getElementById('nextRoundButton');
            const toggleButton = document.getElementById('toggleButton');
            const isTestMode = mode === 'test';

            if (speedButton) {
                const shouldShow = isTestMode;
                speedButton.style.display = shouldShow ? 'inline-block' : 'none';
                speedButton.disabled = !isTestMode;
                speedButton.style.opacity = isTestMode ? '1' : '0.5';
            }
            if (resetButton) {
                const shouldShow = isTestMode;
                resetButton.style.display = shouldShow ? 'inline-block' : 'none';
                resetButton.disabled = !isTestMode;
                resetButton.style.opacity = isTestMode ? '1' : '0.5';
            }
            if (nextRoundButton) {
                const shouldShow = isTestMode;
                nextRoundButton.style.display = shouldShow ? 'inline-block' : 'none';
                nextRoundButton.disabled = !isTestMode;
                nextRoundButton.style.opacity = isTestMode ? '1' : '0.5';
            }
            if (toggleButton) {
                const currentItem = getCurrentScheduleItem();
                const isPauseBreakActive = isRunning && !!currentItem && currentItem.isPause;
                const isGameRunning = isRunning && !!currentItem && !currentItem.isPause;
                toggleButton.disabled = (mode === 'realtime' && waitingForRealtimeStart) || (isGameRunning);
                toggleButton.style.opacity = toggleButton.disabled ? '0.5' : '1';
                if (toggleButton.disabled && isGameRunning) {
                    toggleButton.textContent = t('button.pause');
                }
            }
            updateSettingsToggle();
            updateRealtimeResumeOptions();
            updateRealtimeRestartOptions();
            syncScreenWakeLock();
        }

        function setMode(nextMode, skipReset = false) {
            unlockAudioIfNeeded();
            mode = nextMode;
            const testBtn = document.getElementById('modeTestBtn');
            const realtimeBtn = document.getElementById('modeRealtimeBtn');
            if (testBtn) testBtn.classList.toggle('active', mode === 'test');
            if (realtimeBtn) realtimeBtn.classList.toggle('active', mode === 'realtime');

            const preStartState = !isRunning && currentIndex < 0 && !isFinished;
            const firstPlayableIndex = getFirstPlayableRoundIndex();
            const hasRestartSelection = scheduledRestartRoundIndex !== null && scheduledRestartRoundIndex !== firstPlayableIndex;

            if (mode === 'realtime') {
                if (preStartState && !hasRestartSelection) {
                    waitingForRealtimeStart = true;
                    if (realtimeStartTimestamp === null || realtimeStartTimestamp <= Date.now()) {
                        realtimeStartTimestamp = getConfiguredStartTimestamp();
                    }
                    updateStatus(t('status.waitingFor', { time: document.getElementById('tournamentStartTime').value }), true);
                } else if (preStartState && hasRestartSelection) {
                    waitingForRealtimeStart = false;
                    const selectedRound = schedule[scheduledRestartRoundIndex];
                    updateStatus(t('status.restartModeChoose', { round: selectedRound ? selectedRound.round : 'selected' }), false);
                } else {
                    waitingForRealtimeStart = false;
                    realtimeStartTimestamp = null;
                }
            } else {
                waitingForRealtimeStart = false;
                realtimeStartTimestamp = null;
                if (!skipReset) {
                    updateStatus(t('status.testModeReady'), true);
                }
            }

            setToggleButtonLabel();
            setControlsForMode();
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            syncRestartRoundSelect();
            updateSettingsToggle();
            saveState();
        }

        function setToggleButtonLabel() {
            const button = document.getElementById('toggleButton');
            if (!button) return;

            const currentItem = getCurrentScheduleItem();
            const canPauseBreak = isRunning && !!currentItem && currentItem.isPause;

            if (mode === 'realtime' && waitingForRealtimeStart) {
                button.textContent = t('button.waiting');
            } else if (mode === 'realtime' && scheduledRestartTimestamp !== null && !isRunning) {
                button.textContent = t('button.waiting');
            } else if (mode === 'realtime' && scheduledResumeTimestamp !== null && !isRunning) {
                button.textContent = t('button.waiting');
            } else if (isRunning && canPauseBreak) {
                button.textContent = t('button.pause');
            } else if (isRunning) {
                button.textContent = t('button.pause');
            } else if (isFinished) {
                button.textContent = t('button.start');
            } else if (mode === 'realtime' && currentIndex >= 0) {
                button.textContent = t('button.scheduleResume');
            } else if (currentIndex >= 0) {
                button.textContent = t('button.resume');
            } else {
                button.textContent = t('button.start');
            }

            updateSettingsToggle();
        }

        function setSpeedButtonLabel() {
            const button = document.getElementById('speedButton');
            if (!button) return;
            button.textContent = `×${speedMultiplier}`;
        }

        function cycleSpeed() {
            unlockAudioIfNeeded();
            const currentSpeedIndex = SPEED_OPTIONS.indexOf(speedMultiplier);
            const nextSpeedIndex = (currentSpeedIndex + 1) % SPEED_OPTIONS.length;
            const newSpeed = SPEED_OPTIONS[nextSpeedIndex];

            // Adjust tournamentStartOffset to maintain consistent tournament time when speed changes
            if (isRunning && simulationBaseRealTime !== null) {
                const now = new Date();
                const elapsedRealMs = now.getTime() - simulationBaseRealTime;
                tournamentStartOffset = tournamentStartOffset + elapsedRealMs * (speedMultiplier - newSpeed);
            }

            speedMultiplier = newSpeed;
            setSpeedButtonLabel();
            saveState();
            updateStatus(t('status.speedChanged', { speed: speedMultiplier }), true);
        }

        function getTournamentTimeNow() {
            const now = new Date();
            if (!isRunning || tournamentStartOffset === null || simulationBaseRealTime === null) {
                return now;
            }
            const elapsedReal = now.getTime() - simulationBaseRealTime;
            const extraMs = elapsedReal * (speedMultiplier - 1);
            return new Date(now.getTime() + tournamentStartOffset + extraMs);
        }

        function setSettingsVisible(visible) {
            const panel = document.getElementById('settingsPanel');
            const button = document.getElementById('settingsToggleButton');
            if (!panel) return;
            panel.style.display = visible ? 'block' : 'none';
            if (button) {
                button.textContent = visible ? t('button.hideSettings') : t('button.settings');
            }
            updateSettingsToggle();
            if (!visible) {
                if (statusMessageTimeout) {
                    clearTimeout(statusMessageTimeout);
                    statusMessageTimeout = null;
                }
                const statusEl = document.getElementById('status');
                const scheduleRegeneratedMsg = t('status.scheduleRegenerated');
                if (statusEl) {
                    statusEl.textContent = currentStatusMessage === scheduleRegeneratedMsg ? previousStatusMessage || '' : currentStatusMessage;
                    currentStatusMessage = currentStatusMessage === scheduleRegeneratedMsg ? previousStatusMessage || '' : currentStatusMessage;
                }
                if (mode === 'realtime' && waitingForRealtimeStart && !isRunning) {
                    updateStatus(t('status.waitingFor', { time: document.getElementById('tournamentStartTime').value }), false);
                }
            }
        }

        function setSettingsToggleVisible(visible) {
            const button = document.getElementById('settingsToggleButton');
            if (!button) return;
            button.style.display = visible ? 'inline-block' : 'none';
        }

        function getCurrentScheduleItem() {
            return currentIndex >= 0 ? schedule[currentIndex] : null;
        }

        function canPauseCurrentItem() {
            const currentItem = getCurrentScheduleItem();
            return isRunning && !!currentItem && currentItem.isPause;
        }

        function updateSettingsToggle() {
            const button = document.getElementById('settingsToggleButton');
            if (!button) return;
            const panel = document.getElementById('settingsPanel');
            const panelVisible = !!panel && panel.style.display !== 'none';
            const canConfigure = !isRunning && !isFinished && currentIndex < 0 && !resumeOnNextMinute && (
                mode === 'test' || (mode === 'realtime' && waitingForRealtimeStart)
            );
            const canToggle = panelVisible || canConfigure;
            button.style.display = 'inline-block';
            if (canToggle) {
                button.removeAttribute('disabled');
                button.style.opacity = '1';
            } else {
                button.setAttribute('disabled', 'disabled');
                button.style.opacity = '0.5';
            }
        }

        function toggleSettings() {
            const panel = document.getElementById('settingsPanel');
            if (!panel) return;
            setSettingsVisible(panel.style.display === 'none');
        }

        function toggleStartPause() {
            unlockAudioIfNeeded();
            if (mode === 'realtime' && waitingForRealtimeStart) {
                return;
            }

            const currentItem = getCurrentScheduleItem();
            const currentIsPauseBreak = !!currentItem && currentItem.isPause;

            if (isRunning) {
                if (mode === 'realtime' && !currentIsPauseBreak) {
                    updateStatus(t('status.pauseUnavailable'), true);
                    return;
                }
                pauseTournament();
            } else if (isFinished) {
                startTournament();
            } else if (currentIndex >= 0) {
                resumeTournament();
            } else {
                startTournament();
            }
        }

        function resumeTournament() {
            if (currentIndex < 0) {
                startTournament();
                return;
            }

            if (mode === 'realtime' && !isRunning) {
                if (scheduledRestartTimestamp !== null) {
                    if (Date.now() >= scheduledRestartTimestamp) {
                        startScheduledRealtimeRestart();
                    } else {
                        const selectedRound = scheduledRestartRoundIndex !== null ? schedule[scheduledRestartRoundIndex] : null;
                        updateStatus(t('status.restartScheduled', { round: selectedRound ? selectedRound.round : 'selected', time: formatClockTime(scheduledRestartTimestamp) }), true);
                    }
                    return;
                }

                if (scheduledResumeTimestamp === null) {
                    scheduleRealtimeResumeAt(getNextRealtimeResumeTimestamp());
                    return;
                }

                if (Date.now() < scheduledResumeTimestamp) {
                    updateStatus(t('status.resumeScheduled', { time: formatClockTime(scheduledResumeTimestamp) }), true);
                    return;
                }
            }

            const resumeIndex = getResumeTargetRoundIndex();
            const resumeItem = schedule[resumeIndex];
            if (!resumeItem || resumeItem.isPause) {
                updateStatus(t('status.noPlayableRound'), true);
                return;
            }

            if (resumeIndex !== currentIndex) {
                currentIndex = resumeIndex;
                pausedElapsedSeconds = 0;
                renderSchedule();
            }

            resumeOnNextMinute = false;
            scheduledResumeTimestamp = null;
            restartCountdownLastSecond = -1;
            const now = new Date();
            const tournamentSeconds = resumeItem.startMinutes * 60 + pausedElapsedSeconds;
            const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
            tournamentBaseMidnightTimestamp = midnight;
            tournamentStartOffset = midnight + tournamentSeconds * 1000 - now.getTime();
            simulationBaseRealTime = now.getTime();

            isRunning = true;
            lastCountdownSecond = -1;
            if (mode === 'realtime') {
                playSound('gong');
            }
            updateStatus(t('status.resumed'), true);
            setToggleButtonLabel();
            setControlsForMode();
            setSettingsVisible(false);
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            saveState();
        }

        function minutesToTime(totalMinutes) {
            const minutesInDay = ((totalMinutes % 1440) + 1440) % 1440;
            const hours = Math.floor(minutesInDay / 60);
            const minutes = minutesInDay % 60;
            return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
        }

        function getTournamentTotalSecondsNow() {
            if (!isRunning || tournamentStartOffset === null || simulationBaseRealTime === null) {
                return null;
            }

            const adjustedTime = getTournamentTimeNow();
            const fallbackMidnight = new Date(
                adjustedTime.getFullYear(),
                adjustedTime.getMonth(),
                adjustedTime.getDate(),
                0,
                0,
                0,
                0
            ).getTime();
            const baseMidnight = tournamentBaseMidnightTimestamp ?? fallbackMidnight;

            return Math.floor((adjustedTime.getTime() - baseMidnight) / 1000);
        }

        function getScheduleRowThemeClass(item) {
            if (!item) return '';

            if (item.isFinish) {
                return 'row-finish';
            }

            if (item.isPause) {
                if (item.pauseKind === 'group-switch' || item.pauseKind === 'cycle-break') {
                    return 'row-pause-major';
                }
                return 'row-pause-minor';
            }

            const teamsLabel = String(item.teams || '');
            const startTeam = parseInt(teamsLabel.split('-')[0], 10);
            if (Number.isNaN(startTeam)) return '';

            const numberOfGames = parseInt(document.getElementById('numberOfGames')?.value || '12', 10);
            const teamsPerGame = parseInt(document.getElementById('teamsPerGame')?.value || '2', 10);
            const teamsPerGroup = Math.max(1, numberOfGames * teamsPerGame);
            const groupIndex = Math.floor((startTeam - 1) / teamsPerGroup);
            if (groupIndex === 0) return 'row-group-1';
            if (groupIndex === 1) return 'row-group-2';
            if (groupIndex === 2) return 'row-group-3';
            if (groupIndex === 3) return 'row-group-4';
            return '';
        }

        function renderSchedule() {
            const body = document.getElementById('scheduleBody');
            const footer = document.getElementById('scheduleFooter');
            const finishBlock = document.getElementById('scheduleFinish');
            if (!body || !footer || !finishBlock) return;

            const pausedResumeIndex = mode === 'realtime' && !isRunning && currentIndex >= 0
                ? getResumeTargetRoundIndex()
                : currentIndex;
            const startIndex = scheduledRestartRoundIndex !== null
                ? scheduledRestartRoundIndex
                : (pausedResumeIndex >= 0 ? pausedResumeIndex : 0);
            const visibleItems = schedule.slice(startIndex).filter(item => !item.isFinish);
            const finishItem = schedule.find(item => item.isFinish);

            body.innerHTML = visibleItems.map((item, offset) => {
                const actualIndex = startIndex + offset;
                const durationStr = item.isPause
                    ? t('schedule.durationPause', { min: item.durationMinutes })
                    : `${item.durationMinutes}m`;
                const isCurrent = currentIndex >= 0 && actualIndex === currentIndex;
                const rowThemeClass = getScheduleRowThemeClass(item);
                const rowClasses = [rowThemeClass, isCurrent ? 'current' : ''].filter(Boolean).join(' ');
                return `
                    <tr id="row-${actualIndex}" class="${rowClasses}">
                        <td>${item.round}</td>
                        <td>${item.time}</td>
                        <td>${durationStr}</td>
                        <td>${item.teams}</td>
                    </tr>
                `;
            }).join('');

            footer.innerHTML = '';
            finishBlock.hidden = !finishItem;
            finishBlock.textContent = finishItem
                ? `${t('schedule.finishRow')} · ${finishItem.time}`
                : '';
        }

        function getConfiguredStartTimestamp() {
            const startTimeStr = document.getElementById('tournamentStartTime').value;
            const { hours, minutes } = parseTimeInputValue(startTimeStr);
            const now = new Date();
            const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
            if (candidate.getTime() < now.getTime()) {
                candidate.setDate(candidate.getDate() + 1);
            }
            return candidate.getTime();
        }

        function startRealtimeTournament() {
            waitingForRealtimeStart = false;
            realtimeStartTimestamp = null;
            scheduleShiftStartIndex = null;
            scheduleShiftTargetTimestamp = null;
            const now = new Date();
            tournamentBaseMidnightTimestamp = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
            tournamentStartOffset = 0;
            simulationBaseRealTime = now.getTime();
            isRunning = true;
            isFinished = false;
            currentIndex = -1;
            hasAlerted = {};
            stageStartTime = Date.now();
            currentStage = 'game';
            lastCountdownSecond = -1;
            pausedElapsedSeconds = 0;
            resumeOnNextMinute = false;
            scheduledResumeTimestamp = null;
            scheduledRestartTimestamp = null;
            scheduledRestartRoundIndex = null;
            restartCountdownLastSecond = -1;
            updateStatus(t('status.realtimeRunning'), true);
            setToggleButtonLabel();
            setSettingsVisible(false);
            setControlsForMode();
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            saveState();
        }

        function updateDisplay() {
            if (mode === 'realtime' && waitingForRealtimeStart && realtimeStartTimestamp !== null) {
                if (Date.now() >= realtimeStartTimestamp) {
                    startRealtimeTournament();
                    return;
                }
                updateCurrentRound();
                updateTimer();
                return;
            }

            if (mode === 'realtime' && !isRunning && scheduledRestartTimestamp !== null && scheduledRestartRoundIndex !== null) {
                if (Date.now() >= scheduledRestartTimestamp) {
                    startScheduledRealtimeRestart();
                    return;
                }
            }

            if (mode === 'realtime' && !isRunning && scheduledResumeTimestamp !== null && currentIndex >= 0) {
                if (Date.now() >= scheduledResumeTimestamp) {
                    resumeTournament();
                    return;
                }
            }

            let previousIndex = currentIndex;
            if (isRunning && tournamentStartOffset !== null) {
                const currentTournamentSeconds = getTournamentTotalSecondsNow();
                const currentMinutes = Math.floor(currentTournamentSeconds / 60);
                const currentSeconds = currentTournamentSeconds % 60;

                // Find which round we're in
                for (let i = 0; i < schedule.length; i++) {
                    const item = schedule[i];
                    const nextItem = schedule[i + 1];
                    const nextMinutes = nextItem ? nextItem.startMinutes : Infinity;

                    if (currentMinutes >= item.startMinutes && currentMinutes < nextMinutes) {
                        if (currentIndex !== i) {
                            currentIndex = i;
                            hasAlerted = {};
                            const elapsedIntoItem = currentTournamentSeconds - item.startMinutes * 60;
                            stageStartTime = Date.now() - Math.max(0, elapsedIntoItem) * 1000;
                            const previousItem = previousIndex >= 0 ? schedule[previousIndex] : null;
                            if (item.isFinish) {
                                updateStatus(t('status.finishReached'), false);
                            } else {
                                if (!item.isPause) {
                                    playSound('gong');
                                } else if (previousItem && !previousItem.isPause) {
                                    playSound('gong');
                                } else {
                                    playSound('start');
                                }
                                const eventType = item.isPause ? (item.pauseKind === 'group-switch' ? t('status.groupSwitchEvent') : t('status.pauseEvent')) : t('status.roundStarted');
                                updateStatus(`${eventType}: ${item.round}`, false);
                            }
                            lastCountdownSecond = -1;
                        }

                        currentStage = item.isPause ? 'pause' : 'game';

                        break;
                    }
                }

                // Check for alerts
                const alertBefore = parseInt(document.getElementById('alertBefore').value);
                for (let i = currentIndex + 1; i < schedule.length; i++) {
                    const item = schedule[i];
                    if (item.isFinish) {
                        continue;
                    }
                    const timeDiff = (item.startMinutes * 60) - (currentMinutes * 60 + currentSeconds);

                    if (timeDiff > 0 && timeDiff <= alertBefore && !hasAlerted[i]) {
                        hasAlerted[i] = true;
                        playSound('alert');
                        updateStatus(t('status.alertStarting', { round: item.round, seconds: Math.round(timeDiff) }), true);
                    }
                }

                // Finish when the final item has elapsed
                const lastItemIndex = schedule.length - 1;
                if (currentIndex === lastItemIndex) {
                    const lastItem = schedule[lastItemIndex];
                    const lastItemEndSeconds = lastItem.startMinutes * 60 + lastItem.durationMinutes * 60;
                    if ((currentMinutes * 60 + currentSeconds) >= lastItemEndSeconds && !isFinished) {
                        finishTournament();
                    }
                }
            }

            if (currentIndex !== previousIndex) {
                renderSchedule();
                // Re-evaluate button states when stage changes (game <-> pause).
                setToggleButtonLabel();
                setControlsForMode();
            }
            updateCurrentRound();
            updateTimer();
            if (mode === 'realtime' && !isRunning) {
                const nowSecond = Math.floor(Date.now() / 1000);
                if (nowSecond !== lastRealtimeOptionRefreshSecond) {
                    lastRealtimeOptionRefreshSecond = nowSecond;
                    updateRealtimeResumeOptions();
                    updateRealtimeRestartOptions();
                }
            }
            if (isRunning || waitingForRealtimeStart || currentIndex >= 0 || resumeOnNextMinute || scheduledResumeTimestamp !== null || scheduledRestartTimestamp !== null || isFinished) {
                persistRuntimeStateIfNeeded();
            }
        }

        function finishTournament() {
            isRunning = false;
            isFinished = true;
            waitingForRealtimeStart = false;
            realtimeStartTimestamp = null;
            resumeOnNextMinute = false;
            scheduledResumeTimestamp = null;
            scheduledRestartTimestamp = null;
            scheduledRestartRoundIndex = null;
            if (schedule.length > 0) {
                currentIndex = schedule.length - 1;
                currentStage = 'pause';
            }
            updateStatus(t('status.finished'), true);
            setToggleButtonLabel();
            setSettingsVisible(false);
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            setControlsForMode();
            saveState();
        }

        function resetTimeCardDisplay() {
            const timeCard = document.getElementById('timeCard');
            const stageLabel = document.getElementById('stageLabel');
            const timeCardHeading = document.querySelector('#timeCard h3');
            const timeUntilNext = document.getElementById('timeUntilNext');
            const isRealtimeWaiting = mode === 'realtime' && waitingForRealtimeStart && realtimeStartTimestamp !== null;

            if (timeCard) {
                timeCard.className = 'round-card';
                timeCard.classList.remove('countdown-critical');
                timeCard.classList.add('stage-game');
            }
            if (stageLabel) {
                stageLabel.className = 'stage-label';
                stageLabel.classList.add('game');
                stageLabel.textContent = t('stage.ready');
            }
            if (timeCardHeading) {
                timeCardHeading.textContent = isRealtimeWaiting ? t('heading.timeUntilStart') : t('heading.timeUntilNext');
            }
            if (timeUntilNext) {
                timeUntilNext.textContent = isRealtimeWaiting ? timeUntilNext.textContent : '00:00';
                timeUntilNext.classList.remove('countdown-critical-value');
                timeUntilNext.classList.remove('pause-countdown-critical-value');
                timeUntilNext.style.color = '';
                timeUntilNext.style.fontWeight = '';
            }
        }

        function updateCurrentRound() {
            const previewRestartIndex = mode === 'test' && !isRunning && !isFinished
                ? scheduledRestartRoundIndex
                : null;
            const displayIndex = previewRestartIndex ?? currentIndex;
            const current = schedule[displayIndex];
            const next = schedule[displayIndex + 1];
            const now = new Date();

            // During pause, show next round; during game, show current
            if (current) {
                const titleElement = document.querySelector('#currentCard h3');
                const teamsTitleElement = document.querySelector('#teamsCard h3');
                const teamsCard = document.getElementById('teamsCard');
                const nextRoundBox = document.getElementById('nextRound');

                const isGroupSwitch = currentStage === 'pause' && current && current.pauseKind === 'group-switch';

                if (isGroupSwitch && next) {
                    titleElement.textContent = t('heading.groupSwitchNextRound');
                    teamsTitleElement.textContent = t('heading.groupSwitchNextTeams');
                    document.getElementById('currentRound').textContent = next.round;
                    document.getElementById('teamsPlaying').textContent = next.teams || '—';
                    teamsCard.classList.add('stage-group-switch');
                    teamsCard.classList.remove('stage-game');
                    teamsCard.classList.remove('stage-pause');
                    nextRoundBox.classList.add('stage-group-switch');
                    nextRoundBox.classList.remove('stage-game');
                    nextRoundBox.classList.remove('stage-pause');
                } else if (currentStage === 'pause' && next) {
                    titleElement.textContent = t('heading.nextRound');
                    teamsTitleElement.textContent = t('heading.nextTeams');
                    document.getElementById('currentRound').textContent = next.round;
                    document.getElementById('teamsPlaying').textContent = next.teams || '—';
                    teamsCard.classList.add('stage-pause');
                    teamsCard.classList.remove('stage-game');
                    teamsCard.classList.remove('stage-group-switch');
                    nextRoundBox.classList.add('stage-pause');
                    nextRoundBox.classList.remove('stage-game');
                    nextRoundBox.classList.remove('stage-group-switch');
                } else {
                    titleElement.textContent = t('heading.currentRound');
                    teamsTitleElement.textContent = t('heading.teamsPlaying');
                    document.getElementById('currentRound').textContent = current.round;
                    document.getElementById('teamsPlaying').textContent = current.teams || '—';
                    teamsCard.classList.add('stage-game');
                    teamsCard.classList.remove('stage-pause');
                    teamsCard.classList.remove('stage-group-switch');
                    nextRoundBox.classList.add('stage-game');
                    nextRoundBox.classList.remove('stage-pause');
                    nextRoundBox.classList.remove('stage-group-switch');
                }
            } else if (next) {
                const titleElement = document.querySelector('#currentCard h3');
                const teamsTitleElement = document.querySelector('#teamsCard h3');
                const teamsCard = document.getElementById('teamsCard');
                const nextRoundBox = document.getElementById('nextRound');

                titleElement.textContent = t('heading.nextRound');
                teamsTitleElement.textContent = t('heading.nextTeams');
                document.getElementById('currentRound').textContent = next.round;
                document.getElementById('teamsPlaying').textContent = next.teams || '—';
                teamsCard.classList.add('stage-game');
                teamsCard.classList.remove('stage-pause');
                teamsCard.classList.remove('stage-group-switch');
                nextRoundBox.classList.add('stage-game');
                nextRoundBox.classList.remove('stage-pause');
                nextRoundBox.classList.remove('stage-group-switch');
            }

            if (next && tournamentStartOffset !== null && !isFinished && current) {
                const currentItem = schedule[currentIndex];
                let elapsedSeconds = pausedElapsedSeconds;

                if (isRunning) {
                    const currentTotalSeconds = getTournamentTotalSecondsNow();
                    elapsedSeconds = currentTotalSeconds - currentItem.startMinutes * 60;
                }

                let timeRemaining = currentItem.durationMinutes * 60 - elapsedSeconds;
                const stageType = currentItem.isPause ? 'pause' : 'game';

                if (timeRemaining < 0) timeRemaining = 0;

                // Update card styling based on stage
                const timeCard = document.getElementById('timeCard');
                const stageLabel = document.getElementById('stageLabel');
                const timeUntilNext = document.getElementById('timeUntilNext');

                timeCard.className = 'round-card';
                stageLabel.className = 'stage-label';

                if (timeUntilNext) {
                    timeUntilNext.classList.remove('countdown-critical-value');
                    timeUntilNext.classList.remove('pause-countdown-critical-value');
                    timeUntilNext.style.color = '';
                    timeUntilNext.style.fontWeight = '';
                }

                const isGroupSwitchPause = currentItem.isPause && currentItem.pauseKind === 'group-switch';

                if (stageType === 'game') {
                    timeCard.classList.add('stage-game');
                    stageLabel.classList.add('game');
                    stageLabel.textContent = t('stage.gameTime');
                } else if (isGroupSwitchPause) {
                    timeCard.classList.add('stage-group-switch');
                    stageLabel.classList.add('group-switch');
                    stageLabel.textContent = t('stage.groupSwitch');
                } else {
                    timeCard.classList.add('stage-pause');
                    stageLabel.classList.add('pause');
                    stageLabel.textContent = t('stage.transition');
                }

                // Add critical countdown effect when < 10 seconds
                if (timeRemaining <= 10 && timeRemaining > 0) {
                    timeCard.classList.add('countdown-critical');
                    timeUntilNext.classList.add('countdown-critical-value');
                    timeUntilNext.classList.toggle('pause-countdown-critical-value', currentItem.isPause);
                    
                    const wholeSecond = Math.floor(timeRemaining);
                    if (wholeSecond !== lastCountdownSecond) {
                        lastCountdownSecond = wholeSecond;
                        playSound('countdown');
                    }
                } else {
                    timeCard.classList.remove('countdown-critical');
                    timeUntilNext.classList.remove('countdown-critical-value');
                    timeUntilNext.classList.remove('pause-countdown-critical-value');
                }

                const mins = Math.floor(timeRemaining / 60);
                const secs = Math.floor(timeRemaining % 60);

                const timeCardHeading = document.querySelector('#timeCard h3');
                if (timeCardHeading) {
                    timeCardHeading.textContent = t('heading.timeUntilNext');
                }

                // Always show as MM:SS format, background flashes during final 10 seconds
                document.getElementById('timeUntilNext').textContent = 
                    `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

                document.getElementById('nextRoundInfo').textContent =
                    t('nextRoundInfo.template', { round: next.round, time: next.time, teams: next.teams });
                document.getElementById('nextRound').style.display = 'block';
            } else if (!isRunning) {
                const isRealtimeWaiting = mode === 'realtime' && waitingForRealtimeStart && realtimeStartTimestamp !== null;
                const isRealtimeScheduledResume = mode === 'realtime' && scheduledResumeTimestamp !== null;
                const isRealtimeScheduledRestart = mode === 'realtime' && scheduledRestartTimestamp !== null;
                const timeCard = document.getElementById('timeCard');
                const stageLabel = document.getElementById('stageLabel');
                const timeUntilNext = document.getElementById('timeUntilNext');

                timeCard.className = 'round-card';
                stageLabel.className = 'stage-label';
                if (isRealtimeWaiting || isRealtimeScheduledResume || isRealtimeScheduledRestart) {
                    timeCard.classList.add('stage-lock');
                    stageLabel.classList.add('lock');
                } else {
                    timeCard.classList.add('stage-game');
                    stageLabel.classList.add('game');
                }
                stageLabel.textContent = isRealtimeWaiting
                    ? t('stage.startLock')
                    : (isRealtimeScheduledResume ? t('stage.resumeLock') : (isRealtimeScheduledRestart ? t('stage.restartLock') : t('stage.ready')));

                if (timeUntilNext) {
                    timeUntilNext.classList.remove('countdown-critical-value');
                    timeUntilNext.classList.remove('pause-countdown-critical-value');
                    if (!isRealtimeWaiting && !isRealtimeScheduledResume && !isRealtimeScheduledRestart) {
                        timeUntilNext.textContent = '00:00';
                    }
                }
                document.getElementById('nextRound').style.display = 'none';
            }

        }

        function updateTimer() {
            const displayTime = new Date();
            const h = String(displayTime.getHours()).padStart(2, '0');
            const m = String(displayTime.getMinutes()).padStart(2, '0');
            const s = String(displayTime.getSeconds()).padStart(2, '0');
            document.getElementById('timerDisplay').textContent = `${h}:${m}:${s}`;

            const timeCard = document.getElementById('timeCard');
            const stageLabel = document.getElementById('stageLabel');
            const timeCardHeading = document.querySelector('#timeCard h3');
            const timeUntilNext = document.getElementById('timeUntilNext');

            if (mode === 'realtime' && waitingForRealtimeStart && realtimeStartTimestamp !== null) {
                const remainingMs = Math.max(0, realtimeStartTimestamp - Date.now());
                const remainingSeconds = Math.ceil(remainingMs / 1000);
                const countdownH = String(Math.floor(remainingSeconds / 3600)).padStart(2, '0');
                const countdownM = String(Math.floor((remainingSeconds % 3600) / 60)).padStart(2, '0');
                const countdownS = String(remainingSeconds % 60).padStart(2, '0');
                const shouldFlash = remainingSeconds > 0 && remainingSeconds <= 60;
                const isCritical = remainingSeconds > 0 && remainingSeconds <= 10;

                resumeFlashAlerted = false;
                restartFlashAlerted = false;
                if (shouldFlash && !startFlashAlerted) {
                    startFlashAlerted = true;
                    playSound('alert');
                } else if (!shouldFlash) {
                    startFlashAlerted = false;
                }

                if (timeCard) {
                    timeCard.className = 'round-card stage-lock';
                    timeCard.classList.toggle('countdown-critical', shouldFlash);
                }
                if (stageLabel) {
                    stageLabel.className = 'stage-label';
                    stageLabel.classList.add('lock');
                    stageLabel.textContent = isCritical ? t('stage.startingSoon') : t('stage.startLock');
                }
                if (timeCardHeading) {
                    timeCardHeading.textContent = t('heading.timeUntilStart');
                }
                if (timeUntilNext) {
                    timeUntilNext.classList.toggle('countdown-critical-value', isCritical);
                    timeUntilNext.style.color = isCritical ? '#d32f2f' : '';
                    timeUntilNext.style.fontWeight = isCritical ? 'bold' : '';
                }

                const displayValue = remainingSeconds <= 60
                    ? `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`
                    : `${countdownH}:${countdownM}:${countdownS}`;
                document.getElementById('timeUntilNext').textContent = displayValue;

                if (isCritical) {
                    const wholeSecond = Math.floor(remainingSeconds);
                    if (wholeSecond !== startCountdownLastSecond) {
                        startCountdownLastSecond = wholeSecond;
                        playSound('countdown');
                    }
                }
            } else if (mode === 'realtime' && !isRunning && scheduledResumeTimestamp !== null) {
                const remainingMs = Math.max(0, scheduledResumeTimestamp - Date.now());
                const remainingSeconds = Math.ceil(remainingMs / 1000);
                const countdownH = String(Math.floor(remainingSeconds / 3600)).padStart(2, '0');
                const countdownM = String(Math.floor((remainingSeconds % 3600) / 60)).padStart(2, '0');
                const countdownS = String(remainingSeconds % 60).padStart(2, '0');
                const shouldFlash = remainingSeconds > 0 && remainingSeconds <= 60;
                const isCritical = remainingSeconds > 0 && remainingSeconds <= 10;

                startFlashAlerted = false;
                restartFlashAlerted = false;
                if (shouldFlash && !resumeFlashAlerted) {
                    resumeFlashAlerted = true;
                    playSound('alert');
                } else if (!shouldFlash) {
                    resumeFlashAlerted = false;
                }

                if (timeCard) {
                    timeCard.className = 'round-card stage-lock';
                    timeCard.classList.toggle('countdown-critical', shouldFlash);
                }
                if (stageLabel) {
                    stageLabel.className = 'stage-label';
                    stageLabel.classList.add('lock');
                    stageLabel.textContent = isCritical ? t('stage.resumingSoon') : t('stage.resumeLock');
                }
                if (timeCardHeading) {
                    timeCardHeading.textContent = t('heading.timeUntilResume');
                }
                if (timeUntilNext) {
                    timeUntilNext.classList.toggle('countdown-critical-value', isCritical);
                    timeUntilNext.style.color = isCritical ? '#d32f2f' : '';
                    timeUntilNext.style.fontWeight = isCritical ? 'bold' : '';
                }

                const displayValue = remainingSeconds <= 60
                    ? `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`
                    : `${countdownH}:${countdownM}:${countdownS}`;
                document.getElementById('timeUntilNext').textContent = displayValue;

                if (isCritical) {
                    const wholeSecond = Math.floor(remainingSeconds);
                    if (wholeSecond !== restartCountdownLastSecond) {
                        restartCountdownLastSecond = wholeSecond;
                        playSound('countdown');
                    }
                }
            } else if (mode === 'realtime' && !isRunning && scheduledRestartTimestamp !== null && scheduledRestartRoundIndex !== null) {
                const remainingMs = Math.max(0, scheduledRestartTimestamp - Date.now());
                const remainingSeconds = Math.ceil(remainingMs / 1000);
                const countdownH = String(Math.floor(remainingSeconds / 3600)).padStart(2, '0');
                const countdownM = String(Math.floor((remainingSeconds % 3600) / 60)).padStart(2, '0');
                const countdownS = String(remainingSeconds % 60).padStart(2, '0');
                const shouldFlash = remainingSeconds > 0 && remainingSeconds <= 60;
                const isCritical = remainingSeconds > 0 && remainingSeconds <= 10;

                startFlashAlerted = false;
                resumeFlashAlerted = false;
                if (shouldFlash && !restartFlashAlerted) {
                    restartFlashAlerted = true;
                    playSound('alert');
                } else if (!shouldFlash) {
                    restartFlashAlerted = false;
                }

                if (timeCard) {
                    timeCard.className = 'round-card stage-lock';
                    timeCard.classList.toggle('countdown-critical', shouldFlash);
                }
                if (stageLabel) {
                    stageLabel.className = 'stage-label';
                    stageLabel.classList.add('lock');
                    stageLabel.textContent = isCritical ? t('stage.restartingSoon') : t('stage.restartLock');
                }
                if (timeCardHeading) {
                    timeCardHeading.textContent = t('heading.timeUntilRestart');
                }
                if (timeUntilNext) {
                    timeUntilNext.classList.toggle('countdown-critical-value', isCritical);
                    timeUntilNext.style.color = isCritical ? '#d32f2f' : '';
                    timeUntilNext.style.fontWeight = isCritical ? 'bold' : '';
                }

                const displayValue = remainingSeconds <= 60
                    ? `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`
                    : `${countdownH}:${countdownM}:${countdownS}`;
                document.getElementById('timeUntilNext').textContent = displayValue;

                if (isCritical) {
                    const wholeSecond = Math.floor(remainingSeconds);
                    if (wholeSecond !== restartCountdownLastSecond) {
                        restartCountdownLastSecond = wholeSecond;
                        playSound('countdown');
                    }
                }
            } else {
                startFlashAlerted = false;
                resumeFlashAlerted = false;
                restartFlashAlerted = false;
                const hasRunningStageCountdown = isRunning && currentIndex >= 0 && currentIndex < schedule.length - 1 && tournamentStartOffset !== null;
                if (hasRunningStageCountdown) {
                    timeCard?.classList.remove('countdown-critical');
                    if (timeCardHeading) {
                        timeCardHeading.textContent = t('heading.timeUntilNext');
                    }
                } else {
                    timeCard?.classList.remove('countdown-critical');
                    if (timeCardHeading) {
                        timeCardHeading.textContent = t('heading.timeUntilNext');
                    }
                    if (timeUntilNext) {
                        timeUntilNext.classList.remove('countdown-critical-value');
                        timeUntilNext.classList.remove('pause-countdown-critical-value');
                        timeUntilNext.style.color = '';
                        timeUntilNext.style.fontWeight = '';
                    }
                }
            }
            if (mode === 'realtime' && (waitingForRealtimeStart || scheduledResumeTimestamp !== null || scheduledRestartTimestamp !== null)) {
                persistRuntimeStateIfNeeded();
            }
            updateAudioLockBanner();
        }

        function persistRuntimeStateIfNeeded(force = false) {
            const now = Date.now();
            if (!force && now - lastRuntimeSaveTime < 250) {
                return;
            }
            lastRuntimeSaveTime = now;
            saveState();
        }

        function updateStatus(msg, temporary = false, durationMs = 7000) {
            const statusEl = document.getElementById('status');
            if (!statusEl) return;

            if (temporary) {
                previousStatusMessage = currentStatusMessage || previousStatusMessage;
            } else {
                previousStatusMessage = currentStatusMessage || previousStatusMessage;
                currentStatusMessage = msg;
            }

            if (statusMessageTimeout) {
                clearTimeout(statusMessageTimeout);
            }

            statusEl.textContent = msg;
            currentStatusMessage = msg;

            if (temporary) {
                statusMessageTimeout = setTimeout(() => {
                    statusEl.textContent = previousStatusMessage || currentStatusMessage;
                    currentStatusMessage = previousStatusMessage || currentStatusMessage;
                }, durationMs);
            }
        }

        function startTournament() {
            if (mode === 'realtime') {
                startRealtimeTournament();
                return;
            }

            const restartIndex = scheduledRestartRoundIndex;
            const restartRound = restartIndex !== null ? schedule[restartIndex] : null;
            const startTimeStr = document.getElementById('tournamentStartTime').value;
            const { hours, minutes } = parseTimeInputValue(startTimeStr);
            const startTimeMinutes = hours * 60 + minutes;

            const now = new Date();
            const nowMinutes = now.getHours() * 60 + now.getMinutes();
            const nowSeconds = now.getSeconds();
            const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();

            const offsetMinutes = restartRound
                ? (restartRound.startMinutes - nowMinutes) * 60 - nowSeconds
                : (startTimeMinutes - nowMinutes) * 60 - nowSeconds;
            tournamentBaseMidnightTimestamp = midnight;
            tournamentStartOffset = offsetMinutes * 1000;
            simulationBaseRealTime = now.getTime();

            isRunning = true;
            currentIndex = restartIndex ?? -1;
            hasAlerted = {};
            stageStartTime = now.getTime();
            currentStage = 'game';
            lastCountdownSecond = -1;
            pausedElapsedSeconds = 0;
            waitingForRealtimeStart = false;
            realtimeStartTimestamp = null;
            scheduleShiftStartIndex = null;
            scheduleShiftTargetTimestamp = null;
            resumeOnNextMinute = false;
            scheduledResumeTimestamp = null;
            scheduledRestartTimestamp = null;
            scheduledRestartRoundIndex = null;
            updateStatus(t('status.testRunning'), false);
            setToggleButtonLabel();
            setSettingsVisible(false);
            setControlsForMode();
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            saveState();
        }

        function pauseTournament() {
            const currentItem = getCurrentScheduleItem();
            if (!currentItem) {
                updateStatus(t('status.pauseUnavailable'));
                return;
            }
            if (mode === 'realtime' && !currentItem.isPause) {
                updateStatus(t('status.pauseUnavailable'));
                return;
            }
            if (currentIndex >= 0 && tournamentStartOffset !== null) {
                const currentTotalSeconds = getTournamentTotalSecondsNow();
                pausedElapsedSeconds = currentTotalSeconds - currentItem.startMinutes * 60;
                if (pausedElapsedSeconds < 0) pausedElapsedSeconds = 0;
            }
            isRunning = false;
            resumeOnNextMinute = false;
            scheduledResumeTimestamp = null;
            scheduledRestartTimestamp = null;
            scheduledRestartRoundIndex = null;
            if (mode === 'realtime') {
                updateStatus(t('status.pausedResumeHint'), false);
            } else {
                updateStatus(t('status.paused'), true);
            }
            setToggleButtonLabel();
            setControlsForMode();
            renderSchedule();
            saveState();
        }

        function clearRuntimeState() {
            isRunning = false;
            isFinished = false;
            tournamentStartOffset = null;
            tournamentBaseMidnightTimestamp = null;
            simulationBaseRealTime = null;
            currentIndex = -1;
            hasAlerted = {};
            currentStage = null;
            stageStartTime = null;
            pausedElapsedSeconds = 0;
            lastCountdownSecond = -1;
            startCountdownLastSecond = -1;
            restartCountdownLastSecond = -1;
            waitingForRealtimeStart = false;
            realtimeStartTimestamp = null;
            resumeOnNextMinute = false;
            scheduledResumeTimestamp = null;
            scheduledRestartTimestamp = null;
            scheduledRestartRoundIndex = null;
            scheduleShiftStartIndex = null;
            scheduleShiftTargetTimestamp = null;
            storedRuntimeState = null;
        }

        function resetTournament() {
            unlockAudioIfNeeded();
            clearRuntimeState();

            // Factory defaults for settings.
            applyDefaultSettingsToForm();

            speedMultiplier = DEFAULTS.speedMultiplier;
            mode = DEFAULTS.mode;

            const testBtn = document.getElementById('modeTestBtn');
            const realtimeBtn = document.getElementById('modeRealtimeBtn');
            if (testBtn) testBtn.classList.add('active');
            if (realtimeBtn) realtimeBtn.classList.remove('active');

            ensureFutureStartTimeOnReset();
            regenerateSchedule(false);

            updateStatus(t('status.reset'), true);
            setToggleButtonLabel();
            setSettingsVisible(false);
            setSpeedButtonLabel();
            
            // Force clear all stage classes and reset text content
            const teamsCard = document.getElementById('teamsCard');
            const nextRound = document.getElementById('nextRound');
            const currentCard = document.getElementById('currentCard');
            const timeCard = document.getElementById('timeCard');
            
            teamsCard.classList.remove('stage-game', 'stage-pause', 'stage-group-switch');
            nextRound.classList.remove('stage-game', 'stage-pause', 'stage-group-switch');
            currentCard.classList.remove('stage-game', 'stage-pause', 'stage-group-switch');
            timeCard.classList.remove('stage-game', 'stage-pause', 'stage-group-switch');
            
            // Reset text content
            document.getElementById('currentRound').textContent = '—';
            document.getElementById('teamsPlaying').textContent = '—';
            document.getElementById('timeUntilNext').textContent = '00:00';
            document.getElementById('stageLabel').textContent = '';
            
            // Reset headings
            document.querySelector('#currentCard h3').textContent = t('heading.currentRound');
            document.querySelector('#teamsCard h3').textContent = t('heading.teamsPlaying');
            resetTimeCardDisplay();
            
            renderSchedule();
            updateCurrentRound();
            updateTimer();
            updateDisplay();
            setControlsForMode();

            // Always clear persisted context after reset, even if regenerateSchedule saved defaults.
            localStorage.removeItem(STORAGE_KEY);
        }

        function nextRound() {
            unlockAudioIfNeeded();

            if (schedule.length === 0) return;

            if (currentIndex < 0) {
                currentIndex = getFirstPlayableRoundIndex();
            } else {
                let nextPlayableIndex = currentIndex;
                for (let i = currentIndex + 1; i < schedule.length; i++) {
                    const item = schedule[i];
                    if (item && !item.isPause && !item.isFinish) {
                        nextPlayableIndex = i;
                        break;
                    }
                }

                if (nextPlayableIndex === currentIndex) {
                    nextPlayableIndex = schedule.length - 1;
                }
                currentIndex = nextPlayableIndex;
            }

            hasAlerted = {};
            stageStartTime = new Date().getTime();
            const currentItem = schedule[currentIndex];
            currentStage = currentItem && currentItem.isPause ? 'pause' : 'game';
            lastCountdownSecond = -1;

            // Keep the manual jump stable while running by aligning tournament time to this row.
            if (isRunning && currentItem) {
                const now = new Date();
                const midnight = tournamentBaseMidnightTimestamp ?? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
                tournamentBaseMidnightTimestamp = midnight;
                tournamentStartOffset = midnight + currentItem.startMinutes * 60 * 1000 - now.getTime();
                simulationBaseRealTime = now.getTime();
            }

            renderSchedule();
            updateCurrentRound();
            playSound('start');
            saveState();
        }

        function playSound(type) {
            const volume = parseInt(document.getElementById('volumeControl').value) / 100;
            if (volume === 0) return;

            const audioContext = getOrCreateAudioContext();
            if (!audioContext) return;

            const emit = () => {
                try {
                    const oscillator = audioContext.createOscillator();
                    const gain = audioContext.createGain();

                    oscillator.connect(gain);
                    gain.connect(audioContext.destination);

                    gain.gain.setValueAtTime(volume, audioContext.currentTime);

                    if (type === 'alert') {
                        oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
                        oscillator.frequency.setValueAtTime(600, audioContext.currentTime + 0.1);
                        gain.gain.setValueAtTime(volume, audioContext.currentTime + 0.1);
                        gain.gain.linearRampToValueAtTime(0, audioContext.currentTime + 0.3);
                        oscillator.start(audioContext.currentTime);
                        oscillator.stop(audioContext.currentTime + 0.3);
                    } else if (type === 'start') {
                        oscillator.frequency.setValueAtTime(400, audioContext.currentTime);
                        gain.gain.linearRampToValueAtTime(0, audioContext.currentTime + 0.2);
                        oscillator.start(audioContext.currentTime);
                        oscillator.stop(audioContext.currentTime + 0.2);
                    } else if (type === 'countdown') {
                        // Higher pitched beep for final 10 seconds
                        oscillator.frequency.setValueAtTime(1200, audioContext.currentTime);
                        gain.gain.linearRampToValueAtTime(0, audioContext.currentTime + 0.08);
                        oscillator.start(audioContext.currentTime);
                        oscillator.stop(audioContext.currentTime + 0.08);
                    } else if (type === 'gong') {
                        // Short bell-like strike, similar to the old gong but smoother.
                        oscillator.type = 'triangle';
                        oscillator.frequency.setValueAtTime(880, audioContext.currentTime);
                        oscillator.frequency.exponentialRampToValueAtTime(660, audioContext.currentTime + 0.08);
                        oscillator.frequency.exponentialRampToValueAtTime(440, audioContext.currentTime + 0.32);

                        gain.gain.setValueAtTime(Math.min(1, volume * 1.1), audioContext.currentTime);
                        gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.45);

                        oscillator.start(audioContext.currentTime);
                        oscillator.stop(audioContext.currentTime + 0.45);
                    }
                } catch (e) {
                    console.log('Audio context error:', e);
                }
            };

            if (audioContext.state === 'running') {
                emit();
                return;
            }

            if (audioContext.state === 'suspended' || audioContext.state === 'interrupted') {
                pendingSoundType = type;
                audioContext.resume().then(() => {
                    if (audioContext.state === 'running') {
                        const soundToReplay = pendingSoundType || type;
                        pendingSoundType = null;
                        if (soundToReplay === type) {
                            emit();
                        } else {
                            playSound(soundToReplay);
                        }
                    }
                }).catch(() => {});
            }
        }

        function testSound() {
            unlockAudioIfNeeded();
            playSound('alert');
        }

        function toggleFullscreen() {
            const elem = document.documentElement;
            if (!document.fullscreenElement) {
                elem.requestFullscreen?.() || elem.webkitRequestFullscreen?.() || elem.msRequestFullscreen?.();
            } else {
                document.exitFullscreen?.() || document.webkitExitFullscreen?.() || document.msExitFullscreen?.();
            }
        }

        // Start the app
        init();
