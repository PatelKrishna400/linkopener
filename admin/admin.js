(function (global) {
    'use strict';

    const Shared = global.LinkOpenerShared;
    if (!Shared) return;

    Shared.initTelegramWebApp();

    const ADMIN_ID = '400@kp';
    const ADMIN_PASS = '0911';

    let appState = Shared.loadAppState();
    let isLoggedIn = Shared.isAdminSessionActive();
    let adminTasksPage = 1;
    let adminLinksPage = 1;
    let activeTab = 'tasks';
    let editingTaskId = null;
    let editingLinkId = null;

    function goToUserPanel() {
        global.location.href = '../user/index.html';
    }

    function updateAdsCounters() {
        const totalAds = appState.sponsorAds.length;
        const activeAds = Shared.getActiveSponsorAds(appState).length;

        const adsCountBadge = document.getElementById('admin-ads-count');
        const navAdsCount = document.getElementById('nav-ads-count');
        const linksStepsBadge = document.getElementById('admin-links-steps-badge');

        if (adsCountBadge) adsCountBadge.textContent = `${totalAds} Ad${totalAds === 1 ? '' : 's'}`;
        if (navAdsCount) navAdsCount.textContent = totalAds;
        if (linksStepsBadge) {
            linksStepsBadge.textContent = activeAds === 0
                ? 'Instant Unlock'
                : `${activeAds} Ad Step${activeAds === 1 ? '' : 's'}`;
        }
    }

    function renderAdminAuthView() {
        const loginBox = document.getElementById('admin-login-box');
        const workspace = document.getElementById('admin-workspace');
        const bottomNav = document.getElementById('admin-bottom-nav');

        if (!loginBox || !workspace || !bottomNav) return;

        if (isLoggedIn) {
            loginBox.classList.add('hidden');
            workspace.classList.remove('hidden');
            bottomNav.classList.remove('hidden');
            updateAdsCounters();
            switchAdminTab(activeTab);
        } else {
            loginBox.classList.remove('hidden');
            workspace.classList.add('hidden');
            bottomNav.classList.add('hidden');
        }
    }

    function handleAdminLogin() {
        const userInput = document.getElementById('admin-user-input');
        const passInput = document.getElementById('admin-pass-input');
        const user = userInput ? userInput.value.trim() : '';
        const pass = passInput ? passInput.value.trim() : '';

        if (user === ADMIN_ID && pass === ADMIN_PASS) {
            isLoggedIn = true;
            Shared.setAdminSessionActive(true);
            activeTab = 'tasks';
            renderAdminAuthView();
            Shared.showToast('Welcome Admin!', 'success');
        } else {
            Shared.showToast('Invalid Admin ID or Passcode', 'error');
        }
    }

    function handleAdminLogout() {
        isLoggedIn = false;
        Shared.setAdminSessionActive(false);

        const userInput = document.getElementById('admin-user-input');
        const passInput = document.getElementById('admin-pass-input');
        if (userInput) userInput.value = '';
        if (passInput) passInput.value = '';

        resetTaskEditForm();
        resetLinkEditForm();
        renderAdminAuthView();
        goToUserPanel();
    }

    function switchAdminTab(tabName) {
        activeTab = tabName;

        ['tasks', 'links', 'ads'].forEach(tab => {
            const tabEl = document.getElementById(`admin-tab-${tab}`);
            const navEl = document.getElementById(`nav-admin-${tab}`);
            if (tabEl) tabEl.classList.add('hidden');
            if (navEl) {
                navEl.classList.remove('glass-btn-blue');
                navEl.classList.add('glass-btn-frost');
            }
        });

        const activeTabEl = document.getElementById(`admin-tab-${tabName}`);
        const activeNavEl = document.getElementById(`nav-admin-${tabName}`);
        if (activeTabEl) activeTabEl.classList.remove('hidden');
        if (activeNavEl) {
            activeNavEl.classList.remove('glass-btn-frost');
            activeNavEl.classList.add('glass-btn-blue');
        }

        if (tabName === 'tasks') {
            renderStarBannerForm();
            renderAdminTasks();
        }
        if (tabName === 'links') renderAdminLinks();
        if (tabName === 'ads') renderAdminAdsForm();
    }

    // Star Earning Task Banner Editor
    function renderStarBannerForm() {
        const banner = appState.starBanner || Shared.DEFAULT_STAR_BANNER;
        const badgeEl = document.getElementById('banner-badge-input');
        const titleEl = document.getElementById('banner-title-input');
        const subEl = document.getElementById('banner-subtitle-input');
        const giftTitleEl = document.getElementById('banner-gift-title-input');
        const giftSubEl = document.getElementById('banner-gift-subtitle-input');

        if (badgeEl) badgeEl.value = banner.badge || '';
        if (titleEl) titleEl.value = banner.title || '';
        if (subEl) subEl.value = banner.subtitle || '';
        if (giftTitleEl) giftTitleEl.value = banner.giftTitle || '';
        if (giftSubEl) giftSubEl.value = banner.giftSubtitle || '';
    }

    function saveStarBannerSettings() {
        const badgeEl = document.getElementById('banner-badge-input');
        const titleEl = document.getElementById('banner-title-input');
        const subEl = document.getElementById('banner-subtitle-input');
        const giftTitleEl = document.getElementById('banner-gift-title-input');
        const giftSubEl = document.getElementById('banner-gift-subtitle-input');

        appState.starBanner = Shared.normalizeStarBanner({
            badge: badgeEl ? badgeEl.value : '',
            title: titleEl ? titleEl.value : '',
            subtitle: subEl ? subEl.value : '',
            giftTitle: giftTitleEl ? giftTitleEl.value : '',
            giftSubtitle: giftSubEl ? giftSubEl.value : ''
        });

        appState = Shared.saveAppState(appState);
        renderStarBannerForm();
        Shared.showToast('Star Task Banner updated!', 'success');
    }

    function resetStarBannerSettings() {
        appState.starBanner = { ...Shared.DEFAULT_STAR_BANNER };
        appState = Shared.saveAppState(appState);
        renderStarBannerForm();
        Shared.showToast('Banner reset to default', 'info');
    }

    // Star Tasks CRUD + Edit
    function generateRandomTaskCode() {
        const code = 'STAR' + Math.floor(100 + Math.random() * 900);
        const input = document.getElementById('new-task-code');
        if (input) input.value = code;
    }

    function resetTaskEditForm() {
        editingTaskId = null;
        const titleEl = document.getElementById('new-task-title');
        const urlEl = document.getElementById('new-task-url');
        const codeEl = document.getElementById('new-task-code');
        const headingEl = document.getElementById('task-form-heading');
        const submitBtn = document.getElementById('btn-add-task');
        const cancelBtn = document.getElementById('btn-cancel-edit-task');

        if (titleEl) titleEl.value = '';
        if (urlEl) urlEl.value = '';
        if (codeEl) codeEl.value = '';
        if (headingEl) headingEl.textContent = 'Add Star Task (+50 Stars)';
        if (submitBtn) submitBtn.textContent = 'Add Star Task';
        if (cancelBtn) cancelBtn.classList.add('hidden');
    }

    function startEditAdminTask(taskId) {
        const task = appState.tasks.find(t => t.id === taskId);
        if (!task) return;

        editingTaskId = task.id;
        const titleEl = document.getElementById('new-task-title');
        const urlEl = document.getElementById('new-task-url');
        const codeEl = document.getElementById('new-task-code');
        const headingEl = document.getElementById('task-form-heading');
        const submitBtn = document.getElementById('btn-add-task');
        const cancelBtn = document.getElementById('btn-cancel-edit-task');
        const mainEl = document.getElementById('admin-main');

        if (titleEl) titleEl.value = task.title || '';
        if (urlEl) urlEl.value = task.url || '';
        if (codeEl) codeEl.value = task.code || '';
        if (headingEl) headingEl.textContent = 'Edit Star Task (+50 Stars)';
        if (submitBtn) submitBtn.textContent = 'Update Star Task';
        if (cancelBtn) cancelBtn.classList.remove('hidden');
        if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
        renderAdminTasks();
    }

    function addOrUpdateAdminTask() {
        const titleEl = document.getElementById('new-task-title');
        const urlEl = document.getElementById('new-task-url');
        const codeEl = document.getElementById('new-task-code');

        const title = titleEl ? titleEl.value.trim() : '';
        const url = urlEl ? urlEl.value.trim() : '';
        const code = codeEl ? codeEl.value.trim().toUpperCase() : '';

        if (!title || !url || !code) {
            Shared.showToast('Fill Task Title, URL, and Code', 'error');
            return;
        }

        if (editingTaskId) {
            const target = appState.tasks.find(t => t.id === editingTaskId);
            if (target) {
                target.title = title;
                target.url = url;
                target.code = code;
            }
            appState = Shared.saveAppState(appState);
            resetTaskEditForm();
            renderAdminTasks();
            Shared.showToast('Star Task updated!', 'success');
            return;
        }

        appState.tasks.unshift({
            id: 'tsk_' + Date.now(),
            title,
            url,
            code,
            adWatched: false,
            completed: false
        });

        resetTaskEditForm();
        appState = Shared.saveAppState(appState);
        renderAdminTasks();
        Shared.showToast('Star Task added!', 'success');
    }

    function deleteAdminTask(taskId) {
        if (editingTaskId === taskId) {
            resetTaskEditForm();
        }
        appState.tasks = appState.tasks.filter(t => t.id !== taskId);
        appState = Shared.saveAppState(appState);
        renderAdminTasks();
        Shared.showToast('Task removed', 'info');
    }

    function renderAdminTasks() {
        const listEl = document.getElementById('admin-tasks-list');
        const countEl = document.getElementById('admin-tasks-count');
        const paginationEl = document.getElementById('admin-tasks-pagination');
        if (!listEl || !countEl || !paginationEl) return;

        countEl.textContent = appState.tasks.length;
        listEl.innerHTML = '';

        if (appState.tasks.length === 0) {
            listEl.innerHTML = '<div class="text-[11px] font-bold text-slate-400 text-center py-2">No tasks yet. Add your first task above.</div>';
            paginationEl.innerHTML = '';
            return;
        }

        const totalPages = Math.max(1, Math.ceil(appState.tasks.length / Shared.ITEMS_PER_PAGE));
        if (adminTasksPage > totalPages) adminTasksPage = totalPages;
        const startIdx = (adminTasksPage - 1) * Shared.ITEMS_PER_PAGE;
        const slice = appState.tasks.slice(startIdx, startIdx + Shared.ITEMS_PER_PAGE);

        slice.forEach(task => {
            const row = document.createElement('div');
            const isEditing = editingTaskId === task.id;
            row.className = `glass-input rounded-lg p-2 flex items-center justify-between gap-2 ${isEditing ? 'admin-edit-highlight' : ''}`;
            const safeId = Shared.escapeHtml(task.id);
            row.innerHTML = `
                <div class="min-w-0 flex-1 leading-tight">
                    <div class="text-xs font-extrabold text-slate-900 truncate">${Shared.escapeHtml(task.title)}</div>
                    <div class="text-[10px] font-bold text-blue-600">Code: ${Shared.escapeHtml(task.code)} • +50 ★</div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-edit-task="${safeId}" title="Edit Task" class="glass-btn glass-btn-tint-blue w-7 h-7 rounded-md flex items-center justify-center">
                        <i class="fa-solid fa-pen-to-square text-[10px]"></i>
                    </button>
                    <button type="button" data-delete-task="${safeId}" title="Delete Task" class="glass-btn glass-btn-tint-indigo w-7 h-7 rounded-md flex items-center justify-center">
                        <i class="fa-solid fa-trash text-[10px]"></i>
                    </button>
                </div>
            `;
            listEl.appendChild(row);
        });

        Shared.renderPaginationControls(paginationEl, appState.tasks.length, adminTasksPage, (newPage) => {
            adminTasksPage = newPage;
            renderAdminTasks();
        });
    }

    // Protected Links CRUD + Edit
    function generateRandomLinkCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 6; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        const input = document.getElementById('new-link-code');
        if (input) input.value = code;
    }

    function resetLinkEditForm() {
        editingLinkId = null;
        const urlEl = document.getElementById('new-link-url');
        const codeEl = document.getElementById('new-link-code');
        const headingEl = document.getElementById('link-form-heading');
        const submitBtn = document.getElementById('btn-add-link');
        const cancelBtn = document.getElementById('btn-cancel-edit-link');

        if (urlEl) urlEl.value = '';
        if (codeEl) codeEl.value = '';
        if (headingEl) headingEl.textContent = 'Add Protected Link';
        if (submitBtn) submitBtn.textContent = 'Save Link & Code';
        if (cancelBtn) cancelBtn.classList.add('hidden');
    }

    function startEditAdminLink(linkId) {
        const item = appState.links.find(l => l.id === linkId);
        if (!item) return;

        editingLinkId = item.id;
        const urlEl = document.getElementById('new-link-url');
        const codeEl = document.getElementById('new-link-code');
        const headingEl = document.getElementById('link-form-heading');
        const submitBtn = document.getElementById('btn-add-link');
        const cancelBtn = document.getElementById('btn-cancel-edit-link');
        const mainEl = document.getElementById('admin-main');

        if (urlEl) urlEl.value = item.url || '';
        if (codeEl) codeEl.value = item.code || '';
        if (headingEl) headingEl.textContent = 'Edit Protected Link';
        if (submitBtn) submitBtn.textContent = 'Update Link & Code';
        if (cancelBtn) cancelBtn.classList.remove('hidden');
        if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
        renderAdminLinks();
    }

    function addOrUpdateAdminLink() {
        const urlEl = document.getElementById('new-link-url');
        const codeEl = document.getElementById('new-link-code');

        const url = urlEl ? urlEl.value.trim() : '';
        const code = codeEl ? codeEl.value.trim().toUpperCase() : '';

        if (!url || !code) {
            Shared.showToast('Enter both Link URL and Code', 'error');
            return;
        }

        const duplicate = appState.links.some(
            l => (l.code || '').toUpperCase() === code && l.id !== editingLinkId
        );
        if (duplicate) {
            Shared.showToast('Code already exists! Generate another', 'error');
            return;
        }

        if (editingLinkId) {
            const target = appState.links.find(l => l.id === editingLinkId);
            if (target) {
                target.url = url;
                target.code = code;
            }
            appState = Shared.saveAppState(appState);
            resetLinkEditForm();
            renderAdminLinks();
            Shared.showToast(`Link updated (${code})`, 'success');
            return;
        }

        appState.links.unshift({
            id: 'lnk_' + Date.now(),
            url,
            code
        });

        resetLinkEditForm();
        appState = Shared.saveAppState(appState);
        renderAdminLinks();
        Shared.showToast(`Link saved with code ${code}`, 'success');
    }

    function deleteAdminLink(linkId) {
        if (editingLinkId === linkId) {
            resetLinkEditForm();
        }
        appState.links = appState.links.filter(l => l.id !== linkId);
        appState = Shared.saveAppState(appState);
        renderAdminLinks();
        Shared.showToast('Link deleted', 'info');
    }

    function renderAdminLinks() {
        const listEl = document.getElementById('admin-links-list');
        const countEl = document.getElementById('admin-links-count');
        const paginationEl = document.getElementById('admin-links-pagination');
        if (!listEl || !countEl || !paginationEl) return;

        updateAdsCounters();
        countEl.textContent = appState.links.length;
        listEl.innerHTML = '';

        if (appState.links.length === 0) {
            listEl.innerHTML = '<div class="text-[11px] font-bold text-slate-400 text-center py-2">No links saved yet.</div>';
            paginationEl.innerHTML = '';
            return;
        }

        const totalPages = Math.max(1, Math.ceil(appState.links.length / Shared.ITEMS_PER_PAGE));
        if (adminLinksPage > totalPages) adminLinksPage = totalPages;
        const startIdx = (adminLinksPage - 1) * Shared.ITEMS_PER_PAGE;
        const slice = appState.links.slice(startIdx, startIdx + Shared.ITEMS_PER_PAGE);

        slice.forEach(item => {
            const row = document.createElement('div');
            const isEditing = editingLinkId === item.id;
            row.className = `glass-input rounded-lg p-2 flex items-center justify-between gap-2 ${isEditing ? 'admin-edit-highlight' : ''}`;
            const safeId = Shared.escapeHtml(item.id);
            row.innerHTML = `
                <div class="min-w-0 flex-1 leading-tight">
                    <div class="text-xs font-extrabold text-blue-600 tracking-wider">${Shared.escapeHtml(item.code)}</div>
                    <div class="text-[10px] font-medium text-slate-600 truncate">${Shared.escapeHtml(item.url)}</div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-edit-link="${safeId}" title="Edit Link" class="glass-btn glass-btn-tint-blue w-7 h-7 rounded-md flex items-center justify-center">
                        <i class="fa-solid fa-pen-to-square text-[10px]"></i>
                    </button>
                    <button type="button" data-delete-link="${safeId}" title="Delete Link" class="glass-btn glass-btn-tint-indigo w-7 h-7 rounded-md flex items-center justify-center">
                        <i class="fa-solid fa-trash text-[10px]"></i>
                    </button>
                </div>
            `;
            listEl.appendChild(row);
        });

        Shared.renderPaginationControls(paginationEl, appState.links.length, adminLinksPage, (newPage) => {
            adminLinksPage = newPage;
            renderAdminLinks();
        });
    }

    // 5+ Sponsor Ads Manager (Title + 3 Optional Links + 1 Timer per Ad)
    function syncAdInputsToState() {
        const container = document.getElementById('admin-ads-form-list');
        if (!container) return;

        appState.sponsorAds = appState.sponsorAds.map((ad, idx) => {
            const titleEl = container.querySelector(`[data-ad-field="title"][data-ad-idx="${idx}"]`);
            const timerEl = container.querySelector(`[data-ad-field="timerSeconds"][data-ad-idx="${idx}"]`);
            const link0El = container.querySelector(`[data-ad-field="link0"][data-ad-idx="${idx}"]`);
            const link1El = container.querySelector(`[data-ad-field="link1"][data-ad-idx="${idx}"]`);
            const link2El = container.querySelector(`[data-ad-field="link2"][data-ad-idx="${idx}"]`);

            if (!titleEl && !timerEl && !link0El) return ad;

            const existingLinks = Array.isArray(ad.links) ? ad.links : ['', '', ''];
            const links = [
                link0El ? link0El.value.trim() : (existingLinks[0] || ''),
                link1El ? link1El.value.trim() : (existingLinks[1] || ''),
                link2El ? link2El.value.trim() : (existingLinks[2] || '')
            ];

            const rawTimer = timerEl ? timerEl.value : ad.timerSeconds;
            const parsedTimer = parseInt(rawTimer, 10);
            const timerSeconds = !Number.isNaN(parsedTimer) && parsedTimer >= 1
                ? Math.min(parsedTimer, 300)
                : Shared.DEFAULT_TIMER_SECONDS;

            return {
                id: ad.id || `ad_${Date.now()}_${idx}`,
                title: titleEl ? titleEl.value.trim() : (ad.title || ''),
                links,
                timerSeconds
            };
        });
    }

    function addMoreSponsorAd() {
        syncAdInputsToState();
        const nextNum = appState.sponsorAds.length + 1;
        appState.sponsorAds.push({
            id: `ad_${Date.now()}_${nextNum}`,
            title: `Sponsor Offer #${nextNum}`,
            links: ['', '', ''],
            timerSeconds: Shared.DEFAULT_TIMER_SECONDS
        });
        appState = Shared.saveAppState(appState);
        renderAdminAdsForm();
        Shared.showToast(`Ad #${nextNum} added`, 'info');
    }

    function deleteSponsorAd(idx) {
        syncAdInputsToState();
        if (idx < 0 || idx >= appState.sponsorAds.length) return;
        appState.sponsorAds.splice(idx, 1);
        appState = Shared.saveAppState(appState);
        renderAdminAdsForm();
        Shared.showToast('Sponsor Ad removed', 'info');
    }

    function renderAdminAdsForm() {
        const container = document.getElementById('admin-ads-form-list');
        if (!container) return;

        updateAdsCounters();
        container.innerHTML = '';

        if (appState.sponsorAds.length === 0) {
            container.innerHTML = '<div class="text-[11px] font-bold text-slate-400 text-center py-2">No sponsor ads. Links unlock instantly or click "Add More Ad".</div>';
            return;
        }

        appState.sponsorAds.forEach((ad, idx) => {
            const links = Array.isArray(ad.links) ? ad.links : [ad.link || '', '', ''];
            const timerVal = ad.timerSeconds || Shared.DEFAULT_TIMER_SECONDS;
            const block = document.createElement('div');
            block.className = 'admin-ad-card rounded-xl p-2 space-y-1.5';
            block.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-extrabold text-blue-700">Ad Step #${idx + 1}</span>
                    <div class="flex items-center gap-1.5">
                        <span class="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700">${timerVal}s Timer</span>
                        <button type="button" data-delete-ad="${idx}" title="Remove Ad" class="glass-btn glass-btn-tint-indigo w-6 h-6 rounded-md flex items-center justify-center">
                            <i class="fa-solid fa-trash text-[9px]"></i>
                        </button>
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-1.5 items-end">
                    <div class="col-span-2">
                        <label class="text-[9px] font-bold text-slate-500 block mb-0.5">Ad Title (Optional)</label>
                        <input
                            type="text"
                            data-ad-field="title"
                            data-ad-idx="${idx}"
                            value="${Shared.escapeHtml(ad.title)}"
                            placeholder="Ad #${idx + 1} Title"
                            class="glass-input w-full rounded-md px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none"
                        />
                    </div>
                    <div>
                        <label class="text-[9px] font-bold text-slate-500 block mb-0.5">1 Timer (Sec)</label>
                        <input
                            type="number"
                            min="1"
                            max="300"
                            data-ad-field="timerSeconds"
                            data-ad-idx="${idx}"
                            value="${timerVal}"
                            class="glass-input w-full rounded-md px-2 py-1.5 text-xs font-extrabold text-center text-blue-700 outline-none"
                        />
                    </div>
                </div>
                <div class="space-y-1 pt-0.5">
                    <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 block">3 Sponsor Links (1 Shared Timer • Optional)</span>
                    <input
                        type="text"
                        data-ad-field="link0"
                        data-ad-idx="${idx}"
                        value="${Shared.escapeHtml(links[0] || '')}"
                        placeholder="Link 1 URL (Optional)"
                        class="glass-input w-full rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                    />
                    <input
                        type="text"
                        data-ad-field="link1"
                        data-ad-idx="${idx}"
                        value="${Shared.escapeHtml(links[1] || '')}"
                        placeholder="Link 2 URL (Optional)"
                        class="glass-input w-full rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                    />
                    <input
                        type="text"
                        data-ad-field="link2"
                        data-ad-idx="${idx}"
                        value="${Shared.escapeHtml(links[2] || '')}"
                        placeholder="Link 3 URL (Optional)"
                        class="glass-input w-full rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                    />
                </div>
            `;
            container.appendChild(block);
        });
    }

    function saveAdminSponsorAds() {
        syncAdInputsToState();
        appState = Shared.saveAppState(appState);
        renderAdminAdsForm();
        const activeCount = Shared.getActiveSponsorAds(appState).length;
        Shared.showToast(`Saved! ${activeCount} active ad step${activeCount === 1 ? '' : 's'}`, 'success');
    }

    function bindEvents() {
        const brandHomeBtn = document.getElementById('admin-brand-home-btn');
        const goUserPanelBtn = document.getElementById('btn-go-user-panel');
        const loginHomeBtn = document.getElementById('btn-admin-login-home');
        const loginBtn = document.getElementById('btn-admin-login');
        const userInput = document.getElementById('admin-user-input');
        const passInput = document.getElementById('admin-pass-input');

        const genTaskCodeBtn = document.getElementById('btn-gen-task-code');
        const addTaskBtn = document.getElementById('btn-add-task');
        const cancelEditTaskBtn = document.getElementById('btn-cancel-edit-task');
        const tasksListEl = document.getElementById('admin-tasks-list');

        const saveBannerBtn = document.getElementById('btn-save-star-banner');
        const resetBannerBtn = document.getElementById('btn-reset-star-banner');

        const genLinkCodeBtn = document.getElementById('btn-gen-link-code');
        const addLinkBtn = document.getElementById('btn-add-link');
        const cancelEditLinkBtn = document.getElementById('btn-cancel-edit-link');
        const linksListEl = document.getElementById('admin-links-list');

        const adsListEl = document.getElementById('admin-ads-form-list');
        const addMoreAdBtn = document.getElementById('btn-add-more-ad');
        const saveAdsBtn = document.getElementById('btn-save-ads');

        const navTasksBtn = document.getElementById('nav-admin-tasks');
        const navLinksBtn = document.getElementById('nav-admin-links');
        const navAdsBtn = document.getElementById('nav-admin-ads');
        const logoutBtn = document.getElementById('btn-admin-logout');

        if (brandHomeBtn) brandHomeBtn.addEventListener('click', goToUserPanel);
        if (goUserPanelBtn) goUserPanelBtn.addEventListener('click', goToUserPanel);
        if (loginHomeBtn) loginHomeBtn.addEventListener('click', goToUserPanel);
        if (loginBtn) loginBtn.addEventListener('click', handleAdminLogin);

        [userInput, passInput].forEach(input => {
            if (!input) return;
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    handleAdminLogin();
                }
            });
        });

        if (genTaskCodeBtn) genTaskCodeBtn.addEventListener('click', generateRandomTaskCode);
        if (addTaskBtn) addTaskBtn.addEventListener('click', addOrUpdateAdminTask);
        if (cancelEditTaskBtn) {
            cancelEditTaskBtn.addEventListener('click', () => {
                resetTaskEditForm();
                renderAdminTasks();
            });
        }

        if (saveBannerBtn) saveBannerBtn.addEventListener('click', saveStarBannerSettings);
        if (resetBannerBtn) resetBannerBtn.addEventListener('click', resetStarBannerSettings);

        if (tasksListEl) {
            tasksListEl.addEventListener('click', (event) => {
                const editBtn = event.target.closest('[data-edit-task]');
                if (editBtn) {
                    const taskId = editBtn.getAttribute('data-edit-task');
                    if (taskId) startEditAdminTask(taskId);
                    return;
                }
                const delBtn = event.target.closest('[data-delete-task]');
                if (delBtn) {
                    const taskId = delBtn.getAttribute('data-delete-task');
                    if (taskId) deleteAdminTask(taskId);
                }
            });
        }

        if (genLinkCodeBtn) genLinkCodeBtn.addEventListener('click', generateRandomLinkCode);
        if (addLinkBtn) addLinkBtn.addEventListener('click', addOrUpdateAdminLink);
        if (cancelEditLinkBtn) {
            cancelEditLinkBtn.addEventListener('click', () => {
                resetLinkEditForm();
                renderAdminLinks();
            });
        }

        if (linksListEl) {
            linksListEl.addEventListener('click', (event) => {
                const editBtn = event.target.closest('[data-edit-link]');
                if (editBtn) {
                    const linkId = editBtn.getAttribute('data-edit-link');
                    if (linkId) startEditAdminLink(linkId);
                    return;
                }
                const delBtn = event.target.closest('[data-delete-link]');
                if (delBtn) {
                    const linkId = delBtn.getAttribute('data-delete-link');
                    if (linkId) deleteAdminLink(linkId);
                }
            });
        }

        if (adsListEl) {
            adsListEl.addEventListener('click', (event) => {
                const delAdBtn = event.target.closest('[data-delete-ad]');
                if (delAdBtn) {
                    const idx = Number(delAdBtn.getAttribute('data-delete-ad'));
                    if (!Number.isNaN(idx)) deleteSponsorAd(idx);
                }
            });
        }

        if (addMoreAdBtn) addMoreAdBtn.addEventListener('click', addMoreSponsorAd);
        if (saveAdsBtn) saveAdsBtn.addEventListener('click', saveAdminSponsorAds);

        if (navTasksBtn) navTasksBtn.addEventListener('click', () => switchAdminTab('tasks'));
        if (navLinksBtn) navLinksBtn.addEventListener('click', () => switchAdminTab('links'));
        if (navAdsBtn) navAdsBtn.addEventListener('click', () => switchAdminTab('ads'));
        if (logoutBtn) logoutBtn.addEventListener('click', handleAdminLogout);
    }

    global.addEventListener('storage', (event) => {
        if (event.key === Shared.STORAGE_KEY) {
            appState = Shared.loadAppState();
            Shared.updateHeaderBalances(appState);
            updateAdsCounters();
            if (isLoggedIn) {
                if (activeTab === 'tasks') {
                    renderStarBannerForm();
                    renderAdminTasks();
                }
                if (activeTab === 'links') renderAdminLinks();
            }
        }
    });

    global.addEventListener('DOMContentLoaded', () => {
        bindEvents();
        Shared.updateHeaderBalances(appState);
        renderAdminAuthView();
    });
})(window);
