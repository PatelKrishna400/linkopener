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
    const activeAdTaskIds = new Set();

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

    function openAdminPortal() {
        global.location.href = '../admin/index.html';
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

    // Random 14-Character Maths MCQ Generator (5 x 2-digit numbers + 4 ops: +, -, *, /)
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

    function evaluateMathParts(nums, ops) {
        const values = [nums[0]];
        const addOps = [];

        for (let i = 0; i < ops.length; i++) {
            const op = ops[i];
            const nextVal = nums[i + 1];
            if (op === '*') {
                values[values.length - 1] = values[values.length - 1] * nextVal;
            } else if (op === '/') {
                values[values.length - 1] = values[values.length - 1] / nextVal;
            } else {
                addOps.push(op);
                values.push(nextVal);
            }
        }

        let total = values[0];
        for (let j = 0; j < addOps.length; j++) {
            total = addOps[j] === '+' ? total + values[j + 1] : total - values[j + 1];
        }
        return total;
    }

    function formatMathAnswer(val) {
        const rounded = Math.round(val * 100) / 100;
        if (Object.is(rounded, -0)) return '0';
        return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
    }

    function generateMathMcqQuestion() {
        const ops = shuffleArray(['+', '-', '*', '/']);
        const nums = [];
        for (let i = 0; i < 5; i++) {
            const prevOp = i > 0 ? ops[i - 1] : null;
            const min = prevOp === '/' ? 2 : 1;
            const val = min + Math.floor(Math.random() * (99 - min + 1));
            nums.push(val);
        }

        const parts = nums.map(n => String(n).padStart(2, '0'));
        const expr = `${parts[0]}${ops[0]}${parts[1]}${ops[1]}${parts[2]}${ops[2]}${parts[3]}${ops[3]}${parts[4]}`;
        const rawAnswer = evaluateMathParts(nums, ops);
        const roundedCorrect = Math.round(rawAnswer * 100) / 100;
        const correctLabel = formatMathAnswer(roundedCorrect);
        const isInt = Number.isInteger(roundedCorrect);

        const offsets = isInt
            ? shuffleArray([-3, -2, -1, 1, 2, 3, -5, 5, -4, 4, -7, 7])
            : shuffleArray([-1.5, -0.75, -0.35, 0.35, 0.75, 1.5, -2.25, 2.25, -1.1, 1.1, -0.5, 0.5]);

        const usedLabels = new Set([correctLabel]);
        const options = [{
            label: correctLabel,
            isCorrect: true,
            adUrl: Shared.getRandomAdLink()
        }];

        for (let i = 0; i < offsets.length && options.length < 4; i++) {
            const candidateVal = roundedCorrect + offsets[i];
            const candidateLabel = isInt
                ? String(Math.round(candidateVal))
                : formatMathAnswer(candidateVal);
            if (!usedLabels.has(candidateLabel)) {
                usedLabels.add(candidateLabel);
                options.push({
                    label: candidateLabel,
                    isCorrect: false,
                    adUrl: Shared.getRandomAdLink()
                });
            }
        }

        let fallbackOffset = 1;
        while (options.length < 4) {
            const candidateLabel = isInt
                ? String(roundedCorrect + fallbackOffset)
                : formatMathAnswer(roundedCorrect + fallbackOffset * 0.45);
            if (!usedLabels.has(candidateLabel)) {
                usedLabels.add(candidateLabel);
                options.push({
                    label: candidateLabel,
                    isCorrect: false,
                    adUrl: Shared.getRandomAdLink()
                });
            }
            fallbackOffset += 1;
        }

        return {
            expr,
            options: shuffleArray(options)
        };
    }

    function startNormalUnlock() {
        const input = document.getElementById('code-input');
        const rawCode = input ? input.value.trim() : '';
        if (!rawCode) {
            Shared.showToast('Please paste an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(rawCode);
        if (!linkObj) {
            Shared.showToast('Invalid code! Check your code or Admin panel', 'error');
            return;
        }

        const successCard = document.getElementById('unlock-success-card');
        if (successCard) successCard.classList.add('hidden');

        isSubmittingStep = false;
        activeUnlockSession = {
            linkObj,
            currentStep: 1,
            totalSteps: TOTAL_STEPS,
            selectedOptionIdx: null,
            question: generateMathMcqQuestion(),
            isCompleted: false
        };

        switchView('unlock');
        renderUnlockStep();
    }

    function startCoinUnlock() {
        const input = document.getElementById('code-input');
        const rawCode = input ? input.value.trim() : '';
        if (!rawCode) {
            Shared.showToast('Please paste an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(rawCode);
        if (!linkObj) {
            Shared.showToast('Invalid code! Check your code or Admin panel', 'error');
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
            currentStep: TOTAL_STEPS,
            totalSteps: TOTAL_STEPS,
            selectedOptionIdx: null,
            question: null,
            isCompleted: false
        };

        switchView('unlock');
        completeUnlockFlow();
        Shared.showToast('Unlocked Ad-Free using 1 Coin!', 'success');
    }

    function renderMcqOptions() {
        if (!activeUnlockSession || !activeUnlockSession.question) return;
        const grid = document.getElementById('mcq-options-grid');
        if (!grid) return;

        grid.innerHTML = '';
        const letters = ['A', 'B', 'C', 'D'];
        activeUnlockSession.question.options.forEach((opt, idx) => {
            const isSelected = activeUnlockSession.selectedOptionIdx === idx;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-mcq-idx', String(idx));
            btn.className = isSelected
                ? 'mcq-option-btn is-selected glass-btn glass-btn-green bg-green-600 text-white rounded-lg py-2 px-2.5 text-xs font-extrabold flex items-center justify-between gap-1.5'
                : 'mcq-option-btn glass-btn glass-btn-tint-green bg-emerald-100 text-green-800 border border-green-300 rounded-lg py-2 px-2.5 text-xs font-extrabold flex items-center justify-between gap-1.5';
            btn.innerHTML = `
                <span class="px-1.5 py-0.5 rounded bg-black/10 text-[10px] font-black">${letters[idx]}</span>
                <span class="truncate font-mono">${Shared.escapeHtml(opt.label)}</span>
            `;
            grid.appendChild(btn);
        });
    }

    function renderUnlockStep() {
        if (!activeUnlockSession) return;
        const { linkObj, currentStep, totalSteps, question } = activeUnlockSession;

        const stepCard = document.getElementById('unlock-step-card');
        if (stepCard) stepCard.classList.remove('hidden');

        document.getElementById('unlock-code-badge').textContent = linkObj.code;
        document.getElementById('unlock-step-counter').textContent = `Step ${currentStep} / ${totalSteps}`;
        document.getElementById('unlock-step-title').textContent = `Step ${currentStep} • Maths Verification`;
        document.getElementById('unlock-step-pill').textContent = `${question.expr.length}-Char MCQ`;
        document.getElementById('unlock-step-progress').style.width = `${(currentStep / totalSteps) * 100}%`;
        document.getElementById('math-question-expr').textContent = `${question.expr} = ?`;

        renderMcqOptions();
    }

    function handleSelectMcqOption(idx) {
        if (!activeUnlockSession || !activeUnlockSession.question) return;
        const opt = activeUnlockSession.question.options[idx];
        if (!opt) return;

        activeUnlockSession.selectedOptionIdx = idx;
        renderMcqOptions();

        // All 4 MCQ options open a random uplcm.com ad link when clicked
        Shared.openExternalUrl(opt.adUrl || Shared.getRandomAdLink());
    }

    function handleSubmitUnlockStep() {
        if (!activeUnlockSession || activeUnlockSession.isCompleted || !activeUnlockSession.question || isSubmittingStep) {
            return;
        }
        const idx = activeUnlockSession.selectedOptionIdx;

        if (idx === null || idx === undefined) {
            Shared.showToast('Please select an MCQ option first!', 'error');
            return;
        }

        const chosen = activeUnlockSession.question.options[idx];
        const isCorrectAnswer = Boolean(chosen && chosen.isCorrect);

        // Correct answer -> submit directly to next step (no ad link, no wrong-answer ad)
        if (isCorrectAnswer) {
            if (activeUnlockSession.currentStep < activeUnlockSession.totalSteps) {
                activeUnlockSession.currentStep += 1;
                activeUnlockSession.selectedOptionIdx = null;
                activeUnlockSession.question = generateMathMcqQuestion();
                renderUnlockStep();
                Shared.showToast(`Step ${activeUnlockSession.currentStep} unlocked!`, 'success');
            } else {
                recordCodeOpenMilestone(activeUnlockSession.linkObj.id);
                completeUnlockFlow();
                Shared.showToast('All 5 steps completed! Link unlocked!', 'success');
            }
            return;
        }

        // Wrong answer -> only run Rewarded Interstitial Ad (show_12450494), no link opened on Submit
        const submitBtn = document.getElementById('next-step-btn');
        isSubmittingStep = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-60', 'cursor-not-allowed');
            submitBtn.textContent = 'Loading Ad...';
        }

        Shared.triggerRewardedAd(() => {
            if (!activeUnlockSession || activeUnlockSession.isCompleted) return;
            Shared.showToast('Wrong answer! Select the nearest correct option.', 'error');
        }).finally(() => {
            isSubmittingStep = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-60', 'cursor-not-allowed');
                submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane text-[10px]"></i> Submit';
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
                        <input type="text" data-task-input="${safeId}" placeholder="Enter Code" class="glass-input flex-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold text-slate-900 outline-none" />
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

    function unlockTaskWithAd(taskId) {
        if (activeAdTaskIds.has(taskId)) return;
        const task = adminData.tasks.find(t => t.id === taskId);
        if (!task) return;

        activeAdTaskIds.add(taskId);
        Shared.triggerRewardedAd(() => {
            if (!userProgress.adWatchedTaskIds.includes(taskId)) {
                userProgress.adWatchedTaskIds.push(taskId);
            }
            userProgress = Shared.saveUserProgress(userProgress);
            renderUserTasks();
            Shared.showToast('Ad watched! Now click Open & verify code', 'success');
        }).finally(() => {
            activeAdTaskIds.delete(taskId);
        });
    }

    function openTaskUrl(taskId) {
        const task = adminData.tasks.find(t => t.id === taskId);
        if (!task) return;
        Shared.openExternalUrl(task.url);
    }

    function verifyTaskCode(taskId, inputEl) {
        const task = adminData.tasks.find(t => t.id === taskId);
        if (!task) return;
        if ((userProgress.completedTaskIds || []).includes(taskId)) return;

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

    function applyPastedCode(rawText) {
        const codeInput = document.getElementById('code-input');
        const clean = typeof rawText === 'string' ? rawText.trim() : '';
        if (!clean) {
            Shared.showToast('Clipboard is empty! Copy a code first', 'error');
            return false;
        }
        if (codeInput) codeInput.value = clean;
        Shared.showToast(`Code pasted: ${clean}`, 'success');
        return true;
    }

    async function pasteCodeFromClipboard() {
        const tg = global.Telegram && global.Telegram.WebApp ? global.Telegram.WebApp : null;
        if (tg && typeof tg.readTextFromClipboard === 'function' && tg.platform && tg.platform !== 'unknown') {
            try {
                tg.readTextFromClipboard(text => {
                    applyPastedCode(text);
                });
                return;
            } catch (err) {
                // Fall back to browser Clipboard API
            }
        }

        try {
            if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.readText === 'function') {
                const clipText = await global.navigator.clipboard.readText();
                applyPastedCode(clipText);
                return;
            }
        } catch (err) {
            Shared.showToast('Allow clipboard access to paste code', 'error');
            return;
        }

        Shared.showToast('Clipboard paste unavailable on this browser', 'error');
    }

    function bindEvents() {
        const brandHomeBtn = document.getElementById('brand-home-btn');
        const openAdminBtn = document.getElementById('open-admin-btn');
        const codeInput = document.getElementById('code-input');
        const pasteCodeBtn = document.getElementById('btn-paste-code');
        const watchAdsBtn = document.getElementById('btn-watch-ads');
        const coinUnlockBtn = document.getElementById('btn-coin-unlock');
        const openCoinTasksBtn = document.getElementById('btn-open-coin-tasks');
        const tasksBackBtn = document.getElementById('btn-tasks-back');
        const cancelUnlockBtn = document.getElementById('btn-cancel-unlock');
        const mcqGrid = document.getElementById('mcq-options-grid');
        const nextStepBtn = document.getElementById('next-step-btn');
        const openUnlockedBtn = document.getElementById('btn-open-unlocked');
        const tasksList = document.getElementById('user-tasks-list');

        if (brandHomeBtn) brandHomeBtn.addEventListener('click', () => switchView('home'));
        if (openAdminBtn) openAdminBtn.addEventListener('click', openAdminPortal);
        if (pasteCodeBtn) pasteCodeBtn.addEventListener('click', pasteCodeFromClipboard);
        if (watchAdsBtn) watchAdsBtn.addEventListener('click', startNormalUnlock);
        if (coinUnlockBtn) coinUnlockBtn.addEventListener('click', startCoinUnlock);

        if (codeInput) {
            codeInput.addEventListener('click', () => {
                pasteCodeFromClipboard();
            });
            codeInput.addEventListener('paste', (event) => {
                event.preventDefault();
                const pasted = event.clipboardData ? event.clipboardData.getData('text') : '';
                applyPastedCode(pasted);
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

        if (mcqGrid) {
            mcqGrid.addEventListener('click', (event) => {
                const btn = event.target.closest('[data-mcq-idx]');
                if (!btn) return;
                const idx = Number(btn.getAttribute('data-mcq-idx'));
                if (!Number.isNaN(idx)) handleSelectMcqOption(idx);
            });
        }

        if (nextStepBtn) nextStepBtn.addEventListener('click', handleSubmitUnlockStep);
        if (openUnlockedBtn) openUnlockedBtn.addEventListener('click', openUnlockedUrl);

        if (tasksList) {
            tasksList.addEventListener('click', (event) => {
                const actionBtn = event.target.closest('[data-task-action]');
                if (!actionBtn) return;

                const action = actionBtn.getAttribute('data-task-action');
                const taskId = actionBtn.getAttribute('data-task-id');
                if (!taskId) return;

                if (action === 'watch-ad') {
                    unlockTaskWithAd(taskId);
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
            const tasksChanged = JSON.stringify(adminData.tasks) !== JSON.stringify(nextData.tasks);
            adminData = nextData;
            renderStarBannerUI();
            if (currentView === 'coin-tasks' && tasksChanged) {
                renderUserTasks();
            }
        });
    });
})(window);
