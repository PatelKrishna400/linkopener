(function (global) {
    'use strict';

    const STORAGE_KEY = 'linkopener_tma_state_v2';
    const USER_PROGRESS_KEY = 'linkopener_user_progress_v2';
    const ADMIN_SESSION_KEY = 'linkopener_admin_session_v1';
    const ITEMS_PER_PAGE = 10;
    const ADMIN_AUTH_SALT = 'e3bd076aea626bb541c4fd523a3ee4df';
    const ADMIN_AUTH_DIGEST = '71eef3ae01ce19c75758bf51c4614ebf43971b4137e4b02951ae84b88e339393';

    const FIREBASE_CONFIG = {
        apiKey: 'AIzaSyAJPNdUTeA5nxjhZiQoo7OzO0tJ-QdU5uM',
        authDomain: 'admin-ty.firebaseapp.com',
        databaseURL: 'https://admin-ty-default-rtdb.firebaseio.com',
        projectId: 'admin-ty',
        storageBucket: 'admin-ty.firebasestorage.app',
        messagingSenderId: '1034033351110',
        appId: '1:1034033351110:web:22ead926f599637d90cac7',
        measurementId: 'G-1CXYZBBDXC'
    };

    const AD_LINKS_POOL = [
        'https://uplcm.com/4/12169313',
        'https://uplcm.com/4/12169338',
        'https://uplcm.com/4/12169321',
        'https://uplcm.com/4/12169324',
        'https://uplcm.com/4/12169336',
        'https://uplcm.com/4/11834220',
        'https://uplcm.com/4/12169323',
        'https://uplcm.com/4/11616083',
        'https://uplcm.com/4/12169326'
    ];

    const DEFAULT_STAR_BANNER = {
        badge: '+50 Stars / Task',
        title: 'Star Earning Tasks',
        subtitle: '500 Stars = 10 Coins',
        giftTitle: '500 Stars = 10 Coins Gift',
        giftSubtitle: 'Auto-converts at 500 Stars'
    };

    const DEFAULT_ADMIN_DATA = {
        starBanner: { ...DEFAULT_STAR_BANNER },
        links: [],
        tasks: []
    };

    const DEFAULT_USER_PROGRESS = {
        stars: 0,
        coins: 1,
        milestoneOpens: 0,
        adWatchedTaskIds: [],
        completedTaskIds: []
    };

    let firebaseDb = null;
    let firebaseReady = false;
    let toastTimeout = null;
    let fixedLayoutInitialized = false;
    let fixedViewportWidth = 0;
    let fixedViewportHeight = 0;

    function applyFixedViewportVars(width, height) {
        const root = global.document && global.document.documentElement;
        if (!root || !root.style) return;
        if (width > 0) root.style.setProperty('--fixed-vw', `${width}px`);
        if (height > 0) root.style.setProperty('--fixed-vh', `${height}px`);
    }

    function isTextInputFocused() {
        const el = global.document && global.document.activeElement;
        if (!el) return false;
        return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || Boolean(el.isContentEditable);
    }

    function initFixedViewportLayout() {
        if (fixedLayoutInitialized) return;
        fixedLayoutInitialized = true;

        fixedViewportWidth = global.innerWidth || 0;
        fixedViewportHeight = global.innerHeight || 0;
        applyFixedViewportVars(fixedViewportWidth, fixedViewportHeight);

        global.addEventListener('resize', () => {
            const nextWidth = global.innerWidth || 0;
            const nextHeight = global.innerHeight || 0;
            const widthChanged = Math.abs(nextWidth - fixedViewportWidth) > 2;

            // Keep 9:16 frame locked when mobile virtual keyboard shrinks viewport height
            if (!widthChanged && isTextInputFocused() && nextHeight < fixedViewportHeight) {
                return;
            }

            fixedViewportWidth = nextWidth;
            fixedViewportHeight = nextHeight;
            applyFixedViewportVars(fixedViewportWidth, fixedViewportHeight);
        });

        global.addEventListener('orientationchange', () => {
            setTimeout(() => {
                fixedViewportWidth = global.innerWidth || 0;
                fixedViewportHeight = global.innerHeight || 0;
                applyFixedViewportVars(fixedViewportWidth, fixedViewportHeight);
            }, 180);
        });

        global.addEventListener('scroll', () => {
            if (global.scrollX !== 0 || global.scrollY !== 0) {
                global.scrollTo(0, 0);
            }
        });
    }

    function initFirebase() {
        if (firebaseReady) return firebaseDb;
        try {
            if (!global.firebase || typeof global.firebase.initializeApp !== 'function') {
                return null;
            }
            if (!global.firebase.apps || global.firebase.apps.length === 0) {
                global.firebase.initializeApp(FIREBASE_CONFIG);
            }
            if (typeof global.firebase.analytics === 'function'
                && global.location
                && /^https?:$/i.test(global.location.protocol)) {
                try {
                    global.firebase.analytics();
                } catch (err) {
                    console.warn('Firebase Analytics skipped');
                }
            }
            if (typeof global.firebase.database === 'function') {
                firebaseDb = global.firebase.database();
                firebaseReady = true;
            }
        } catch (err) {
            console.warn('Firebase init fallback:', err && err.message ? err.message : err);
        }
        return firebaseDb;
    }

    function getTelegramUserId() {
        try {
            const user = global.Telegram && global.Telegram.WebApp && global.Telegram.WebApp.initDataUnsafe
                ? global.Telegram.WebApp.initDataUnsafe.user
                : null;
            return user && user.id ? String(user.id) : null;
        } catch (err) {
            return null;
        }
    }

    function initTelegramWebApp() {
        initFixedViewportLayout();
        try {
            if (global.Telegram && global.Telegram.WebApp) {
                global.Telegram.WebApp.ready();
                global.Telegram.WebApp.expand();
                if (typeof global.Telegram.WebApp.disableVerticalSwipes === 'function') {
                    global.Telegram.WebApp.disableVerticalSwipes();
                }
            }
        } catch (err) {
            console.warn('Telegram WebApp SDK fallback mode');
        }
    }

    function sha256Hex(str) {
        const utf8 = unescape(encodeURIComponent(str));
        const words = [];
        for (let i = 0; i < utf8.length; i++) {
            words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
        }
        const bitLen = utf8.length * 8;
        words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
        words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

        const K = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ];
        const H = [
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
        ];

        const W = new Array(64);
        const rotr = (n, x) => (x >>> n) | (x << (32 - n));

        for (let i = 0; i < words.length; i += 16) {
            let [a, b, c, d, e, f, g, h] = H;
            for (let t = 0; t < 64; t++) {
                if (t < 16) {
                    W[t] = words[i + t] | 0;
                } else {
                    const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
                    const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
                    W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
                }
                const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
                const ch = (e & f) ^ ((~e) & g);
                const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
                const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const temp2 = (S0 + maj) | 0;
                h = g;
                g = f;
                f = e;
                e = (d + temp1) | 0;
                d = c;
                c = b;
                b = a;
                a = (temp1 + temp2) | 0;
            }
            H[0] = (H[0] + a) | 0;
            H[1] = (H[1] + b) | 0;
            H[2] = (H[2] + c) | 0;
            H[3] = (H[3] + d) | 0;
            H[4] = (H[4] + e) | 0;
            H[5] = (H[5] + f) | 0;
            H[6] = (H[6] + g) | 0;
            H[7] = (H[7] + h) | 0;
        }

        return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
    }

    function timingSafeEqualHex(a, b) {
        if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
            return false;
        }
        let diff = 0;
        for (let i = 0; i < a.length; i++) {
            diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
        }
        return diff === 0;
    }

    function verifyAdminCredentials(user, pass) {
        const cleanUser = typeof user === 'string' ? user.trim().toLowerCase() : '';
        const cleanPass = typeof pass === 'string' ? pass.trim() : '';
        if (!cleanUser || !cleanPass) return false;

        let digest = `${ADMIN_AUTH_SALT}:${cleanUser}:${cleanPass}`;
        for (let i = 0; i < 5000; i++) {
            digest = sha256Hex(`${ADMIN_AUTH_SALT}|${digest}`);
        }
        return timingSafeEqualHex(digest, ADMIN_AUTH_DIGEST);
    }

    function isAdminSessionActive() {
        try {
            return global.sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
        } catch (err) {
            return false;
        }
    }

    function setAdminSessionActive(active) {
        try {
            if (active) {
                global.sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
            } else {
                global.sessionStorage.removeItem(ADMIN_SESSION_KEY);
            }
        } catch (err) {
            console.warn('Session storage skipped');
        }
    }

    function normalizeStarBanner(rawBanner) {
        if (!rawBanner || typeof rawBanner !== 'object') {
            return { ...DEFAULT_STAR_BANNER };
        }
        return {
            badge: typeof rawBanner.badge === 'string' && rawBanner.badge.trim()
                ? rawBanner.badge.trim()
                : DEFAULT_STAR_BANNER.badge,
            title: typeof rawBanner.title === 'string' && rawBanner.title.trim()
                ? rawBanner.title.trim()
                : DEFAULT_STAR_BANNER.title,
            subtitle: typeof rawBanner.subtitle === 'string' && rawBanner.subtitle.trim()
                ? rawBanner.subtitle.trim()
                : DEFAULT_STAR_BANNER.subtitle,
            giftTitle: typeof rawBanner.giftTitle === 'string' && rawBanner.giftTitle.trim()
                ? rawBanner.giftTitle.trim()
                : DEFAULT_STAR_BANNER.giftTitle,
            giftSubtitle: typeof rawBanner.giftSubtitle === 'string' && rawBanner.giftSubtitle.trim()
                ? rawBanner.giftSubtitle.trim()
                : DEFAULT_STAR_BANNER.giftSubtitle
        };
    }

    function normalizeLink(raw, fallbackKey) {
        if (!raw || typeof raw !== 'object') return null;
        const id = typeof raw.id === 'string' && raw.id ? raw.id : String(fallbackKey || '');
        const code = typeof raw.code === 'string' ? raw.code.trim() : '';
        const url = typeof raw.url === 'string' ? raw.url.trim() : '';
        if (!id || !code || !url) return null;
        const openCount = typeof raw.openCount === 'number' && !Number.isNaN(raw.openCount) && raw.openCount >= 0
            ? raw.openCount
            : 0;
        return {
            id,
            code,
            url,
            openCount,
            createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
            updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
        };
    }

    function normalizeTask(raw, fallbackKey) {
        if (!raw || typeof raw !== 'object') return null;
        const id = typeof raw.id === 'string' && raw.id ? raw.id : String(fallbackKey || '');
        const title = typeof raw.title === 'string' ? raw.title.trim() : '';
        const url = typeof raw.url === 'string' ? raw.url.trim() : '';
        const code = typeof raw.code === 'string' ? raw.code.trim() : '';
        if (!id || !title || !url || !code) return null;
        return {
            id,
            title,
            url,
            code,
            createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
            updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
        };
    }

    function mapObjectOrArray(collection, normalizer) {
        if (!collection) return [];
        const entries = Array.isArray(collection)
            ? collection.map((item, idx) => [item && item.id ? item.id : `item_${idx}`, item])
            : Object.entries(collection);

        const list = [];
        entries.forEach(([key, val]) => {
            const item = normalizer(val, key);
            if (item) list.push(item);
        });

        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        return list;
    }

    function normalizeAdminData(raw) {
        if (!raw || typeof raw !== 'object') {
            return JSON.parse(JSON.stringify(DEFAULT_ADMIN_DATA));
        }
        return {
            starBanner: normalizeStarBanner(raw.starBanner),
            links: mapObjectOrArray(raw.links, normalizeLink),
            tasks: mapObjectOrArray(raw.tasks, normalizeTask)
        };
    }

    function loadAdminDataLocal() {
        try {
            const raw = global.localStorage.getItem(STORAGE_KEY);
            if (!raw) return JSON.parse(JSON.stringify(DEFAULT_ADMIN_DATA));
            return normalizeAdminData(JSON.parse(raw));
        } catch (err) {
            return JSON.parse(JSON.stringify(DEFAULT_ADMIN_DATA));
        }
    }

    function saveAdminDataLocal(adminData) {
        const normalized = normalizeAdminData(adminData);
        try {
            global.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch (err) {
            console.warn('Local admin cache skipped');
        }
        return normalized;
    }

    function normalizeUserProgress(raw) {
        if (!raw || typeof raw !== 'object') {
            return { ...DEFAULT_USER_PROGRESS, adWatchedTaskIds: [], completedTaskIds: [] };
        }
        return {
            stars: typeof raw.stars === 'number' && !Number.isNaN(raw.stars) ? raw.stars : 0,
            coins: typeof raw.coins === 'number' && !Number.isNaN(raw.coins) ? raw.coins : 1,
            milestoneOpens: typeof raw.milestoneOpens === 'number' && !Number.isNaN(raw.milestoneOpens) ? raw.milestoneOpens : 0,
            adWatchedTaskIds: Array.isArray(raw.adWatchedTaskIds) ? raw.adWatchedTaskIds : [],
            completedTaskIds: Array.isArray(raw.completedTaskIds) ? raw.completedTaskIds : []
        };
    }

    function loadUserProgress() {
        try {
            const raw = global.localStorage.getItem(USER_PROGRESS_KEY);
            if (!raw) return normalizeUserProgress(null);
            return normalizeUserProgress(JSON.parse(raw));
        } catch (err) {
            return normalizeUserProgress(null);
        }
    }

    function saveUserProgress(progress) {
        const normalized = normalizeUserProgress(progress);
        try {
            global.localStorage.setItem(USER_PROGRESS_KEY, JSON.stringify(normalized));
        } catch (err) {
            console.warn('User progress save skipped');
        }

        const db = initFirebase();
        const tgId = getTelegramUserId();
        if (db && tgId) {
            db.ref(`linkopener/users/${tgId}`).set(normalized).catch(err => {
                console.warn('Firebase user sync skipped:', err && err.message ? err.message : err);
            });
        }
        return normalized;
    }

    function syncUserProgressFromFirebase(onUpdate) {
        const db = initFirebase();
        const tgId = getTelegramUserId();
        if (!db || !tgId) return;

        db.ref(`linkopener/users/${tgId}`).once('value').then(snapshot => {
            const val = snapshot.val();
            if (val && typeof val === 'object') {
                const normalized = normalizeUserProgress(val);
                try {
                    global.localStorage.setItem(USER_PROGRESS_KEY, JSON.stringify(normalized));
                } catch (err) {
                    // ignore
                }
                if (typeof onUpdate === 'function') onUpdate(normalized);
            }
        }).catch(err => {
            console.warn('Firebase user read skipped:', err && err.message ? err.message : err);
        });
    }

    function subscribeAdminData(onData, onError) {
        const db = initFirebase();
        if (!db) {
            if (typeof onData === 'function') onData(loadAdminDataLocal(), 'local');
            return function () {};
        }

        const cached = loadAdminDataLocal();
        const stateSnapshot = {
            starBanner: cached.starBanner,
            links: cached.links,
            tasks: cached.tasks
        };
        let initialEmitted = false;

        const emit = () => {
            initialEmitted = true;
            const normalized = saveAdminDataLocal(stateSnapshot);
            if (typeof onData === 'function') onData(normalized, 'firebase');
        };

        const linksRef = db.ref('linkopener/links');
        const tasksRef = db.ref('linkopener/tasks');
        const bannerRef = db.ref('linkopener/starBanner');

        const onLinks = snap => {
            stateSnapshot.links = mapObjectOrArray(snap.val() || {}, normalizeLink);
            emit();
        };
        const onTasks = snap => {
            stateSnapshot.tasks = mapObjectOrArray(snap.val() || {}, normalizeTask);
            emit();
        };
        const onBanner = snap => {
            stateSnapshot.starBanner = normalizeStarBanner(snap.val() || DEFAULT_STAR_BANNER);
            emit();
        };

        const errorHandler = err => {
            console.warn('Firebase read error:', err && err.message ? err.message : err);
            if (!initialEmitted && typeof onData === 'function') {
                onData(loadAdminDataLocal(), 'local');
            }
            if (typeof onError === 'function') onError(err);
        };

        linksRef.on('value', onLinks, errorHandler);
        tasksRef.on('value', onTasks, errorHandler);
        bannerRef.on('value', onBanner, errorHandler);

        return function unsubscribe() {
            linksRef.off('value', onLinks);
            tasksRef.off('value', onTasks);
            bannerRef.off('value', onBanner);
        };
    }

    async function saveLinkToFirebase(linkObj, isUpdate = false) {
        const db = initFirebase();
        const payload = {
            id: linkObj.id,
            code: linkObj.code,
            url: linkObj.url,
            openCount: typeof linkObj.openCount === 'number' ? linkObj.openCount : 0,
            createdAt: linkObj.createdAt || Date.now(),
            updatedAt: Date.now()
        };

        if (db) {
            if (isUpdate) {
                await db.ref(`linkopener/links/${payload.id}`).update({
                    code: payload.code,
                    url: payload.url,
                    updatedAt: payload.updatedAt
                });
            } else {
                await db.ref(`linkopener/links/${payload.id}`).set(payload);
            }
        }
        return payload;
    }

    async function deleteLinkFromFirebase(linkId) {
        const db = initFirebase();
        if (db) {
            await db.ref(`linkopener/links/${linkId}`).remove();
        }
    }

    async function incrementLinkOpenCount(linkId) {
        if (!linkId) return;
        const local = loadAdminDataLocal();
        const idx = local.links.findIndex(l => l.id === linkId);
        if (idx !== -1) {
            local.links[idx].openCount = (local.links[idx].openCount || 0) + 1;
            saveAdminDataLocal(local);
        }

        const db = initFirebase();
        if (db) {
            try {
                await db.ref(`linkopener/links/${linkId}/openCount`).transaction(curr => (curr || 0) + 1);
            } catch (err) {
                console.warn('Firebase openCount update failed:', err && err.message ? err.message : err);
            }
        }
    }

    async function saveTaskToFirebase(taskObj) {
        const db = initFirebase();
        const payload = {
            id: taskObj.id,
            title: taskObj.title,
            url: taskObj.url,
            code: taskObj.code,
            createdAt: taskObj.createdAt || Date.now(),
            updatedAt: Date.now()
        };

        if (db) {
            await db.ref(`linkopener/tasks/${payload.id}`).set(payload);
        }
        return payload;
    }

    async function deleteTaskFromFirebase(taskId) {
        const db = initFirebase();
        if (db) {
            await db.ref(`linkopener/tasks/${taskId}`).remove();
        }
    }

    async function saveStarBannerToFirebase(bannerObj) {
        const normalized = normalizeStarBanner(bannerObj);
        const db = initFirebase();
        if (db) {
            await db.ref('linkopener/starBanner').set(normalized);
        }
        return normalized;
    }

    function getRandomAdLink() {
        const idx = Math.floor(Math.random() * AD_LINKS_POOL.length);
        return AD_LINKS_POOL[idx];
    }

    function triggerRewardedAd(onReward) {
        try {
            if (typeof global.show_12450494 === 'function') {
                return Promise.resolve(global.show_12450494()).then(() => {
                    if (typeof global.alert === 'function') {
                        global.alert('You have seen an ad!');
                    }
                    if (typeof onReward === 'function') onReward();
                    return true;
                }).catch(err => {
                    console.warn('Rewarded ad skipped/failed:', err);
                    showToast('Ad did not complete. Please try again.', 'error');
                    return false;
                });
            }
        } catch (err) {
            console.warn('Rewarded ad error:', err);
            showToast('Ad could not load. Please try again.', 'error');
            return Promise.resolve(false);
        }

        if (typeof onReward === 'function') onReward();
        return Promise.resolve(true);
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function showToast(message, type = 'info') {
        const banner = global.document.getElementById('toast-banner');
        const msgEl = global.document.getElementById('toast-message');
        const iconEl = global.document.getElementById('toast-icon');
        if (!banner || !msgEl || !iconEl) return;

        msgEl.textContent = message;
        if (type === 'success') {
            iconEl.className = 'fa-solid fa-circle-check text-emerald-600';
        } else if (type === 'error') {
            iconEl.className = 'fa-solid fa-circle-exclamation text-orange-600';
        } else {
            iconEl.className = 'fa-solid fa-circle-info text-amber-500';
        }

        banner.classList.remove('opacity-0', '-translate-y-2');
        banner.classList.add('opacity-100', 'translate-y-0');

        if (toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            banner.classList.remove('opacity-100', 'translate-y-0');
            banner.classList.add('opacity-0', '-translate-y-2');
        }, 2600);
    }

    function renderPaginationControls(container, totalItems, currentPage, onPageChange, btnClass = 'glass-btn-tint-green') {
        if (!container) return;
        container.innerHTML = '';
        if (totalItems <= ITEMS_PER_PAGE) return;

        const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
        const safePage = Math.max(1, Math.min(currentPage, totalPages));
        const remainingNext = Math.max(0, totalItems - safePage * ITEMS_PER_PAGE);

        const prevBtn = global.document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = `glass-btn ${btnClass} bg-emerald-100 text-green-800 px-2.5 py-1 rounded-lg text-[10px] font-extrabold disabled:opacity-40`;
        prevBtn.textContent = 'Prev';
        prevBtn.disabled = safePage <= 1;
        prevBtn.onclick = () => onPageChange(safePage - 1);

        const label = global.document.createElement('span');
        label.className = 'text-[10px] font-bold text-slate-600';
        label.textContent = remainingNext > 0
            ? `Page ${safePage}/${totalPages} (+${remainingNext} other in next page)`
            : `Page ${safePage}/${totalPages}`;

        const nextBtn = global.document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = `glass-btn ${btnClass} bg-emerald-100 text-green-800 px-2.5 py-1 rounded-lg text-[10px] font-extrabold disabled:opacity-40`;
        nextBtn.textContent = 'Next';
        nextBtn.disabled = safePage >= totalPages;
        nextBtn.onclick = () => onPageChange(safePage + 1);

        container.appendChild(prevBtn);
        container.appendChild(label);
        container.appendChild(nextBtn);
    }

    function isHttpUrl(url) {
        return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
    }

    function openExternalUrl(url) {
        if (!isHttpUrl(url)) return false;
        global.open(url.trim(), '_blank', 'noopener,noreferrer');
        return true;
    }

    function updateHeaderBalances(progress) {
        const headerStars = global.document.getElementById('header-stars-count');
        const headerCoins = global.document.getElementById('header-coins-count');
        if (headerStars) headerStars.textContent = progress.stars;
        if (headerCoins) headerCoins.textContent = progress.coins;
    }

    global.LinkOpenerShared = {
        STORAGE_KEY,
        USER_PROGRESS_KEY,
        ITEMS_PER_PAGE,
        AD_LINKS_POOL,
        DEFAULT_STAR_BANNER,
        initFirebase,
        initTelegramWebApp,
        verifyAdminCredentials,
        isAdminSessionActive,
        setAdminSessionActive,
        normalizeStarBanner,
        normalizeAdminData,
        loadAdminDataLocal,
        saveAdminDataLocal,
        loadUserProgress,
        saveUserProgress,
        syncUserProgressFromFirebase,
        subscribeAdminData,
        saveLinkToFirebase,
        deleteLinkFromFirebase,
        incrementLinkOpenCount,
        saveTaskToFirebase,
        deleteTaskFromFirebase,
        saveStarBannerToFirebase,
        getRandomAdLink,
        triggerRewardedAd,
        escapeHtml,
        showToast,
        renderPaginationControls,
        isHttpUrl,
        openExternalUrl,
        updateHeaderBalances
    };
})(window);
