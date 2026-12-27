// /js/cabinet.js
(function () {
  const STORAGE_KEY = 'cabinet_auth_v1';

  const FEATURE_FLAGS = {
    stories: false,
    wallet: false,
  };

  const DEFAULT_GUEST_DATA = {
    roleBadge: 'Version 1.0',
    authLabel: 'Guest Preview',
    ctaLabel: 'Sign In',
  };

  const DEFAULT_LIVE_DATA = {
    role: 'Rider',
    userName: 'Tunde',
    authLabel: 'Signed In',
    ctaLabel: 'Sign Out',
    stats: {
      activeTrips: 3,
      completed: 48,
      onTimeRate: '98.4%',
    },
    homeSummary: 'Home: stats and live trips are active for your signed-in session.',
    dispatchSummary: 'Live pickup and drop-off assignments are synced with your session.',
    profileSummary: 'Verified member session active with instant role switching.',
    storySummary: 'Priority corridor alerts and merchant notes are now unlocked for your account.',
    walletBalance: '₦124,500.00',
  };

  function createCabinetController(options = {}) {
    const body = options.body || document.body;
    const authBtn = options.authBtn || document.getElementById('authToggleBtn');
    const authLabel = options.authLabel || body.querySelector('[data-auth-label]');
    const roleBadge = options.roleBadge || body.querySelector('[data-role-badge]');
    const navButtons = Array.from(
      options.navButtons || document.querySelectorAll('.cabinet-nav button[data-s]')
    );
    const sections = Array.from(
      options.sections || document.querySelectorAll('.cabinet-main .sec')
    );

    // Snapshot initial "Coming Soon" text so sign-out/disable restores it cleanly
    const soonSnapshots = new Map();
    body.querySelectorAll('[data-coming-soon]').forEach((card) => {
      const key = card.getAttribute('data-coming-soon');
      const section = card.closest('.sec');
      const badge = section ? section.querySelector('.cabinet-badge') : null;
      const tag = card.querySelector('.cabinet-tag');
      const copy = card.querySelector('p');

      soonSnapshots.set(key, {
        cardClass: card.className,
        badgeText: badge ? badge.textContent : '',
        badgeClass: badge ? badge.className : '',
        tagText: tag ? tag.textContent : '',
        tagClass: tag ? tag.className : '',
        copyText: copy ? copy.textContent : '',
        copyClass: copy ? copy.className : '',
      });
    });

    const state = {
      auth: readSavedAuth(),
      section: getInitialSection(navButtons),
      features: { ...FEATURE_FLAGS, ...(options.features || {}) },
      payload: { ...DEFAULT_LIVE_DATA },
      bound: false,
    };

    function readSavedAuth() {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('auth') === '1') return 'authenticated';
        if (params.get('auth') === '0') return 'guest';
        const saved = window.localStorage.getItem(STORAGE_KEY);
        return saved === 'authenticated' ? 'authenticated' : 'guest';
      } catch {
        return 'guest';
      }
    }

    function writeSavedAuth(authStatus) {
      try {
        window.localStorage.setItem(STORAGE_KEY, authStatus);
      } catch {
        // Ignore storage quota or privacy-mode errors
      }
    }

    function getInitialSection(buttons) {
      const hashSection = window.location.hash.replace(/^#/, '');
      if (hashSection && buttons.some((b) => b.dataset.s === hashSection)) {
        return hashSection;
      }
      const activeBtn = buttons.find((btn) => btn.classList.contains('on'));
      return activeBtn ? activeBtn.dataset.s : 'home';
    }

    function setSection(sectionId) {
      if (!sectionId) return;
      const exists = sections.some((sec) => sec.id === sectionId);
      if (!exists) return;

      state.section = sectionId;

      sections.forEach((sec) => {
        const isCurrent = sec.id === sectionId;
        sec.classList.toggle('on', isCurrent);
        sec.hidden = !isCurrent;
      });

      navButtons.forEach((btn) => {
        const isActive = btn.dataset.s === sectionId;
        btn.classList.toggle('on', isActive);
        btn.setAttribute('aria-current', isActive ? 'page' : 'false');
      });
    }

    function setText(selector, value) {
      const el = body.querySelector(selector);
      if (el && value !== undefined) {
        el.textContent = String(value);
      }
    }

    function syncComingSoonFeatures(isAuthed) {
      const storiesDot = body.querySelector('.cabinet-nav button[data-s="stories"] .cab-soon-dot');
      if (storiesDot) {
        storiesDot.style.display = state.features.stories ? 'none' : '';
      }

      const storiesCard = body.querySelector('[data-coming-soon="stories"]');
      if (storiesCard) {
        const snap = soonSnapshots.get('stories');
        const badge = body.querySelector('#stories .cabinet-badge');
        const tag = storiesCard.querySelector('.cabinet-tag');
        const copy = storiesCard.querySelector('p');

        if (state.features.stories && isAuthed) {
          storiesCard.classList.remove('cabinet-panel--soon');
          if (badge) {
            badge.textContent = 'Live';
            badge.className = 'cabinet-badge';
          }
          if (tag) {
            tag.textContent = 'Live Feed';
            tag.className = 'cabinet-tag cabinet-tag--teal';
          }
          if (copy) copy.textContent = state.payload.storySummary;
        } else if (snap) {
          storiesCard.className = snap.cardClass;
          if (badge) {
            badge.textContent = snap.badgeText;
            badge.className = snap.badgeClass;
          }
          if (tag) {
            tag.textContent = snap.tagText;
            tag.className = snap.tagClass;
          }
          if (copy) {
            copy.textContent = snap.copyText;
            copy.className = snap.copyClass;
          }
        }
      }

      const walletCard = body.querySelector('[data-coming-soon="wallet"]');
      if (walletCard) {
        const snap = soonSnapshots.get('wallet');
        const tag = walletCard.querySelector('.cabinet-tag');
        const copy = walletCard.querySelector('p');

        if (state.features.wallet && isAuthed) {
          walletCard.classList.remove('cabinet-panel--soon');
          if (tag) {
            tag.textContent = 'Unlocked';
            tag.className = 'cabinet-tag cabinet-tag--orange';
          }
          if (copy) {
            copy.textContent = state.payload.walletBalance;
            copy.className = 'mono cabinet-balance';
          }
        } else if (snap) {
          walletCard.className = snap.cardClass;
          if (tag) {
            tag.textContent = snap.tagText;
            tag.className = snap.tagClass;
          }
          if (copy) {
            copy.textContent = snap.copyText;
            copy.className = snap.copyClass;
          }
        }
      }
    }

    function renderAuth() {
      const isAuthed = state.auth === 'authenticated';
      body.setAttribute('data-auth', state.auth);
      writeSavedAuth(state.auth);

      if (authBtn) {
        authBtn.textContent = isAuthed ? state.payload.ctaLabel : DEFAULT_GUEST_DATA.ctaLabel;
        authBtn.setAttribute('aria-pressed', String(isAuthed));
      }

      if (authLabel) {
        authLabel.textContent = isAuthed ? state.payload.authLabel : DEFAULT_GUEST_DATA.authLabel;
      }

      if (roleBadge) {
        roleBadge.textContent = isAuthed
          ? `${state.payload.role} · Live`
          : DEFAULT_GUEST_DATA.roleBadge;
      }

      const homeHeading = document.getElementById('homeHeading');

      if (isAuthed) {
        const { stats, userName, homeSummary, dispatchSummary, profileSummary } = state.payload;

        if (homeHeading && userName) {
          homeHeading.textContent = `Good Day, ${userName}`;
        }

        const statValues = body.querySelectorAll('.cabinet-stat-value');
        if (statValues[0]) statValues[0].textContent = String(stats.activeTrips);
        if (statValues[1]) statValues[1].textContent = String(stats.completed);
        if (statValues[2]) statValues[2].textContent = String(stats.onTimeRate);

        setText('#home [data-auth-only].cabinet-panel p', homeSummary);
        setText('#dispatch [data-auth-only].cabinet-panel p', dispatchSummary);
        setText('#menu [data-auth-only] .cabinet-panel:not([data-coming-soon]) p', profileSummary);
      } else if (homeHeading) {
        homeHeading.textContent = 'Good Day';
      }

      syncComingSoonFeatures(isAuthed);

      body.dispatchEvent(
        new CustomEvent('cabinet:authchange', {
          detail: {
            authenticated: isAuthed,
            auth: state.auth,
            features: { ...state.features },
          },
        })
      );
    }

    function setAuthenticated(authenticated, nextPayload = null) {
      state.auth = authenticated ? 'authenticated' : 'guest';
      if (nextPayload && typeof nextPayload === 'object') {
        state.payload = {
          ...DEFAULT_LIVE_DATA,
          ...nextPayload,
          stats: {
            ...DEFAULT_LIVE_DATA.stats,
            ...(nextPayload.stats || {}),
          },
        };
      }
      renderAuth();
    }

    function enableFeature(featureName, isEnabled = true) {
      if (!(featureName in state.features)) return;
      state.features[featureName] = Boolean(isEnabled);
      renderAuth();
    }

    function toggleAuth() {
      setAuthenticated(state.auth !== 'authenticated');
    }

    function bindEvents() {
      if (state.bound) return;
      state.bound = true;

      if (authBtn) {
        authBtn.addEventListener('click', (e) => {
          e.preventDefault();
          toggleAuth();
        });
      }

      // Event delegation on nav so nested <svg> / <span> clicks always resolve data-s
      const nav = body.querySelector('.cabinet-nav');
      if (nav) {
        nav.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-s]');
          if (!btn) return;
          e.preventDefault();
          setSection(btn.dataset.s);
        });
      }
    }

    function init() {
      bindEvents();
      setSection(state.section);
      renderAuth();
      body.setAttribute('data-cabinet-ready', '1');
    }

    return {
      init,
      setSection,
      setAuthenticated,
      enableFeature,
      toggleAuth,
      getState: () => ({
        ...state,
        features: { ...state.features },
        payload: { ...state.payload },
      }),
    };
  }

  window.CabinetApp = createCabinetController();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.CabinetApp.init());
  } else {
    window.CabinetApp.init();
  }
})();


