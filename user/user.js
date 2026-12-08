(function (global) {
    'use strict';

    const Shared = global.LinkOpenerShared;
    if (!Shared) return;

    Shared.initTelegramWebApp();

    let appState = Shared.loadAppState();
    let userTasksPage = 1;
    let activeUnlockSession = null;
    let unlockTimerInterval = null;
    let currentView = 'home';

    function renderStarBannerUI() {
        const banner = appState.starBanner || Shared.DEFAULT_STAR_BANNER;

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
        Shared.updateHeaderBalances(appState);
        renderStarBannerUI();

        const tasksStars = document.getElementById('tasks-view-stars');
        const starGiftCounter = document.getElementById('star-gift-counter');
        const starGiftBar = document.getElementById('star-gift-bar');
        const milestoneLabel = document.getElementById('milestone-counter-label');
        const milestoneBar = document.getElementById('milestone-progress-bar');
        const stepsBadge = document.getElementById('home-steps-badge');

        if (tasksStars) tasksStars.textContent = appState.stars;

        const starProgress = Math.min(appState.stars, 500);
        if (starGiftCounter) starGiftCounter.textContent = `${starProgress} / 500 ★`;
        if (starGiftBar) starGiftBar.style.width = `${(starProgress / 500) * 100}%`;

        const openProgress = Math.min(appState.milestoneOpens, 50);
        if (milestoneLabel) milestoneLabel.textContent = `${openProgress} / 50`;
        if (milestoneBar) milestoneBar.style.width = `${(openProgress / 50) * 100}%`;

        if (stepsBadge) {
            const activeCount = Shared.getActiveSponsorAds(appState).length;
            stepsBadge.textContent = activeCount === 0
                ? 'Instant'
                : `${activeCount} Step${activeCount === 1 ? '' : 's'}`;
        }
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
            updateBalancesUI();
        } else if (viewName === 'coin-tasks') {
            const tasksEl = document.getElementById('view-coin-tasks');
            if (tasksEl) tasksEl.classList.remove('hidden');
            updateBalancesUI();
            renderUserTasks();
        } else if (viewName === 'unlock') {
            const unlockEl = document.getElementById('view-unlock');
            if (unlockEl) unlockEl.classList.remove('hidden');
        }
    }

    function openAdminPortal() {
        global.location.href = '../admin/index.html';
    }

    function recordCodeOpenMilestone() {
        appState.milestoneOpens += 1;
        if (appState.milestoneOpens >= 50) {
            appState.milestoneOpens = 0;
            appState.coins += 1;
            Shared.showToast('Milestone Reached! +1 Free Coin Added!', 'success');
        }
        appState = Shared.saveAppState(appState);
        updateBalancesUI();
    }

    function findLinkByCode(rawCode) {
        const clean = (rawCode || '').trim().toUpperCase();
        if (!clean) return null;
        return appState.links.find(l => (l.code || '').toUpperCase() === clean) || null;
    }

    function startNormalUnlock() {
        const input = document.getElementById('code-input');
        const code = input ? input.value.trim().toUpperCase() : '';
        if (!code) {
            Shared.showToast('Please enter an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(code);
        if (!linkObj) {
            Shared.showToast('Invalid code! Try MOVIE01 or check Admin', 'error');
            return;
        }

        const activeAds = Shared.getActiveSponsorAds(appState);
        const successCard = document.getElementById('unlock-success-card');
        if (successCard) successCard.classList.add('hidden');

        if (activeAds.length === 0) {
            activeUnlockSession = {
                linkObj,
                ads: [],
                currentStep: 0,
                totalSteps: 0,
                secondsLeft: 0
            };
            recordCodeOpenMilestone();
            switchView('unlock');
            completeUnlockFlow();
            Shared.showToast('Link unlocked!', 'success');
            return;
        }

        activeUnlockSession = {
            linkObj,
            ads: activeAds,
            currentStep: 1,
            totalSteps: activeAds.length,
            secondsLeft: activeAds[0].timerSeconds || Shared.DEFAULT_TIMER_SECONDS
        };

        switchView('unlock');
        renderUnlockStep();
    }

    function startCoinUnlock() {
        const input = document.getElementById('code-input');
        const code = input ? input.value.trim().toUpperCase() : '';
        if (!code) {
            Shared.showToast('Please enter an access code first', 'error');
            return;
        }
        const linkObj = findLinkByCode(code);
        if (!linkObj) {
            Shared.showToast('Invalid code! Try MOVIE01 or check Admin', 'error');
            return;
        }
        if (appState.coins < 1) {
            Shared.showToast('Not enough coins! Earn 500 Stars for 10 Coins', 'error');
            return;
        }

        appState.coins -= 1;
        recordCodeOpenMilestone();

        const activeAds = Shared.getActiveSponsorAds(appState);
        activeUnlockSession = {
            linkObj,
            ads: activeAds,
            currentStep: activeAds.length,
            totalSteps: activeAds.length,
            secondsLeft: 0
        };

        switchView('unlock');
        completeUnlockFlow();
        Shared.showToast('Unlocked Ad-Free using 1 Coin!', 'success');
    }

    function renderSponsorLinksButtons(linksListEl, adLinks) {
        if (!linksListEl) return;
        linksListEl.innerHTML = '';

        if (adLinks.length === 0) {
            linksListEl.classList.add('hidden');
            return;
        }

        linksListEl.classList.remove('hidden');
        adLinks.forEach((url, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-open-sponsor-url', url);
            btn.className = 'glass-btn glass-btn-tint-blue w-full py-1.5 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5';
            const label = adLinks.length === 1
                ? 'Visit Sponsor Link'
                : `Visit Sponsor Link #${idx + 1}`;
            btn.innerHTML = `
                <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                <span>${label}</span>
            `;
            linksListEl.appendChild(btn);
        });
    }

    function renderUnlockStep() {
        if (!activeUnlockSession || activeUnlockSession.totalSteps === 0) return;

        const { linkObj, ads, currentStep, totalSteps } = activeUnlockSession;
        const ad = ads[currentStep - 1] || {
            title: `Sponsor Offer #${currentStep}`,
            links: ['', '', ''],
            timerSeconds: Shared.DEFAULT_TIMER_SECONDS
        };

        const adLinks = Shared.getAdActiveLinks(ad);
        const stepSeconds = Math.max(1, parseInt(ad.timerSeconds, 10) || Shared.DEFAULT_TIMER_SECONDS);

        const stepCard = document.getElementById('unlock-step-card');
        if (stepCard) stepCard.classList.remove('hidden');

        document.getElementById('unlock-code-badge').textContent = linkObj.code;
        document.getElementById('unlock-step-counter').textContent = `Step ${currentStep} / ${totalSteps}`;
        document.getElementById('unlock-step-title').textContent = `Sponsor Ad Step ${currentStep}`;
        document.getElementById('ad-step-tag').textContent = `Ad #${currentStep} • ${stepSeconds}s`;
        document.getElementById('sponsor-ad-title').textContent = (ad.title || '').trim() || `Sponsor Offer #${currentStep}`;

        const descEl = document.getElementById('sponsor-ad-desc');
        if (descEl) {
            if (adLinks.length === 1) {
                descEl.textContent = adLinks[0];
            } else if (adLinks.length > 1) {
                descEl.textContent = `${adLinks.length} sponsor links share this ${stepSeconds}s timer.`;
            } else {
                descEl.textContent = 'Wait for the timer to proceed.';
            }
        }

        renderSponsorLinksButtons(document.getElementById('sponsor-links-list'), adLinks);

        document.getElementById('unlock-step-progress').style.width = `${(currentStep / totalSteps) * 100}%`;

        const nextBtn = document.getElementById('next-step-btn');
        const timerBadge = document.getElementById('unlock-timer-badge');

        if (unlockTimerInterval) clearInterval(unlockTimerInterval);
        activeUnlockSession.secondsLeft = stepSeconds;

        nextBtn.disabled = true;
        nextBtn.classList.add('opacity-50', 'cursor-not-allowed');
        nextBtn.textContent = `Please wait ${activeUnlockSession.secondsLeft}s...`;
        timerBadge.textContent = `${activeUnlockSession.secondsLeft}s`;

        unlockTimerInterval = setInterval(() => {
            if (!activeUnlockSession) {
                clearInterval(unlockTimerInterval);
                return;
            }
            activeUnlockSession.secondsLeft -= 1;
            if (activeUnlockSession.secondsLeft > 0) {
                nextBtn.textContent = `Please wait ${activeUnlockSession.secondsLeft}s...`;
                timerBadge.textContent = `${activeUnlockSession.secondsLeft}s`;
            } else {
                clearInterval(unlockTimerInterval);
                timerBadge.textContent = 'Ready';
                nextBtn.disabled = false;
                nextBtn.classList.remove('opacity-50', 'cursor-not-allowed');
                nextBtn.textContent = currentStep < totalSteps
                    ? `Continue to Step ${currentStep + 1}`
                    : 'Get Unlocked Link';
            }
        }, 1000);
    }

    function handleNextUnlockStep() {
        if (!activeUnlockSession) return;

        if (activeUnlockSession.currentStep < activeUnlockSession.totalSteps) {
            activeUnlockSession.currentStep += 1;
            renderUnlockStep();
        } else {
            recordCodeOpenMilestone();
            completeUnlockFlow();
        }
    }

    function completeUnlockFlow() {
        if (!activeUnlockSession) return;
        if (unlockTimerInterval) clearInterval(unlockTimerInterval);

        const total = activeUnlockSession.totalSteps;
        document.getElementById('unlock-code-badge').textContent = activeUnlockSession.linkObj.code;
        document.getElementById('unlock-step-counter').textContent = total > 0
            ? `Step ${total} / ${total}`
            : 'Unlocked';
        document.getElementById('unlock-step-progress').style.width = '100%';
        document.getElementById('unlock-timer-badge').textContent = 'Done';

        const stepCard = document.getElementById('unlock-step-card');
        if (total === 0 && stepCard) {
            stepCard.classList.add('hidden');
        } else if (stepCard) {
            stepCard.classList.remove('hidden');
        }

        const nextBtn = document.getElementById('next-step-btn');
        nextBtn.disabled = true;
        nextBtn.classList.add('opacity-50', 'cursor-not-allowed');
        nextBtn.textContent = 'Unlocked Successfully';

        const successCard = document.getElementById('unlock-success-card');
        document.getElementById('unlocked-url-display').textContent = activeUnlockSession.linkObj.url;
        successCard.classList.remove('hidden');
    }

    function cancelUnlockSession() {
        if (unlockTimerInterval) clearInterval(unlockTimerInterval);
        activeUnlockSession = null;
        switchView('home');
    }

    async function copyUnlockedUrl() {
        if (!activeUnlockSession) return;
        const copied = await Shared.copyTextToClipboard(activeUnlockSession.linkObj.url);
        if (copied) {
            Shared.showToast('Link copied to clipboard!', 'success');
        } else {
            Shared.showToast('Unable to copy link', 'error');
        }
    }

    function openUnlockedUrl() {
        if (!activeUnlockSession) return;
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

        if (appState.tasks.length === 0) {
            container.innerHTML = `
                <div class="glass-card rounded-xl p-3 text-center text-xs font-bold text-slate-500">
                    No Star Tasks added yet. Check back soon!
                </div>
            `;
            return;
        }

        const totalPages = Math.max(1, Math.ceil(appState.tasks.length / Shared.ITEMS_PER_PAGE));
        if (userTasksPage > totalPages) userTasksPage = totalPages;
        const startIdx = (userTasksPage - 1) * Shared.ITEMS_PER_PAGE;
        const pageItems = appState.tasks.slice(startIdx, startIdx + Shared.ITEMS_PER_PAGE);

        pageItems.forEach(task => {
            const card = document.createElement('div');
            card.className = 'glass-card rounded-xl p-2.5 space-y-1.5';

            let actionHTML = '';
            if (task.completed) {
                actionHTML = `
                    <div class="w-full py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 text-[11px] font-extrabold text-center">
                        <i class="fa-solid fa-circle-check mr-1"></i> Completed (+50 ★)
                    </div>
                `;
            } else if (!task.adWatched) {
                actionHTML = `
                    <button type="button" data-task-action="watch-ad" data-task-id="${Shared.escapeHtml(task.id)}" class="glass-btn glass-btn-dark w-full py-1.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-play text-sky-300 text-[10px]"></i>
                        Watch Ad to Unlock Task
                    </button>
                `;
            } else {
                const safeId = Shared.escapeHtml(task.id);
                actionHTML = `
                    <div class="flex gap-1.5">
                        <button type="button" data-task-action="open" data-task-id="${safeId}" class="glass-btn glass-btn-frost px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1">
                            <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                            Open
                        </button>
                        <input type="text" data-task-input="${safeId}" placeholder="Enter Code" class="glass-input flex-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold uppercase text-slate-900 outline-none" />
                        <button type="button" data-task-action="verify" data-task-id="${safeId}" class="glass-btn glass-btn-emerald px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold">
                            Verify
                        </button>
                    </div>
                `;
            }

            card.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <h4 class="text-xs font-extrabold text-slate-900 truncate">${Shared.escapeHtml(task.title)}</h4>
                    <span class="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 text-[10px] font-extrabold shrink-0">+50 ★</span>
                </div>
                ${actionHTML}
            `;
            container.appendChild(card);
        });

        Shared.renderPaginationControls(paginationEl, appState.tasks.length, userTasksPage, (newPage) => {
            userTasksPage = newPage;
            renderUserTasks();
        });
    }

    function unlockTaskWithAd(taskId) {
        const task = appState.tasks.find(t => t.id === taskId);
        if (!task) return;
        task.adWatched = true;
        appState = Shared.saveAppState(appState);
        renderUserTasks();
        Shared.showToast('Ad watched! Now click Open & verify code', 'success');
    }

    function openTaskUrl(taskId) {
        const task = appState.tasks.find(t => t.id === taskId);
        if (!task) return;
        Shared.openExternalUrl(task.url);
        Shared.showToast(`Task code: ${task.code}`, 'info');
    }

    function verifyTaskCode(taskId, inputEl) {
        const task = appState.tasks.find(t => t.id === taskId);
        if (!task || task.completed) return;

        const entered = inputEl ? inputEl.value.trim().toUpperCase() : '';
        if (!entered) {
            Shared.showToast('Please enter the verification code', 'error');
            return;
        }
        if (entered !== (task.code || '').toUpperCase()) {
            Shared.showToast('Incorrect code! Open the task link to get code', 'error');
            return;
        }

        task.completed = true;
        appState.stars += 50;

        if (appState.stars >= 500) {
            const convertedSets = Math.floor(appState.stars / 500);
            appState.stars = appState.stars % 500;
            appState.coins += convertedSets * 10;
            Shared.showToast(`500 Stars Converted! +${convertedSets * 10} Coins Earned!`, 'success');
        } else {
            Shared.showToast('+50 Stars Earned!', 'success');
        }

        appState = Shared.saveAppState(appState);
        updateBalancesUI();
        renderUserTasks();
    }

    function bindEvents() {
        const brandHomeBtn = document.getElementById('brand-home-btn');
        const openAdminBtn = document.getElementById('open-admin-btn');
        const codeInput = document.getElementById('code-input');
        const watchAdsBtn = document.getElementById('btn-watch-ads');
        const coinUnlockBtn = document.getElementById('btn-coin-unlock');
        const openCoinTasksBtn = document.getElementById('btn-open-coin-tasks');
        const tasksBackBtn = document.getElementById('btn-tasks-back');
        const cancelUnlockBtn = document.getElementById('btn-cancel-unlock');
        const sponsorLinksList = document.getElementById('sponsor-links-list');
        const nextStepBtn = document.getElementById('next-step-btn');
        const copyUnlockedBtn = document.getElementById('btn-copy-unlocked');
        const openUnlockedBtn = document.getElementById('btn-open-unlocked');
        const tasksList = document.getElementById('user-tasks-list');

        if (brandHomeBtn) brandHomeBtn.addEventListener('click', () => switchView('home'));
        if (openAdminBtn) openAdminBtn.addEventListener('click', openAdminPortal);
        if (watchAdsBtn) watchAdsBtn.addEventListener('click', startNormalUnlock);
        if (coinUnlockBtn) coinUnlockBtn.addEventListener('click', startCoinUnlock);

        if (codeInput) {
            codeInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    startNormalUnlock();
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

        if (sponsorLinksList) {
            sponsorLinksList.addEventListener('click', (event) => {
                const btn = event.target.closest('[data-open-sponsor-url]');
                if (!btn) return;
                const url = btn.getAttribute('data-open-sponsor-url');
                if (!Shared.openExternalUrl(url)) {
                    Shared.showToast('Sponsor ad viewed!', 'info');
                }
            });
        }

        if (nextStepBtn) nextStepBtn.addEventListener('click', handleNextUnlockStep);
        if (copyUnlockedBtn) copyUnlockedBtn.addEventListener('click', copyUnlockedUrl);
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
            appState = Shared.loadAppState();
            updateBalancesUI();
            if (currentView === 'coin-tasks') {
                renderUserTasks();
            }
        }
    });

    global.addEventListener('DOMContentLoaded', () => {
        bindEvents();
        updateBalancesUI();
        switchView('home');
    });
})(window);
