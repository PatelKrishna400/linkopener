(function (global) {
    'use strict';

    const STORAGE_KEY = 'linkopener_tma_state_v1';
    const ADMIN_SESSION_KEY = 'linkopener_admin_session_v1';
    const ITEMS_PER_PAGE = 10;
    const DEFAULT_TIMER_SECONDS = 5;

    const DEFAULT_STAR_BANNER = {
        badge: '+50 Stars / Task',
        title: 'Star Earning Tasks',
        subtitle: '500 Stars = 10 Coins',
        giftTitle: '500 Stars = 10 Coins Gift',
        giftSubtitle: 'Auto-converts at 500 Stars'
    };

    const DEFAULT_SPONSOR_ADS = [
        {
            id: 'ad_1',
            title: 'Sponsor Offer #1 — Fast Cloud Storage',
            links: ['https://example.com/ad1', '', ''],
            timerSeconds: 5
        },
        {
            id: 'ad_2',
            title: 'Sponsor Offer #2 — HD Video Player',
            links: ['https://example.com/ad2', '', ''],
            timerSeconds: 5
        },
        {
            id: 'ad_3',
            title: 'Sponsor Offer #3 — Daily Rewards App',
            links: ['https://example.com/ad3', '', ''],
            timerSeconds: 5
        },
        {
            id: 'ad_4',
            title: 'Sponsor Offer #4 — Secure VPN Shield',
            links: ['https://example.com/ad4', '', ''],
            timerSeconds: 5
        },
        {
            id: 'ad_5',
            title: 'Sponsor Offer #5 — Final Unlock Verification',
            links: ['https://example.com/ad5', '', ''],
            timerSeconds: 5
        }
    ];

    const DEFAULT_STATE = {
        stars: 0,
        coins: 1,
        milestoneOpens: 0,
        demoTasksCleaned: true,
        adsV2Migrated: true,
        starBanner: { ...DEFAULT_STAR_BANNER },
        links: [
            { id: 'lnk_1', code: 'MOVIE01', url: 'https://example.com/movie-hd-link' }
        ],
        tasks: [],
        sponsorAds: DEFAULT_SPONSOR_ADS
    };

    let toastTimeout = null;

    function cloneDefaultState() {
        return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }

    function normalizeAdLinks(ad) {
        if (Array.isArray(ad.links)) {
            return [0, 1, 2].map(i => (typeof ad.links[i] === 'string' ? ad.links[i].trim() : ''));
        }
        const single = typeof ad.link === 'string' ? ad.link.trim() : '';
        return [single, '', ''];
    }

    function normalizeTimerSeconds(val) {
        const num = parseInt(val, 10);
        if (Number.isNaN(num) || num < 1) return DEFAULT_TIMER_SECONDS;
        return Math.min(num, 300);
    }

    function normalizeAd(ad, idx) {
        if (!ad || typeof ad !== 'object') {
            return {
                id: `ad_${Date.now()}_${idx}`,
                title: `Sponsor Offer #${idx + 1}`,
                links: ['', '', ''],
                timerSeconds: DEFAULT_TIMER_SECONDS
            };
        }
        return {
            id: typeof ad.id === 'string' && ad.id ? ad.id : `ad_${Date.now()}_${idx}`,
            title: typeof ad.title === 'string' ? ad.title : '',
            links: normalizeAdLinks(ad),
            timerSeconds: normalizeTimerSeconds(ad.timerSeconds)
        };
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

    function isLegacyDemoTask(task) {
        if (!task || typeof task !== 'object') return false;
        return (task.id === 'tsk_1' && task.code === 'STAR50')
            || (task.id === 'tsk_2' && task.code === 'BONUS50');
    }

    function normalizeState(raw) {
        const defaults = cloneDefaultState();
        if (!raw || typeof raw !== 'object') return defaults;

        let tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
        if (raw.demoTasksCleaned !== true) {
            tasks = tasks.filter(t => !isLegacyDemoTask(t));
        }

        let sponsorAds = Array.isArray(raw.sponsorAds)
            ? raw.sponsorAds.map((ad, idx) => normalizeAd(ad, idx))
            : JSON.parse(JSON.stringify(DEFAULT_SPONSOR_ADS));

        if (raw.adsV2Migrated !== true && sponsorAds.length < 5) {
            for (let i = sponsorAds.length; i < 5; i++) {
                sponsorAds.push(JSON.parse(JSON.stringify(DEFAULT_SPONSOR_ADS[i])));
            }
        }

        return {
            stars: typeof raw.stars === 'number' && !Number.isNaN(raw.stars) ? raw.stars : defaults.stars,
            coins: typeof raw.coins === 'number' && !Number.isNaN(raw.coins) ? raw.coins : defaults.coins,
            milestoneOpens: typeof raw.milestoneOpens === 'number' && !Number.isNaN(raw.milestoneOpens)
                ? raw.milestoneOpens
                : defaults.milestoneOpens,
            demoTasksCleaned: true,
            adsV2Migrated: true,
            starBanner: normalizeStarBanner(raw.starBanner),
            links: Array.isArray(raw.links) ? raw.links : defaults.links,
            tasks,
            sponsorAds
        };
    }

    function getAdActiveLinks(ad) {
        if (!ad) return [];
        const list = Array.isArray(ad.links) ? ad.links : [ad.link || ''];
        return list.map(l => (typeof l === 'string' ? l.trim() : '')).filter(Boolean);
    }

    function getActiveSponsorAds(state) {
        if (!state || !Array.isArray(state.sponsorAds)) return [];
        return state.sponsorAds.filter(ad => getAdActiveLinks(ad).length > 0);
    }

    function initTelegramWebApp() {
        try {
            if (global.Telegram && global.Telegram.WebApp) {
                global.Telegram.WebApp.ready();
                global.Telegram.WebApp.expand();
            }
        } catch (err) {
            console.warn('Telegram WebApp SDK fallback mode');
        }
    }

    function loadAppState() {
        try {
            const raw = global.localStorage.getItem(STORAGE_KEY);
            if (!raw) return cloneDefaultState();
            const parsed = JSON.parse(raw);
            return normalizeState(parsed);
        } catch (err) {
            return cloneDefaultState();
        }
    }

    function saveAppState(state) {
        const normalized = normalizeState(state);
        try {
            global.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch (err) {
            console.warn('Storage save skipped');
        }
        return normalized;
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
            iconEl.className = 'fa-solid fa-circle-exclamation text-blue-700';
        } else {
            iconEl.className = 'fa-solid fa-circle-info text-sky-500';
        }

        banner.classList.remove('opacity-0', '-translate-y-2');
        banner.classList.add('opacity-100', 'translate-y-0');

        if (toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            banner.classList.remove('opacity-100', 'translate-y-0');
            banner.classList.add('opacity-0', '-translate-y-2');
        }, 2600);
    }

    function renderPaginationControls(container, totalItems, currentPage, onPageChange) {
        if (!container) return;
        container.innerHTML = '';
        if (totalItems <= ITEMS_PER_PAGE) return;

        const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
        const remainingNext = Math.max(0, totalItems - currentPage * ITEMS_PER_PAGE);

        const prevBtn = global.document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'glass-btn glass-btn-frost px-2.5 py-1 rounded-lg text-[10px] font-extrabold disabled:opacity-40';
        prevBtn.textContent = 'Prev';
        prevBtn.disabled = currentPage <= 1;
        prevBtn.onclick = () => onPageChange(currentPage - 1);

        const label = global.document.createElement('span');
        label.className = 'text-[10px] font-bold text-slate-600';
        label.textContent = remainingNext > 0
            ? `Page ${currentPage}/${totalPages} (+${remainingNext} other in next page)`
            : `Page ${currentPage}/${totalPages}`;

        const nextBtn = global.document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'glass-btn glass-btn-frost px-2.5 py-1 rounded-lg text-[10px] font-extrabold disabled:opacity-40';
        nextBtn.textContent = 'Next';
        nextBtn.disabled = currentPage >= totalPages;
        nextBtn.onclick = () => onPageChange(currentPage + 1);

        container.appendChild(prevBtn);
        container.appendChild(label);
        container.appendChild(nextBtn);
    }

    async function copyTextToClipboard(text) {
        if (!text) return false;
        try {
            if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
                await global.navigator.clipboard.writeText(text);
                return true;
            }
        } catch (err) {
            // Fall through to execCommand copy
        }

        try {
            const temp = global.document.createElement('textarea');
            temp.value = text;
            temp.setAttribute('readonly', '');
            temp.style.position = 'fixed';
            temp.style.opacity = '0';
            global.document.body.appendChild(temp);
            temp.select();
            const ok = global.document.execCommand('copy');
            global.document.body.removeChild(temp);
            return ok;
        } catch (err) {
            return false;
        }
    }

    function isHttpUrl(url) {
        return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
    }

    function openExternalUrl(url) {
        if (!isHttpUrl(url)) return false;
        global.open(url.trim(), '_blank', 'noopener,noreferrer');
        return true;
    }

    function updateHeaderBalances(state) {
        const headerStars = global.document.getElementById('header-stars-count');
        const headerCoins = global.document.getElementById('header-coins-count');
        if (headerStars) headerStars.textContent = state.stars;
        if (headerCoins) headerCoins.textContent = state.coins;
    }

    global.LinkOpenerShared = {
        STORAGE_KEY,
        ITEMS_PER_PAGE,
        DEFAULT_TIMER_SECONDS,
        DEFAULT_STAR_BANNER,
        initTelegramWebApp,
        cloneDefaultState,
        normalizeAd,
        normalizeStarBanner,
        normalizeState,
        getAdActiveLinks,
        getActiveSponsorAds,
        loadAppState,
        saveAppState,
        isAdminSessionActive,
        setAdminSessionActive,
        escapeHtml,
        showToast,
        renderPaginationControls,
        copyTextToClipboard,
        isHttpUrl,
        openExternalUrl,
        updateHeaderBalances
    };
})(window);
