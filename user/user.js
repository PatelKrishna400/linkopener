(function (global) {
    'use strict';

    const Shared = global.LinkOpenerShared;
    if (!Shared) return;

    Shared.initTelegramWebApp();
    Shared.initFirebase();

    const TOTAL_STEPS = 5;

    let adminData = Shared.loadAdminDataLocal();
    let userProgress = Shared.loadUserProgress();
    let userTasksPage = 1;
    let activeUnlockSession = null;
    let currentView = 'home';
    let isSubmittingStep = false;
    let hasAdminDataSynced = false;
    const activeAdTaskIds = new Set();

    function blurActiveInput() {
        const activeEl = global.document && global.document.activeElement;
        if (activeEl && typeof activeEl.blur === 'function' && /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName)) {
            activeEl.blur();
        }
    }

    function renderStarBannerUI() {
        const banner = adminData.starBanner || Shared.DEFAULT_STAR_BANNER;

        const homeBadge = document.getElementById('home-star-banner-badge');
        const homeTitle = document.getElementById('home-star-banner-title');
        const homeSubtitle = document.getElementById('home-star-banner-subtitle');
        const giftTitle = document.getElementById('tasks-gift-banner-title');
        const giftSubtitle = document.getElementById('tasks-gift-banner-subtitle');

        if (homeBadge) homeBadge.textContent = banner.badge;
        if (homeTitle) homeTitle.textContent = banner.title;
        if (homeSubtitle) homeSubtitle.textContent = banner.subtitle;
        if (giftTitle) giftTitle.textContent = banner.giftTitle;
        if (giftSubtitle) giftSubtitle.textContent = banner.giftSubtitle;
    }

    function updateBalancesUI() {
        Shared.updateHeaderBalances(userProgress);
        renderStarBannerUI();

        const tasksStars = document.getElementById('tasks-view-stars');
        const starGiftCounter = document.getElementById('star-gift-counter');
        const starGiftBar = document.getElementById('star-gift-bar');
        const milestoneLabel = document.getElementById('milestone-counter-label');
        const milestoneBar = document.getElementById('milestone-progress-bar');

        if (tasksStars) tasksStars.textContent = userProgress.stars;

        const starProgress = Math.min(userProgress.stars, 500);
        if (starGiftCounter) starGiftCounter.textContent = `${starProgress} / 500 ★`;
        if (starGiftBar) starGiftBar.style.width = `${(starProgress / 500) * 100}%`;

        const openProgress = Math.min(userProgress.milestoneOpens, 50);
        if (milestoneLabel) milestoneLabel.textContent = `${openProgress} / 50`;
        if (milestoneBar) milestoneBar.style.width = `${(openProgress / 50) * 100}%`;
    }

    function hideAllUserViews() {
        ['view-home', 'view-coin-tasks', 'view-unlock'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('hidden');
        });
    }

    function switchView(viewName) {
        hideAllUserViews();
        currentView = viewName;

        if (viewName === 'home') {
            const homeEl = document.getElementById('view-home');
            if (homeEl) homeEl.classList.remove('hidden');
            Shared.setTelegramBackButton(false, null);
            updateBalancesUI();
        } else if (viewName === 'coin-tasks') {
            const tasksEl = document.getElementById('view-coin-tasks');
            if (tasksEl) tasksEl.classList.remove('hidden');
            Shared.setTelegramBackButton(true, () => switchView('home'));
            updateBalancesUI();
            renderUserTasks();
        } else if (viewName === 'unlock') {
            const unlockEl = document.getElementById('view-unlock');
            if (unlockEl) unlockEl.classList.remove('hidden');
            Shared.setTelegramBackButton(true, cancelUnlockSession);
        }
    }

    function recordCodeOpenMilestone(linkId) {
        Shared.incrementLinkOpenCount(linkId);

        userProgress.milestoneOpens += 1;
        if (userProgress.milestoneOpens >= 50) {
            userProgress.milestoneOpens = 0;
            userProgress.coins += 1;
            Shared.showToast('Milestone Reached! +1 Free Coin Added!', 'success');
        }
        userProgress = Shared.saveUserProgress(userProgress);
        updateBalancesUI();
    }

    function findLinkByCode(rawCode) {
        const clean = (rawCode || '').trim().toLowerCase();
        if (!clean) return null;
        return adminData.links.find(l => (l.code || '').trim().toLowerCase() === clean) || null;
    }

    function shuffleArray(arr) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = copy[i];
            copy[i] = copy[j];
            copy[j] = tmp;
        }
        return copy;
    }

    const STEP_TYPE_META = {
        audio: {
            label: 'Audio',
            iconClass: 'fa-solid fa-headphones text-[11px]',
            getPool: () => Array.isArray(adminData.audioTasks) ? adminData.audioTasks : []
        },
        image: {
            label: 'Image',
            iconClass: 'fa-solid fa-image text-[11px]',
            getPool: () => Array.isArray(adminData.images)
                ? adminData.images.filter(item => item && item.url && item.code)
                : []
        },
        video: {
            label: 'Video',
            iconClass: 'fa-solid fa-video text-[11px]',
            getPool: () => Array.isArray(adminData.videoTasks) ? adminData.videoTasks : []
        },
        ads: {
            label: 'Ad',
            iconClass: 'fa-solid fa-rectangle-ad text-[11px]',
            getPool: () => []
        }
    };

    function resolveLinkStepType(linkObj) {
        const rawType = linkObj && typeof linkObj.stepType === 'string'
            ? linkObj.stepType.trim().toLowerCase()
            : '';
        return STEP_TYPE_META[rawType] ? rawType : 'audio';
    }

    function pickStepTasksForType(stepType, count = 3) {
        const meta = STEP_TYPE_META[stepType] || STEP_TYPE_META.audio;
        const pool = meta.getPool();
        if (pool.length === 0) return [];
        const shuffled = shuffleArray(pool);
        const picked = [];
        for (let i = 0; i < count; i++) {
            picked.push(shuffled[i % shuffled.length]);
        }
        return picked;
    }

    function getCurrentStepTask() {
        if (!activeUnlockSession || !Array.isArray(activeUnlockSession.stepTasks)) return null;
        return activeUnlockSession.stepTasks[activeUnlockSession.currentStep - 2] || null;
    }

    function startNormalUnlock() {
        if (isSubmittingStep) return;
        blurActiveInput();

        const input = document.getElementById('code-input');
        const rawCode = input ? input.value.trim() : '';
        if (!rawCode) {
            Shared.showToast('Please paste an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(rawCode);
        if (!linkObj) {
            if (adminData.links.length === 0 && !hasAdminDataSynced) {
                Shared.showToast('Syncing links from database, please try again...', 'info');
            } else {
                Shared.showToast('Invalid code! Check your code or Admin panel', 'error');
            }
            return;
        }

        const stepType = resolveLinkStepType(linkObj);
        const stepMeta = STEP_TYPE_META[stepType];
        const stepTasks = stepType === 'ads'
            ? [
                { id: 'monetag_step_2', type: 'ads' },
                { id: 'monetag_step_3', type: 'ads' },
                { id: 'monetag_step_4', type: 'ads' }
            ]
            : pickStepTasksForType(stepType, 3);
        if (stepTasks.length === 0) {
            Shared.showToast(`No ${stepMeta.label} tasks configured in Admin!`, 'error');
            return;
        }

        const watchAdsBtn = document.getElementById('btn-watch-ads');
        const originalBtnHtml = watchAdsBtn ? watchAdsBtn.innerHTML : '';
        isSubmittingStep = true;
        if (watchAdsBtn) {
            watchAdsBtn.disabled = true;
            watchAdsBtn.classList.add('opacity-60', 'cursor-not-allowed');
            watchAdsBtn.innerHTML = '<span class="text-[11px] font-extrabold text-white">Loading Ad...</span>';
        }

        Shared.triggerRewardedAd(() => {
            const successCard = document.getElementById('unlock-success-card');
            if (successCard) successCard.classList.add('hidden');

            activeUnlockSession = {
                linkObj,
                stepType,
                currentStep: 2,
                totalSteps: TOTAL_STEPS,
                stepTasks,
                openedSteps: {},
                isCompleted: false
            };

            switchView('unlock');
            renderUnlockStep();
            Shared.showToast('Ad watched! Complete Step 2 to continue.', 'success');
        }).finally(() => {
            isSubmittingStep = false;
            if (watchAdsBtn) {
                watchAdsBtn.disabled = false;
                watchAdsBtn.classList.remove('opacity-60', 'cursor-not-allowed');
                watchAdsBtn.innerHTML = originalBtnHtml;
            }
        });
    }

    function startCoinUnlock() {
        if (isSubmittingStep) return;
        blurActiveInput();

        const input = document.getElementById('code-input');
        const rawCode = input ? input.value.trim() : '';
        if (!rawCode) {
            Shared.showToast('Please paste an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(rawCode);
        if (!linkObj) {
            if (adminData.links.length === 0 && !hasAdminDataSynced) {
                Shared.showToast('Syncing links from database, please try again...', 'info');
            } else {
                Shared.showToast('Invalid code! Check your code or Admin panel', 'error');
            }
            return;
        }
        if (userProgress.coins < 1) {
            Shared.showToast('Not enough coins! Earn 500 Stars for 10 Coins', 'error');
            return;
        }

        userProgress.coins -= 1;
        recordCodeOpenMilestone(linkObj.id);

        isSubmittingStep = false;
        activeUnlockSession = {
            linkObj,
            stepType: resolveLinkStepType(linkObj),
            currentStep: TOTAL_STEPS,
            totalSteps: TOTAL_STEPS,
            stepTasks: [],
            openedSteps: {},
            isCompleted: true
        };

        switchView('unlock');
        completeUnlockFlow();
        Shared.showToast('Unlocked Ad-Free using 1 Coin!', 'success');
    }

    function renderUnlockStep() {
        if (!activeUnlockSession) return;
        const { linkObj, stepType, currentStep, totalSteps, openedSteps } = activeUnlockSession;
        const stepMeta = STEP_TYPE_META[stepType] || STEP_TYPE_META.audio;

        const stepCard = document.getElementById('unlock-step-card');
        if (stepCard) stepCard.classList.remove('hidden');

        document.getElementById('unlock-code-badge').textContent = linkObj.code;
        document.getElementById('unlock-step-counter').textContent = `Step ${currentStep} / ${totalSteps}`;
        document.getElementById('unlock-step-title').textContent = `Step ${currentStep} • ${stepMeta.label} Verification`;
        document.getElementById('unlock-step-pill').textContent = `${stepMeta.label} ${currentStep - 1} / 3`;
        document.getElementById('unlock-step-progress').style.width = `${(currentStep / totalSteps) * 100}%`;

        const openBtn = document.getElementById('btn-audio-open');
        if (openBtn) {
            openBtn.innerHTML = `<i class="${stepMeta.iconClass}"></i><span>Open ${stepMeta.label}</span>`;
        }

        const audioInput = document.getElementById('audio-code-input');
        if (audioInput) {
            audioInput.value = '';
            audioInput.placeholder = `PASTE ${stepMeta.label.toUpperCase()} CODE`;
        }

        const isOpened = Boolean(openedSteps && openedSteps[currentStep]);
        const verifyBox = document.getElementById('audio-verify-box');
        if (verifyBox) {
            verifyBox.classList.toggle('hidden', !isOpened);
        }

        const hintEl = document.getElementById('audio-step-hint');
        if (hintEl) {
            hintEl.textContent = isOpened
                ? 'Paste code and tap Verify'
                : `Open ${stepMeta.label.toLowerCase()} to unlock verify`;
        }

        const noticeEl = document.getElementById('unlock-step-notice');
        if (noticeEl) {
            if (stepType === 'ads') {
                noticeEl.innerHTML = currentStep === 4
                    ? 'Tap <strong class="text-green-700">Open Ad</strong> to watch the Monetag rewarded ad and unlock Step 5.'
                    : 'Tap <strong class="text-green-700">Open Ad</strong> to watch the Monetag rewarded ad and continue.';
            } else {
                noticeEl.innerHTML = currentStep === 4
                    ? `Tap <strong class="text-green-700">Open ${stepMeta.label}</strong>, paste the code, and tap <strong class="text-green-700">Verify</strong>. A rewarded ad will run to unlock Step 5.`
                    : `Tap <strong class="text-green-700">Open ${stepMeta.label}</strong> to open the ${stepMeta.label.toLowerCase()} link, then paste the code and tap <strong class="text-green-700">Verify</strong>.`;
            }
        }
        if (hintEl && stepType === 'ads') {
            hintEl.textContent = 'Watch Monetag ad (no code needed)';
        }
    }

    function handleOpenAudioTask() {
        if (!activeUnlockSession || activeUnlockSession.isCompleted || isSubmittingStep) return;
        if (activeUnlockSession.stepType === 'ads') {
            isSubmittingStep = true;
            const openBtn = document.getElementById('btn-audio-open');
            const origHtml = openBtn ? openBtn.innerHTML : '';
            if (openBtn) {
                openBtn.disabled = true;
                openBtn.classList.add('opacity-60', 'cursor-not-allowed');
                openBtn.innerHTML = '<span class="text-[11px] font-extrabold text-white">Loading Ad...</span>';
            }
            Shared.triggerRewardedAd(() => {
                if (!activeUnlockSession || activeUnlockSession.isCompleted) return;
                if (activeUnlockSession.currentStep < 4) {
                    activeUnlockSession.currentStep += 1;
                    renderUnlockStep();
                    Shared.showToast(`Step ${activeUnlockSession.currentStep} unlocked!`, 'success');
                } else {
                    recordCodeOpenMilestone(activeUnlockSession.linkObj.id);
                    completeUnlockFlow();
                    Shared.showToast('All 5 steps completed! Link unlocked!', 'success');
                }
            }).finally(() => {
                isSubmittingStep = false;
                if (openBtn) {
                    openBtn.disabled = false;
                    openBtn.classList.remove('opacity-60', 'cursor-not-allowed');
                    openBtn.innerHTML = origHtml;
                }
            });
            return;
        }
        const stepMeta = STEP_TYPE_META[activeUnlockSession.stepType] || STEP_TYPE_META.audio;
        const stepTask = getCurrentStepTask();
        if (!stepTask) {
            Shared.showToast(`${stepMeta.label} task not found!`, 'error');
            return;
        }

        if (!Shared.openExternalUrl(stepTask.url)) {
            Shared.showToast(`Invalid ${stepMeta.label.toLowerCase()} link URL`, 'error');
            return;
        }
        activeUnlockSession.openedSteps[activeUnlockSession.currentStep] = true;

        const verifyBox = document.getElementById('audio-verify-box');
        if (verifyBox) verifyBox.classList.remove('hidden');

        const hintEl = document.getElementById('audio-step-hint');
        if (hintEl) hintEl.textContent = 'Paste code and tap Verify';
    }

    function handleVerifyAudioStep() {
        if (!activeUnlockSession || activeUnlockSession.isCompleted || isSubmittingStep) {
            return;
        }
        blurActiveInput();
        const stepMeta = STEP_TYPE_META[activeUnlockSession.stepType] || STEP_TYPE_META.audio;
        const stepTask = getCurrentStepTask();
        if (!stepTask) {
            Shared.showToast(`${stepMeta.label} task not found!`, 'error');
            return;
        }

        const audioInput = document.getElementById('audio-code-input');
        const entered = audioInput ? audioInput.value.trim().toLowerCase() : '';
        if (!entered) {
            Shared.showToast(`Please paste the ${stepMeta.label.toLowerCase()} verification code`, 'error');
            return;
        }
        if (entered !== (stepTask.code || '').trim().toLowerCase()) {
            Shared.showToast(`Incorrect code! Open ${stepMeta.label} to get the correct code`, 'error');
            return;
        }

        const st = activeUnlockSession.stepType || 'audio';
        if (st === 'audio') Shared.trackAnalyticsEvent('audioCompleted', 1);
        else if (st === 'video') Shared.trackAnalyticsEvent('videoCompleted', 1);
        else if (st === 'image') Shared.trackAnalyticsEvent('imageCompleted', 1);
        else if (st === 'ads') Shared.trackAnalyticsEvent('adsWatched', 1);

        if (activeUnlockSession.currentStep < 4) {
            activeUnlockSession.currentStep += 1;
            renderUnlockStep();
            Shared.showToast(`Step ${activeUnlockSession.currentStep} unlocked!`, 'success');
            return;
        }

        // Step 4 verified -> watch Rewarded Ad -> unlock Step 5 (Open Link)
        const verifyBtn = document.getElementById('btn-audio-verify');
        const originalBtnHtml = verifyBtn ? verifyBtn.innerHTML : '';
        isSubmittingStep = true;
        if (verifyBtn) {
            verifyBtn.disabled = true;
            verifyBtn.classList.add('opacity-60', 'cursor-not-allowed');
            verifyBtn.textContent = 'Loading Ad...';
        }

        Shared.triggerRewardedAd(() => {
            if (!activeUnlockSession || activeUnlockSession.isCompleted) return;
            recordCodeOpenMilestone(activeUnlockSession.linkObj.id);
            completeUnlockFlow();
            Shared.showToast('All 5 steps completed! Link unlocked!', 'success');
        }).finally(() => {
            isSubmittingStep = false;
            if (verifyBtn) {
                verifyBtn.disabled = false;
                verifyBtn.classList.remove('opacity-60', 'cursor-not-allowed');
                verifyBtn.innerHTML = originalBtnHtml;
            }
        });
    }

    function completeUnlockFlow() {
        if (!activeUnlockSession) return;
        activeUnlockSession.isCompleted = true;

        document.getElementById('unlock-code-badge').textContent = activeUnlockSession.linkObj.code;
        document.getElementById('unlock-step-counter').textContent = `Step ${TOTAL_STEPS} / ${TOTAL_STEPS}`;
        document.getElementById('unlock-step-progress').style.width = '100%';

        const stepCard = document.getElementById('unlock-step-card');
        if (stepCard) stepCard.classList.add('hidden');

        const urlDisplay = document.getElementById('unlocked-url-display');
        if (urlDisplay) urlDisplay.textContent = activeUnlockSession.linkObj.url || '';

        const successCard = document.getElementById('unlock-success-card');
        if (successCard) successCard.classList.remove('hidden');
    }

    function cancelUnlockSession() {
        isSubmittingStep = false;
        activeUnlockSession = null;
        switchView('home');
    }

    function openUnlockedUrl() {
        if (!activeUnlockSession || !activeUnlockSession.linkObj) return;
        if (!Shared.openExternalUrl(activeUnlockSession.linkObj.url)) {
            Shared.showToast('Invalid destination URL', 'error');
        }
    }

    function renderUserTasks() {
        const container = document.getElementById('user-tasks-list');
        const paginationEl = document.getElementById('user-tasks-pagination');
        if (!container || !paginationEl) return;

        container.innerHTML = '';
        paginationEl.innerHTML = '';

        if (adminData.tasks.length === 0) {
            container.innerHTML = `
                <div class="glass-card rounded-xl p-3 text-center text-xs font-bold text-slate-500">
                    No Star Tasks available right now. Check back soon!
                </div>
            `;
            return;
        }

        const totalPages = Math.max(1, Math.ceil(adminData.tasks.length / Shared.ITEMS_PER_PAGE));
        if (userTasksPage > totalPages) userTasksPage = totalPages;
        const startIdx = (userTasksPage - 1) * Shared.ITEMS_PER_PAGE;
        const pageItems = adminData.tasks.slice(startIdx, startIdx + Shared.ITEMS_PER_PAGE);

        const watchedSet = new Set(userProgress.adWatchedTaskIds || []);
        const completedSet = new Set(userProgress.completedTaskIds || []);

        pageItems.forEach(task => {
            const card = document.createElement('div');
            card.className = 'glass-card rounded-xl p-2.5 space-y-1.5';

            const isCompleted = completedSet.has(task.id);
            const isAdWatched = watchedSet.has(task.id);

            let actionHTML = '';
            if (isCompleted) {
                actionHTML = `
                    <div class="w-full py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 text-[11px] font-extrabold text-center">
                        <i class="fa-solid fa-circle-check mr-1"></i> Completed (+50 ★)
                    </div>
                `;
            } else if (!isAdWatched) {
                actionHTML = `
                    <button type="button" data-task-action="watch-ad" data-task-id="${Shared.escapeHtml(task.id)}" class="glass-btn glass-btn-green bg-green-600 bg-gradient-to-br from-green-500 to-green-700 text-white w-full py-1.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-play text-emerald-100 text-[10px]"></i>
                        Watch Ad to Unlock Task
                    </button>
                `;
            } else {
                const safeId = Shared.escapeHtml(task.id);
                actionHTML = `
                    <div class="flex gap-1.5">
                        <button type="button" data-task-action="open" data-task-id="${safeId}" class="glass-btn glass-btn-green bg-green-600 bg-gradient-to-br from-green-500 to-green-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1">
                            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                            Open
                        </button>
                        <input type="text" data-task-input="${safeId}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Enter Code" class="glass-input flex-1 min-w-0 rounded-lg px-2 py-1.5 text-base font-extrabold text-slate-900 placeholder:text-xs placeholder:text-slate-400 outline-none" />
                        <button type="button" data-task-action="verify" data-task-id="${safeId}" class="glass-btn glass-btn-green bg-green-600 bg-gradient-to-br from-green-500 to-green-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold">
                            Verify
                        </button>
                    </div>
                `;
            }

            card.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <h4 class="text-xs font-extrabold text-slate-900 truncate">${Shared.escapeHtml(task.title)}</h4>
                    <span class="px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-700 text-[10px] font-extrabold shrink-0">+50 ★</span>
                </div>
                ${actionHTML}
            `;
            container.appendChild(card);
        });

        Shared.renderPaginationControls(paginationEl, adminData.tasks.length, userTasksPage, (newPage) => {
            userTasksPage = newPage;
            renderUserTasks();
        });
    }

    function unlockTaskWithAd(taskId, btnEl) {
        if (activeAdTaskIds.has(taskId)) return;
        const task = adminData.tasks.find(t => t.id === taskId);
        if (!task) return;

        activeAdTaskIds.add(taskId);
        const origHtml = btnEl ? btnEl.innerHTML : '';
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.classList.add('opacity-60', 'cursor-not-allowed');
            btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i><span>Loading Ad...</span>';
        }
        Shared.triggerRewardedAd(() => {
            if (!userProgress.adWatchedTaskIds.includes(taskId)) {
                userProgress.adWatchedTaskIds.push(taskId);
            }
            userProgress = Shared.saveUserProgress(userProgress);
            renderUserTasks();
            Shared.showToast('Ad watched! Now click Open & verify code', 'success');
        }).finally(() => {
            activeAdTaskIds.delete(taskId);
            if (btnEl && btnEl.isConnected) {
                btnEl.disabled = false;
                btnEl.classList.remove('opacity-60', 'cursor-not-allowed');
                btnEl.innerHTML = origHtml;
            }
        });
    }

    function openTaskUrl(taskId) {
        const task = adminData.tasks.find(t => t.id === taskId);
        if (!task) return;
        if (!Shared.openExternalUrl(task.url)) {
            Shared.showToast('Invalid task link URL', 'error');
        }
    }

    function verifyTaskCode(taskId, inputEl) {
        const task = adminData.tasks.find(t => t.id === taskId);
        if (!task) return;
        if ((userProgress.completedTaskIds || []).includes(taskId)) return;
        blurActiveInput();

        const entered = inputEl ? inputEl.value.trim().toLowerCase() : '';
        if (!entered) {
            Shared.showToast('Please enter the verification code', 'error');
            return;
        }
        if (entered !== (task.code || '').trim().toLowerCase()) {
            Shared.showToast('Incorrect code! Open the task link to get code', 'error');
            return;
        }

        if (!userProgress.completedTaskIds.includes(taskId)) {
            userProgress.completedTaskIds.push(taskId);
            Shared.trackAnalyticsEvent('starCompleted', 1);
        }
        userProgress.stars += 50;

        if (userProgress.stars >= 500) {
            const convertedSets = Math.floor(userProgress.stars / 500);
            userProgress.stars = userProgress.stars % 500;
            userProgress.coins += convertedSets * 10;
            Shared.showToast(`500 Stars Converted! +${convertedSets * 10} Coins Earned!`, 'success');
        } else {
            Shared.showToast('+50 Stars Earned!', 'success');
        }

        userProgress = Shared.saveUserProgress(userProgress);
        updateBalancesUI();
        renderUserTasks();
    }

    function applyPastedCodeToInput(inputId, rawText) {
        const inputEl = document.getElementById(inputId);
        const clean = typeof rawText === 'string' ? rawText.trim() : '';
        if (!clean) {
            Shared.showToast('Clipboard is empty! Copy a code first', 'error');
            return false;
        }
        if (inputEl) {
            inputEl.value = clean;
            inputEl.focus();
        }
        Shared.showToast(`Code pasted: ${clean}`, 'success');
        return true;
    }

    async function readBrowserClipboardIntoInput(inputId) {
        try {
            if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.readText === 'function') {
                const clipText = await global.navigator.clipboard.readText();
                applyPastedCodeToInput(inputId, clipText);
                return true;
            }
        } catch (err) {
            // Fall through to keyboard paste prompt
        }

        const inputEl = document.getElementById(inputId);
        if (inputEl) inputEl.focus();
        Shared.showToast('Tap & hold box to paste with keyboard', 'info');
        return false;
    }

    async function readClipboardIntoInput(inputId) {
        const tg = global.Telegram && global.Telegram.WebApp ? global.Telegram.WebApp : null;
        if (tg && typeof tg.readTextFromClipboard === 'function' && tg.platform && tg.platform !== 'unknown') {
            try {
                let handled = false;
                tg.readTextFromClipboard(text => {
                    handled = true;
                    if (typeof text === 'string' && text.trim()) {
                        applyPastedCodeToInput(inputId, text);
                    } else {
                        readBrowserClipboardIntoInput(inputId);
                    }
                });
                setTimeout(() => {
                    if (!handled) readBrowserClipboardIntoInput(inputId);
                }, 400);
                return;
            } catch (err) {
                // Fall back to browser Clipboard API
            }
        }

        await readBrowserClipboardIntoInput(inputId);
    }

    function bindEvents() {
        const brandHomeBtn = document.getElementById('brand-home-btn');
        const codeInput = document.getElementById('code-input');
        const pasteCodeBtn = document.getElementById('btn-paste-code');
        const watchAdsBtn = document.getElementById('btn-watch-ads');
        const coinUnlockBtn = document.getElementById('btn-coin-unlock');
        const openCoinTasksBtn = document.getElementById('btn-open-coin-tasks');
        const tasksBackBtn = document.getElementById('btn-tasks-back');
        const cancelUnlockBtn = document.getElementById('btn-cancel-unlock');
        const audioOpenBtn = document.getElementById('btn-audio-open');
        const audioCodeInput = document.getElementById('audio-code-input');
        const audioPasteBtn = document.getElementById('btn-audio-paste');
        const audioVerifyBtn = document.getElementById('btn-audio-verify');
        const openUnlockedBtn = document.getElementById('btn-open-unlocked');
        const tasksList = document.getElementById('user-tasks-list');

        if (brandHomeBtn) {
            brandHomeBtn.addEventListener('click', () => {
                if (currentView === 'unlock') cancelUnlockSession();
                else switchView('home');
            });
        }
        if (pasteCodeBtn) pasteCodeBtn.addEventListener('click', () => readClipboardIntoInput('code-input'));
        if (watchAdsBtn) watchAdsBtn.addEventListener('click', startNormalUnlock);
        if (coinUnlockBtn) coinUnlockBtn.addEventListener('click', startCoinUnlock);

        if (codeInput) {
            codeInput.addEventListener('paste', () => {
                setTimeout(() => {
                    codeInput.value = codeInput.value.trim();
                }, 0);
            });
            codeInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    codeInput.blur();
                }
            });
        }

        if (openCoinTasksBtn) {
            openCoinTasksBtn.addEventListener('click', () => switchView('coin-tasks'));
            openCoinTasksBtn.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    switchView('coin-tasks');
                }
            });
        }

        if (tasksBackBtn) tasksBackBtn.addEventListener('click', () => switchView('home'));
        if (cancelUnlockBtn) cancelUnlockBtn.addEventListener('click', cancelUnlockSession);

        if (audioOpenBtn) audioOpenBtn.addEventListener('click', handleOpenAudioTask);
        if (audioPasteBtn) audioPasteBtn.addEventListener('click', () => readClipboardIntoInput('audio-code-input'));
        if (audioVerifyBtn) audioVerifyBtn.addEventListener('click', handleVerifyAudioStep);
        if (audioCodeInput) {
            audioCodeInput.addEventListener('paste', () => {
                setTimeout(() => {
                    audioCodeInput.value = audioCodeInput.value.trim();
                }, 0);
            });
            audioCodeInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    handleVerifyAudioStep();
                }
            });
        }

        if (openUnlockedBtn) openUnlockedBtn.addEventListener('click', openUnlockedUrl);

        if (tasksList) {
            tasksList.addEventListener('click', (event) => {
                const actionBtn = event.target.closest('[data-task-action]');
                if (!actionBtn) return;

                const action = actionBtn.getAttribute('data-task-action');
                const taskId = actionBtn.getAttribute('data-task-id');
                if (!taskId) return;

                if (action === 'watch-ad') {
                    unlockTaskWithAd(taskId, actionBtn);
                } else if (action === 'open') {
                    openTaskUrl(taskId);
                } else if (action === 'verify') {
                    const inputEl = actionBtn.parentElement
                        ? actionBtn.parentElement.querySelector('[data-task-input]')
                        : null;
                    verifyTaskCode(taskId, inputEl);
                }
            });

            tasksList.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter') return;
                const inputEl = event.target.closest('[data-task-input]');
                if (!inputEl) return;
                event.preventDefault();
                const taskId = inputEl.getAttribute('data-task-input');
                if (taskId) verifyTaskCode(taskId, inputEl);
            });
        }
    }

    global.addEventListener('storage', (event) => {
        if (event.key === Shared.STORAGE_KEY) {
            adminData = Shared.loadAdminDataLocal();
            renderStarBannerUI();
            if (currentView === 'coin-tasks') renderUserTasks();
        }
        if (event.key === Shared.USER_PROGRESS_KEY) {
            userProgress = Shared.loadUserProgress();
            updateBalancesUI();
            if (currentView === 'coin-tasks') renderUserTasks();
        }
    });

    global.addEventListener('DOMContentLoaded', () => {
        bindEvents();
        updateBalancesUI();
        switchView('home');

        Shared.syncUserProgressFromFirebase((syncedProgress) => {
            userProgress = syncedProgress;
            updateBalancesUI();
            if (currentView === 'coin-tasks') renderUserTasks();
        });

        Shared.subscribeAdminData((nextData) => {
            hasAdminDataSynced = true;
            const tasksChanged = JSON.stringify(adminData.tasks) !== JSON.stringify(nextData.tasks);
            adminData = nextData;
            renderStarBannerUI();
            if (currentView === 'coin-tasks' && tasksChanged) {
                renderUserTasks();
            }
        });
    });
})(window);
