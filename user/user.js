(function (global) {
    'use strict';

    const Shared = global.LinkOpenerShared;
    if (!Shared) return;

    Shared.initTelegramWebApp();
    Shared.initFirebase();

    const TOTAL_STEPS = 4;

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

    function pickRandomAudioTasks(pool, count) {
        const list = Array.isArray(pool) ? pool : [];
        if (list.length === 0) return [];
        const selected = [];
        while (selected.length < count) {
            const batch = shuffleArray(list);
            for (let i = 0; i < batch.length && selected.length < count; i++) {
                selected.push(batch[i]);
            }
        }
        return selected;
    }

    function startNormalUnlock() {
        const input = document.getElementById('code-input');
        const rawCode = input ? input.value.trim() : '';
        if (!rawCode) {
            Shared.showToast('Please enter an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(rawCode);
        if (!linkObj) {
            Shared.showToast('Invalid code! Check your code or Admin panel', 'error');
            return;
        }
        const audioQueue = pickRandomAudioTasks(adminData.audioTasks, 3);
        if (audioQueue.length < 3) {
            Shared.showToast('Admin has not added Audio Tasks yet!', 'error');
            return;
        }

        const successCard = document.getElementById('unlock-success-card');
        if (successCard) successCard.classList.add('hidden');

        isSubmittingStep = false;
        activeUnlockSession = {
            linkObj,
            currentStep: 1,
            totalSteps: TOTAL_STEPS,
            audioQueue,
            isCompleted: false
        };

        switchView('unlock');
        renderUnlockStep();
    }

    function startCoinUnlock() {
        const input = document.getElementById('code-input');
        const rawCode = input ? input.value.trim() : '';
        if (!rawCode) {
            Shared.showToast('Please enter an access code first', 'error');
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
            audioQueue: [],
            isCompleted: false
        };

        switchView('unlock');
        completeUnlockFlow();
        Shared.showToast('Unlocked Ad-Free using 1 Coin!', 'success');
    }

    function getCurrentAudioTask() {
        if (!activeUnlockSession || activeUnlockSession.currentStep < 2) return null;
        return activeUnlockSession.audioQueue[activeUnlockSession.currentStep - 2] || null;
    }

    function renderUnlockStep() {
        if (!activeUnlockSession) return;
        const { linkObj, currentStep, totalSteps } = activeUnlockSession;

        const stepCard = document.getElementById('unlock-step-card');
        const step1Panel = document.getElementById('unlock-step1-panel');
        const audioPanel = document.getElementById('unlock-audio-panel');
        if (stepCard) stepCard.classList.remove('hidden');

        document.getElementById('unlock-code-badge').textContent = linkObj.code;
        document.getElementById('unlock-step-counter').textContent = `Step ${currentStep} / ${totalSteps}`;
        document.getElementById('unlock-step-progress').style.width = `${(currentStep / totalSteps) * 100}%`;

        if (currentStep === 1) {
            document.getElementById('unlock-step-title').textContent = 'Step 1 • Watch Ad';
            document.getElementById('unlock-step-pill').textContent = 'Ads Only';
            if (step1Panel) step1Panel.classList.remove('hidden');
            if (audioPanel) audioPanel.classList.add('hidden');
            return;
        }

        const audioIdx = currentStep - 2;
        document.getElementById('unlock-step-title').textContent = `Step ${currentStep} • Audio Task ${audioIdx + 1}`;
        document.getElementById('unlock-step-pill').textContent = 'Audio Verify';
        if (step1Panel) step1Panel.classList.add('hidden');
        if (audioPanel) audioPanel.classList.remove('hidden');

        const badgeEl = document.getElementById('audio-step-badge');
        const audioInputEl = document.getElementById('audio-code-input');
        if (badgeEl) badgeEl.textContent = `Audio ${audioIdx + 1} of 3`;
        if (audioInputEl) audioInputEl.value = '';
    }

    function handleStep1AdClick() {
        if (!activeUnlockSession || activeUnlockSession.isCompleted || activeUnlockSession.currentStep !== 1 || isSubmittingStep) {
            return;
        }

        const adBtn = document.getElementById('btn-step1-ad');
        isSubmittingStep = true;
        if (adBtn) {
            adBtn.disabled = true;
            adBtn.classList.add('opacity-60', 'cursor-not-allowed');
            adBtn.textContent = 'Loading Ad...';
        }

        // Step 1: only runs Monetag Rewarded Interstitial Ad (show_12450494), then advances to Audio Tasks
        Shared.triggerRewardedAd(() => {
            if (!activeUnlockSession || activeUnlockSession.isCompleted) return;
            activeUnlockSession.currentStep = 2;
            renderUnlockStep();
            Shared.showToast('Ad watched! Complete Audio Task 1', 'success');
        }).finally(() => {
            isSubmittingStep = false;
            if (adBtn) {
                adBtn.disabled = false;
                adBtn.classList.remove('opacity-60', 'cursor-not-allowed');
                adBtn.innerHTML = '<i class="fa-solid fa-up-right-from-square text-[10px]"></i> Open Link';
            }
        });
    }

    function handleOpenAudioLink() {
        const task = getCurrentAudioTask();
        if (!task) return;
        Shared.openExternalUrl(task.url);
    }

    function handleVerifyAudioStep() {
        if (!activeUnlockSession || activeUnlockSession.isCompleted || activeUnlockSession.currentStep < 2) {
            return;
        }
        const task = getCurrentAudioTask();
        if (!task) return;

        const inputEl = document.getElementById('audio-code-input');
        const entered = inputEl ? inputEl.value.trim().toLowerCase() : '';
        if (!entered) {
            Shared.showToast('Please enter the Audio code first', 'error');
            return;
        }
        if (entered !== (task.code || '').trim().toLowerCase()) {
            Shared.showToast('Incorrect code! Open Audio Link to get code', 'error');
            return;
        }

        if (activeUnlockSession.currentStep < activeUnlockSession.totalSteps) {
            activeUnlockSession.currentStep += 1;
            renderUnlockStep();
            Shared.showToast(`Step ${activeUnlockSession.currentStep} ready!`, 'success');
        } else {
            recordCodeOpenMilestone(activeUnlockSession.linkObj.id);
            completeUnlockFlow();
            Shared.showToast('All 4 steps completed! Link unlocked!', 'success');
        }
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
        const step1AdBtn = document.getElementById('btn-step1-ad');
        const audioOpenBtn = document.getElementById('btn-audio-open-link');
        const audioCodeInput = document.getElementById('audio-code-input');
        const audioVerifyBtn = document.getElementById('btn-audio-verify');
        const openUnlockedBtn = document.getElementById('btn-open-unlocked');
        const tasksList = document.getElementById('user-tasks-list');

        if (brandHomeBtn) brandHomeBtn.addEventListener('click', () => switchView('home'));
        if (openAdminBtn) openAdminBtn.addEventListener('click', openAdminPortal);
        if (pasteCodeBtn) pasteCodeBtn.addEventListener('click', pasteCodeFromClipboard);
        if (watchAdsBtn) watchAdsBtn.addEventListener('click', startNormalUnlock);
        if (coinUnlockBtn) coinUnlockBtn.addEventListener('click', startCoinUnlock);

        if (codeInput) {
            codeInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    startNormalUnlock();
                }
            });
            codeInput.addEventListener('paste', (event) => {
                setTimeout(() => {
                    if (codeInput.value) codeInput.value = codeInput.value.trim();
                }, 0);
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
        if (step1AdBtn) step1AdBtn.addEventListener('click', handleStep1AdClick);
        if (audioOpenBtn) audioOpenBtn.addEventListener('click', handleOpenAudioLink);
        if (audioVerifyBtn) audioVerifyBtn.addEventListener('click', handleVerifyAudioStep);
        if (audioCodeInput) {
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
