(function (global) {
    'use strict';

    const Shared = global.LinkOpenerShared;
    if (!Shared) return;

    Shared.initTelegramWebApp();
    Shared.initFirebase();

    let adminData = Shared.loadAdminDataLocal();
    let userProgress = Shared.loadUserProgress();
    let isLoggedIn = Shared.isAdminSessionActive();
    let failedAttempts = 0;
    let lockedUntil = 0;
    let adminTasksPage = 1;
    let adminAudioPage = 1;
    let adminLinksPage = 1;
    let activeTab = 'tasks';
    let editingTaskId = null;
    let editingAudioId = null;
    let editingLinkId = null;

    function goToUserPanel() {
        global.location.href = '../user/index.html';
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
            switchAdminTab(activeTab);
        } else {
            loginBox.classList.remove('hidden');
            workspace.classList.add('hidden');
            bottomNav.classList.add('hidden');
        }
    }

    function handleAdminLogin() {
        const now = Date.now();
        if (now < lockedUntil) {
            const secsLeft = Math.ceil((lockedUntil - now) / 1000);
            Shared.showToast(`Too many attempts. Wait ${secsLeft}s`, 'error');
            return;
        }

        const userInput = document.getElementById('admin-user-input');
        const passInput = document.getElementById('admin-pass-input');

        const userId = userInput ? userInput.value.trim() : '';
        const passcode = passInput ? passInput.value.trim() : '';

        if (!userId || !passcode) {
            Shared.showToast('Enter Admin ID and Passcode', 'error');
            return;
        }

        if (Shared.verifyAdminCredentials(userId, passcode)) {
            failedAttempts = 0;
            lockedUntil = 0;
            isLoggedIn = true;
            Shared.setAdminSessionActive(true);
            if (passInput) passInput.value = '';
            activeTab = 'tasks';
            renderAdminAuthView();
            Shared.showToast('Welcome Admin!', 'success');
        } else {
            failedAttempts += 1;
            if (failedAttempts >= 5) {
                lockedUntil = Date.now() + 30000;
                failedAttempts = 0;
                Shared.showToast('Locked for 30s after repeated failures', 'error');
            } else {
                Shared.showToast('Invalid Admin ID or Passcode', 'error');
            }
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
        resetAudioEditForm();
        resetLinkEditForm();
        renderAdminAuthView();
        goToUserPanel();
    }

    function switchAdminTab(tabName) {
        activeTab = tabName;

        ['tasks', 'audio', 'links'].forEach(tab => {
            const tabEl = document.getElementById(`admin-tab-${tab}`);
            const navEl = document.getElementById(`nav-admin-${tab}`);
            if (tabEl) tabEl.classList.add('hidden');
            if (navEl) {
                navEl.classList.remove('glass-btn-green');
                navEl.classList.add('glass-btn-tint-green');
            }
        });

        const activeTabEl = document.getElementById(`admin-tab-${tabName}`);
        const activeNavEl = document.getElementById(`nav-admin-${tabName}`);
        if (activeTabEl) activeTabEl.classList.remove('hidden');
        if (activeNavEl) {
            activeNavEl.classList.remove('glass-btn-tint-green');
            activeNavEl.classList.add('glass-btn-green');
        }

        if (tabName === 'tasks') {
            renderStarBannerForm();
            renderAdminTasks();
        }
        if (tabName === 'audio') {
            renderAdminAudioTasks();
        }
        if (tabName === 'links') {
            renderAdminLinks();
        }
    }

    // Star Earning Task Banner Editor (Firebase + Local Cache)
    function renderStarBannerForm() {
        const banner = adminData.starBanner || Shared.DEFAULT_STAR_BANNER;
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

    async function saveStarBannerSettings() {
        const badgeEl = document.getElementById('banner-badge-input');
        const titleEl = document.getElementById('banner-title-input');
        const subEl = document.getElementById('banner-subtitle-input');
        const giftTitleEl = document.getElementById('banner-gift-title-input');
        const giftSubEl = document.getElementById('banner-gift-subtitle-input');

        const nextBanner = Shared.normalizeStarBanner({
            badge: badgeEl ? badgeEl.value : '',
            title: titleEl ? titleEl.value : '',
            subtitle: subEl ? subEl.value : '',
            giftTitle: giftTitleEl ? giftTitleEl.value : '',
            giftSubtitle: giftSubEl ? giftSubEl.value : ''
        });

        adminData.starBanner = nextBanner;
        adminData = Shared.saveAdminDataLocal(adminData);
        renderStarBannerForm();

        try {
            await Shared.saveStarBannerToFirebase(nextBanner);
            Shared.showToast('Star Task Banner saved to Firebase!', 'success');
        } catch (err) {
            Shared.showToast('Saved locally (Firebase write denied or offline)', 'error');
        }
    }

    async function resetStarBannerSettings() {
        adminData.starBanner = { ...Shared.DEFAULT_STAR_BANNER };
        adminData = Shared.saveAdminDataLocal(adminData);
        renderStarBannerForm();

        try {
            await Shared.saveStarBannerToFirebase(adminData.starBanner);
            Shared.showToast('Banner reset to default', 'info');
        } catch (err) {
            Shared.showToast('Reset locally (Firebase error)', 'error');
        }
    }

    // Shared CRUD + Edit Helpers for Star Tasks & Audio Tasks
    const TASK_CONFIG = {
        tasks: {
            dataKey: 'tasks',
            idPrefix: 'tsk_',
            codePrefix: 'star-',
            titleInput: 'new-task-title',
            urlInput: 'new-task-url',
            codeInput: 'new-task-code',
            headingEl: 'task-form-heading',
            submitBtn: 'btn-add-task',
            cancelBtn: 'btn-cancel-edit-task',
            listEl: 'admin-tasks-list',
            countEl: 'admin-tasks-count',
            paginationEl: 'admin-tasks-pagination',
            addHeading: 'Add Star Task (+50 Stars)',
            editHeading: 'Edit Star Task (+50 Stars)',
            addBtnLabel: 'Add Star Task',
            editBtnLabel: 'Update Star Task',
            emptyMsg: 'No tasks yet. Add your first task above.',
            metaSuffix: '+50 ★',
            editAttr: 'data-edit-task',
            deleteAttr: 'data-delete-task',
            saveRemote: t => Shared.saveTaskToFirebase(t),
            deleteRemote: id => Shared.deleteTaskFromFirebase(id),
            getEditId: () => editingTaskId,
            setEditId: v => { editingTaskId = v; },
            getPage: () => adminTasksPage,
            setPage: v => { adminTasksPage = v; }
        },
        audio: {
            dataKey: 'audioTasks',
            idPrefix: 'aud_',
            codePrefix: 'aud-',
            titleInput: null,
            urlInput: 'new-audio-url',
            codeInput: 'new-audio-code',
            headingEl: 'audio-form-heading',
            submitBtn: 'btn-add-audio-task',
            cancelBtn: 'btn-cancel-edit-audio',
            listEl: 'admin-audio-list',
            countEl: 'admin-audio-count',
            paginationEl: 'admin-audio-pagination',
            addHeading: 'Add Audio Task (Steps 2-4)',
            editHeading: 'Edit Audio Task (Steps 2-4)',
            addBtnLabel: 'Add Audio Task',
            editBtnLabel: 'Update Audio Task',
            emptyMsg: 'No audio tasks yet. Add at least 3 audio links & codes above.',
            metaSuffix: 'Random Audio',
            editAttr: 'data-edit-audio',
            deleteAttr: 'data-delete-audio',
            saveRemote: t => Shared.saveAudioTaskToFirebase(t),
            deleteRemote: id => Shared.deleteAudioTaskFromFirebase(id),
            getEditId: () => editingAudioId,
            setEditId: v => { editingAudioId = v; },
            getPage: () => adminAudioPage,
            setPage: v => { adminAudioPage = v; }
        }
    };

    function generateManagedTaskCode(type) {
        const cfg = TASK_CONFIG[type];
        const code = cfg.codePrefix + Math.floor(100 + Math.random() * 900);
        const input = document.getElementById(cfg.codeInput);
        if (input) input.value = code;
    }

    function resetManagedTaskForm(type) {
        const cfg = TASK_CONFIG[type];
        cfg.setEditId(null);
        const titleEl = cfg.titleInput ? document.getElementById(cfg.titleInput) : null;
        const urlEl = document.getElementById(cfg.urlInput);
        const codeEl = document.getElementById(cfg.codeInput);
        const headingEl = document.getElementById(cfg.headingEl);
        const submitBtn = document.getElementById(cfg.submitBtn);
        const cancelBtn = document.getElementById(cfg.cancelBtn);

        if (titleEl) titleEl.value = '';
        if (urlEl) urlEl.value = '';
        if (codeEl) codeEl.value = '';
        if (headingEl) headingEl.textContent = cfg.addHeading;
        if (submitBtn) submitBtn.textContent = cfg.addBtnLabel;
        if (cancelBtn) cancelBtn.classList.add('hidden');
    }

    function startEditManagedTask(type, itemId) {
        const cfg = TASK_CONFIG[type];
        const list = adminData[cfg.dataKey] || [];
        const item = list.find(t => t.id === itemId);
        if (!item) return;

        cfg.setEditId(item.id);
        const titleEl = cfg.titleInput ? document.getElementById(cfg.titleInput) : null;
        const urlEl = document.getElementById(cfg.urlInput);
        const codeEl = document.getElementById(cfg.codeInput);
        const headingEl = document.getElementById(cfg.headingEl);
        const submitBtn = document.getElementById(cfg.submitBtn);
        const cancelBtn = document.getElementById(cfg.cancelBtn);
        const mainEl = document.getElementById('admin-main');

        if (titleEl) titleEl.value = item.title || '';
        if (urlEl) urlEl.value = item.url || '';
        if (codeEl) codeEl.value = item.code || '';
        if (headingEl) headingEl.textContent = cfg.editHeading;
        if (submitBtn) submitBtn.textContent = cfg.editBtnLabel;
        if (cancelBtn) cancelBtn.classList.remove('hidden');
        if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
        renderManagedTasks(type);
    }

    async function addOrUpdateManagedTask(type) {
        const cfg = TASK_CONFIG[type];
        const titleEl = cfg.titleInput ? document.getElementById(cfg.titleInput) : null;
        const urlEl = document.getElementById(cfg.urlInput);
        const codeEl = document.getElementById(cfg.codeInput);

        const title = titleEl ? titleEl.value.trim() : '';
        const url = urlEl ? urlEl.value.trim() : '';
        const code = codeEl ? codeEl.value.trim() : '';

        if ((cfg.titleInput && !title) || !url || !code) {
            Shared.showToast(cfg.titleInput ? 'Fill Title, URL, and Code' : 'Fill Audio URL and Code', 'error');
            return;
        }
        if (!Shared.isHttpUrl(url)) {
            Shared.showToast('URL must start with http:// or https://', 'error');
            return;
        }

        const list = adminData[cfg.dataKey] || [];
        let targetItem;
        const editId = cfg.getEditId();
        const wasEdit = Boolean(editId);

        if (wasEdit) {
            targetItem = list.find(t => t.id === editId);
            if (targetItem) {
                if (cfg.titleInput) targetItem.title = title;
                targetItem.url = url;
                targetItem.code = code;
                targetItem.updatedAt = Date.now();
            }
        }

        if (!targetItem) {
            targetItem = {
                id: cfg.idPrefix + Date.now(),
                url,
                code,
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            if (cfg.titleInput) targetItem.title = title;
            list.unshift(targetItem);
            adminData[cfg.dataKey] = list;
        }

        adminData = Shared.saveAdminDataLocal(adminData);
        resetManagedTaskForm(type);
        renderManagedTasks(type);

        try {
            await cfg.saveRemote(targetItem);
            updateFirebaseSyncUI('firebase', null);
            Shared.showToast(wasEdit ? 'Updated in Firebase!' : 'Saved to Firebase!', 'success');
        } catch (err) {
            updateFirebaseSyncUI('error', err);
            Shared.showToast('Saved locally (Firebase write error)', 'error');
        }
    }

    async function deleteManagedTask(type, itemId) {
        const cfg = TASK_CONFIG[type];
        if (cfg.getEditId() === itemId) {
            resetManagedTaskForm(type);
        }
        adminData[cfg.dataKey] = (adminData[cfg.dataKey] || []).filter(t => t.id !== itemId);
        adminData = Shared.saveAdminDataLocal(adminData);
        renderManagedTasks(type);

        try {
            await cfg.deleteRemote(itemId);
            Shared.showToast('Task removed', 'info');
        } catch (err) {
            Shared.showToast('Removed locally (Firebase delete error)', 'error');
        }
    }

    function renderManagedTasks(type) {
        const cfg = TASK_CONFIG[type];
        const listEl = document.getElementById(cfg.listEl);
        const countEl = document.getElementById(cfg.countEl);
        const paginationEl = document.getElementById(cfg.paginationEl);
        if (!listEl || !countEl || !paginationEl) return;

        const items = adminData[cfg.dataKey] || [];
        countEl.textContent = items.length;
        listEl.innerHTML = '';

        if (items.length === 0) {
            listEl.innerHTML = `<div class="text-[11px] font-bold text-slate-400 text-center py-2">${cfg.emptyMsg}</div>`;
            paginationEl.innerHTML = '';
            return;
        }

        const totalPages = Math.max(1, Math.ceil(items.length / Shared.ITEMS_PER_PAGE));
        let curPage = cfg.getPage();
        if (curPage > totalPages) {
            curPage = totalPages;
            cfg.setPage(curPage);
        }
        const startIdx = (curPage - 1) * Shared.ITEMS_PER_PAGE;
        const slice = items.slice(startIdx, startIdx + Shared.ITEMS_PER_PAGE);

        slice.forEach(task => {
            const row = document.createElement('div');
            const isEditing = cfg.getEditId() === task.id;
            row.className = `glass-subcard rounded-xl p-2 flex items-center justify-between gap-2 ${isEditing ? 'admin-edit-highlight' : ''}`;
            const safeId = Shared.escapeHtml(task.id);
            const infoHTML = cfg.titleInput
                ? `<div class="text-xs font-extrabold text-slate-900 truncate">${Shared.escapeHtml(task.title)}</div>
                   <div class="text-[10px] font-bold text-orange-600">Code: ${Shared.escapeHtml(task.code)} • ${cfg.metaSuffix}</div>`
                : `<div class="text-xs font-extrabold text-orange-600 truncate">Code: ${Shared.escapeHtml(task.code)}</div>
                   <div class="text-[10px] font-medium text-slate-600 truncate">${Shared.escapeHtml(task.url)}</div>`;
            row.innerHTML = `
                <div class="min-w-0 flex-1 leading-tight">
                    ${infoHTML}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" ${cfg.editAttr}="${safeId}" title="Edit" class="glass-btn glass-btn-green bg-green-600 text-white w-7 h-7 rounded-lg flex items-center justify-center">
                        <i class="fa-solid fa-pen-to-square text-[10px]"></i>
                    </button>
                    <button type="button" ${cfg.deleteAttr}="${safeId}" title="Delete" class="glass-btn glass-btn-tint-green bg-emerald-100 text-green-800 w-7 h-7 rounded-lg flex items-center justify-center">
                        <i class="fa-solid fa-trash text-[10px]"></i>
                    </button>
                </div>
            `;
            listEl.appendChild(row);
        });

        Shared.renderPaginationControls(paginationEl, items.length, curPage, (newPage) => {
            cfg.setPage(newPage);
            renderManagedTasks(type);
        }, 'glass-btn-tint-green');
    }

    function resetTaskEditForm() { resetManagedTaskForm('tasks'); }
    function resetAudioEditForm() { resetManagedTaskForm('audio'); }
    function renderAdminTasks() { renderManagedTasks('tasks'); }
    function renderAdminAudioTasks() { renderManagedTasks('audio'); }

    // Protected Links CRUD + Edit + Eye View Counter (Supports codes like trsd-36, 235353, 235ew4)
    function generateRandomLinkCode() {
        const patterns = [
            () => {
                const letters = 'abcdefghjkmnpqrstuvwxyz';
                let prefix = '';
                for (let i = 0; i < 4; i++) prefix += letters.charAt(Math.floor(Math.random() * letters.length));
                return `${prefix}-${Math.floor(10 + Math.random() * 89)}`;
            },
            () => String(Math.floor(100000 + Math.random() * 899999)),
            () => {
                const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
                let code = '';
                for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
                return code;
            }
        ];
        const pick = patterns[Math.floor(Math.random() * patterns.length)];
        const input = document.getElementById('new-link-code');
        if (input) input.value = pick();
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
        const item = adminData.links.find(l => l.id === linkId);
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

    async function addOrUpdateAdminLink() {
        const urlEl = document.getElementById('new-link-url');
        const codeEl = document.getElementById('new-link-code');

        const url = urlEl ? urlEl.value.trim() : '';
        const code = codeEl ? codeEl.value.trim() : '';

        if (!url || !code) {
            Shared.showToast('Enter both Link URL and Code', 'error');
            return;
        }
        if (!Shared.isHttpUrl(url)) {
            Shared.showToast('Destination URL must start with http:// or https://', 'error');
            return;
        }

        const cleanLower = code.toLowerCase();
        const duplicate = adminData.links.some(
            l => (l.code || '').trim().toLowerCase() === cleanLower && l.id !== editingLinkId
        );
        if (duplicate) {
            Shared.showToast('Code already exists! Generate another', 'error');
            return;
        }

        let targetLink;
        const wasEdit = Boolean(editingLinkId);

        if (wasEdit) {
            targetLink = adminData.links.find(l => l.id === editingLinkId);
            if (targetLink) {
                targetLink.url = url;
                targetLink.code = code;
                targetLink.updatedAt = Date.now();
            }
        }

        if (!targetLink) {
            targetLink = {
                id: 'lnk_' + Date.now(),
                url,
                code,
                openCount: 0,
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            adminData.links.unshift(targetLink);
        }

        adminData = Shared.saveAdminDataLocal(adminData);
        resetLinkEditForm();
        renderAdminLinks();

        try {
            await Shared.saveLinkToFirebase(targetLink, wasEdit);
            Shared.showToast(wasEdit ? `Link updated (${code})` : `Link saved (${code})`, 'success');
        } catch (err) {
            Shared.showToast('Saved locally (Firebase write error)', 'error');
        }
    }

    async function deleteAdminLink(linkId) {
        if (editingLinkId === linkId) {
            resetLinkEditForm();
        }
        adminData.links = adminData.links.filter(l => l.id !== linkId);
        adminData = Shared.saveAdminDataLocal(adminData);
        renderAdminLinks();

        try {
            await Shared.deleteLinkFromFirebase(linkId);
            Shared.showToast('Link deleted', 'info');
        } catch (err) {
            Shared.showToast('Deleted locally (Firebase delete error)', 'error');
        }
    }

    function renderAdminLinks() {
        const listEl = document.getElementById('admin-links-list');
        const countEl = document.getElementById('admin-links-count');
        const totalOpensEl = document.getElementById('admin-links-total-opens');
        const paginationEl = document.getElementById('admin-links-pagination');
        if (!listEl || !countEl || !paginationEl) return;

        countEl.textContent = adminData.links.length;
        if (totalOpensEl) {
            const totalOpens = adminData.links.reduce((sum, item) => sum + (item.openCount || 0), 0);
            totalOpensEl.textContent = totalOpens;
        }
        listEl.innerHTML = '';

        if (adminData.links.length === 0) {
            listEl.innerHTML = '<div class="text-[11px] font-bold text-slate-400 text-center py-2">No links saved yet. Add your first link above.</div>';
            paginationEl.innerHTML = '';
            return;
        }

        const totalPages = Math.max(1, Math.ceil(adminData.links.length / Shared.ITEMS_PER_PAGE));
        if (adminLinksPage > totalPages) adminLinksPage = totalPages;
        const startIdx = (adminLinksPage - 1) * Shared.ITEMS_PER_PAGE;
        const slice = adminData.links.slice(startIdx, startIdx + Shared.ITEMS_PER_PAGE);

        slice.forEach(item => {
            const row = document.createElement('div');
            const isEditing = editingLinkId === item.id;
            row.className = `glass-subcard rounded-xl p-2 flex items-center justify-between gap-2 ${isEditing ? 'admin-edit-highlight' : ''}`;
            const safeId = Shared.escapeHtml(item.id);
            const opens = typeof item.openCount === 'number' ? item.openCount : 0;
            row.innerHTML = `
                <div class="min-w-0 flex-1 leading-tight">
                    <div class="text-xs font-extrabold text-orange-600 tracking-wide truncate">${Shared.escapeHtml(item.code)}</div>
                    <div class="text-[10px] font-medium text-slate-600 truncate">${Shared.escapeHtml(item.url)}</div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <span title="Link Views" data-link-views="${safeId}" class="glass-pill-orange px-2 py-1 rounded-lg text-[10px] font-extrabold flex items-center gap-1">
                        <i class="fa-solid fa-eye text-[9px]"></i>
                        <span>${opens}</span>
                        <span class="text-[9px] font-bold opacity-85">${opens === 1 ? 'view' : 'views'}</span>
                    </span>
                    <button type="button" data-edit-link="${safeId}" title="Edit Link" class="glass-btn glass-btn-green bg-green-600 text-white w-7 h-7 rounded-lg flex items-center justify-center">
                        <i class="fa-solid fa-pen-to-square text-[10px]"></i>
                    </button>
                    <button type="button" data-delete-link="${safeId}" title="Delete Link" class="glass-btn glass-btn-tint-green bg-emerald-100 text-green-800 w-7 h-7 rounded-lg flex items-center justify-center">
                        <i class="fa-solid fa-trash text-[10px]"></i>
                    </button>
                </div>
            `;
            listEl.appendChild(row);
        });

        Shared.renderPaginationControls(paginationEl, adminData.links.length, adminLinksPage, (newPage) => {
            adminLinksPage = newPage;
            renderAdminLinks();
        }, 'glass-btn-tint-green');
    }

    function bindEvents() {
        const loginForm = document.getElementById('admin-login-form');
        const loginBtn = document.getElementById('btn-admin-login');
        const userInput = document.getElementById('admin-user-input');
        const passInput = document.getElementById('admin-pass-input');

        const genTaskCodeBtn = document.getElementById('btn-gen-task-code');
        const addTaskBtn = document.getElementById('btn-add-task');
        const cancelEditTaskBtn = document.getElementById('btn-cancel-edit-task');
        const tasksListEl = document.getElementById('admin-tasks-list');

        const genAudioCodeBtn = document.getElementById('btn-gen-audio-code');
        const addAudioBtn = document.getElementById('btn-add-audio-task');
        const cancelEditAudioBtn = document.getElementById('btn-cancel-edit-audio');
        const audioListEl = document.getElementById('admin-audio-list');

        const saveBannerBtn = document.getElementById('btn-save-star-banner');
        const resetBannerBtn = document.getElementById('btn-reset-star-banner');

        const genLinkCodeBtn = document.getElementById('btn-gen-link-code');
        const addLinkBtn = document.getElementById('btn-add-link');
        const cancelEditLinkBtn = document.getElementById('btn-cancel-edit-link');
        const linksListEl = document.getElementById('admin-links-list');

        const navTasksBtn = document.getElementById('nav-admin-tasks');
        const navAudioBtn = document.getElementById('nav-admin-audio');
        const navLinksBtn = document.getElementById('nav-admin-links');
        const logoutBtn = document.getElementById('btn-admin-logout');

        if (loginForm) {
            loginForm.addEventListener('submit', (event) => {
                event.preventDefault();
                handleAdminLogin();
            });
        } else if (loginBtn) {
            loginBtn.addEventListener('click', handleAdminLogin);
        }

        [userInput, passInput].forEach(input => {
            if (!input || loginForm) return;
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    handleAdminLogin();
                }
            });
        });

        if (genTaskCodeBtn) genTaskCodeBtn.addEventListener('click', () => generateManagedTaskCode('tasks'));
        if (addTaskBtn) addTaskBtn.addEventListener('click', () => addOrUpdateManagedTask('tasks'));
        if (cancelEditTaskBtn) {
            cancelEditTaskBtn.addEventListener('click', () => {
                resetTaskEditForm();
                renderAdminTasks();
            });
        }

        if (genAudioCodeBtn) genAudioCodeBtn.addEventListener('click', () => generateManagedTaskCode('audio'));
        if (addAudioBtn) addAudioBtn.addEventListener('click', () => addOrUpdateManagedTask('audio'));
        if (cancelEditAudioBtn) {
            cancelEditAudioBtn.addEventListener('click', () => {
                resetAudioEditForm();
                renderAdminAudioTasks();
            });
        }

        if (saveBannerBtn) saveBannerBtn.addEventListener('click', saveStarBannerSettings);
        if (resetBannerBtn) resetBannerBtn.addEventListener('click', resetStarBannerSettings);

        if (tasksListEl) {
            tasksListEl.addEventListener('click', (event) => {
                const editBtn = event.target.closest('[data-edit-task]');
                if (editBtn) {
                    const taskId = editBtn.getAttribute('data-edit-task');
                    if (taskId) startEditManagedTask('tasks', taskId);
                    return;
                }
                const delBtn = event.target.closest('[data-delete-task]');
                if (delBtn) {
                    const taskId = delBtn.getAttribute('data-delete-task');
                    if (taskId) deleteManagedTask('tasks', taskId);
                }
            });
        }

        if (audioListEl) {
            audioListEl.addEventListener('click', (event) => {
                const editBtn = event.target.closest('[data-edit-audio]');
                if (editBtn) {
                    const audioId = editBtn.getAttribute('data-edit-audio');
                    if (audioId) startEditManagedTask('audio', audioId);
                    return;
                }
                const delBtn = event.target.closest('[data-delete-audio]');
                if (delBtn) {
                    const audioId = delBtn.getAttribute('data-delete-audio');
                    if (audioId) deleteManagedTask('audio', audioId);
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

        if (navTasksBtn) navTasksBtn.addEventListener('click', () => switchAdminTab('tasks'));
        if (navAudioBtn) navAudioBtn.addEventListener('click', () => switchAdminTab('audio'));
        if (navLinksBtn) navLinksBtn.addEventListener('click', () => switchAdminTab('links'));
        if (logoutBtn) logoutBtn.addEventListener('click', handleAdminLogout);
    }

    global.addEventListener('storage', (event) => {
        if (event.key === Shared.STORAGE_KEY) {
            adminData = Shared.loadAdminDataLocal();
            if (isLoggedIn) {
                if (activeTab === 'tasks') {
                    renderStarBannerForm();
                    renderAdminTasks();
                }
                if (activeTab === 'audio') renderAdminAudioTasks();
                if (activeTab === 'links') renderAdminLinks();
            }
        }
        if (event.key === Shared.USER_PROGRESS_KEY) {
            userProgress = Shared.loadUserProgress();
            Shared.updateHeaderBalances(userProgress);
        }
    });

    function updateFirebaseSyncUI(source, err) {
        const noticeEl = document.getElementById('admin-firebase-notice');
        const noticeTitleEl = document.getElementById('admin-firebase-notice-title');
        const noticeDescEl = document.getElementById('admin-firebase-notice-desc');
        const badgeText = source === 'firebase'
            ? 'Firebase Live'
            : (source === 'error' ? 'Firebase Blocked' : 'Local Cache');

        ['firebase-status-tasks', 'firebase-status-audio', 'firebase-status-links'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = badgeText;
        });

        if (!noticeEl) return;
        const msg = err && (err.code || err.message) ? `${err.code || ''} ${err.message || ''}` : '';
        if (source === 'error' || /permission/i.test(msg)) {
            noticeEl.classList.remove('hidden');
            if (noticeTitleEl) noticeTitleEl.textContent = 'Firebase RTDB Permission Denied';
            if (noticeDescEl) {
                noticeDescEl.textContent = 'admin-ty RTDB rules currently block global read/write. Publish Firebase RTDB rules allowing linkopener so Admin updates sync globally to all users.';
            }
        } else if (source === 'firebase') {
            noticeEl.classList.add('hidden');
        }
    }

    global.addEventListener('DOMContentLoaded', () => {
        bindEvents();
        Shared.updateHeaderBalances(userProgress);
        renderAdminAuthView();

        Shared.subscribeAdminData((nextData, source) => {
            const bannerChanged = JSON.stringify(adminData.starBanner) !== JSON.stringify(nextData.starBanner);
            const tasksChanged = JSON.stringify(adminData.tasks) !== JSON.stringify(nextData.tasks);
            const audioChanged = JSON.stringify(adminData.audioTasks) !== JSON.stringify(nextData.audioTasks);
            const linksChanged = JSON.stringify(adminData.links) !== JSON.stringify(nextData.links);

            adminData = nextData;
            updateFirebaseSyncUI(source, null);
            if (isLoggedIn) {
                if (activeTab === 'tasks') {
                    const activeEl = document.activeElement;
                    const editingBanner = activeEl && typeof activeEl.id === 'string' && activeEl.id.startsWith('banner-');
                    if (bannerChanged && !editingBanner) renderStarBannerForm();
                    if (tasksChanged) renderAdminTasks();
                }
                if (activeTab === 'audio' && audioChanged) {
                    renderAdminAudioTasks();
                }
                if (activeTab === 'links' && linksChanged) {
                    renderAdminLinks();
                }
            }
        }, (err) => {
            updateFirebaseSyncUI('error', err);
        });
    });
})(window);
