/* ============================================================================
 * ICT x Alchemist — Takasay Auth Gate (Supabase Auth, Tanpa SQL / Profiles)
 * - Setiap kali aplikasi dibuka, selalu menampilkan layar Login.
 * - Opsi "Simpan info login" menyimpan email & password lokal di perangkat
 *   supaya user tinggal 1 ketuk tombol "Masuk" tanpa ketik ulang.
 * ============================================================================ */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://dsysijtlflrtwceipgye.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_hJe0-Ak1Kq6MHSktNKG8oA_OBhlNzBl';
  const SESSION_KEY = 'ict_takasay_auth_v1';
  const SAVED_LOGIN_KEY = 'ict_takasay_saved_login_v1';

  const overlay = document.getElementById('authOverlay');
  const appShell = document.getElementById('appShell');
  const form = document.getElementById('authForm');
  const emailInput = document.getElementById('authEmail');
  const passwordInput = document.getElementById('authPassword');
  const rememberInput = document.getElementById('authRemember');
  const submitBtn = document.getElementById('authSubmitBtn');
  const msgEl = document.getElementById('authMsg');
  const logoutBtn = document.getElementById('logoutBtn');
  const userTag = document.getElementById('authUserTag');

  function setMsg(text, kind = 'error') {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.className = `auth-msg ${kind}`;
    msgEl.classList.toggle('hidden', !text);
  }

  function saveSession(session) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (_) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function saveCredentials(email, password) {
    try {
      localStorage.setItem(SAVED_LOGIN_KEY, JSON.stringify({ email, password }));
    } catch (_) {}
  }

  function loadCredentials() {
    try {
      const raw = localStorage.getItem(SAVED_LOGIN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearCredentials() {
    try {
      localStorage.removeItem(SAVED_LOGIN_KEY);
    } catch (_) {}
  }

  function prefillSavedLogin() {
    const saved = loadCredentials();
    if (saved && saved.email) {
      if (emailInput) emailInput.value = saved.email;
      if (passwordInput) passwordInput.value = saved.password || '';
      if (rememberInput) rememberInput.checked = true;
    } else if (rememberInput) {
      rememberInput.checked = true;
    }
  }

  function unlockApp(user) {
    overlay.classList.add('hidden');
    appShell.classList.remove('hidden');
    if (userTag) {
      const label =
        (user && user.user_metadata && user.user_metadata.username) ||
        (user && user.email ? user.email.split('@')[0] : 'MEMBER');
      userTag.textContent = label;
      userTag.classList.remove('hidden');
    }
    // Notify chart & TradingView widget so they calculate full visible height
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('takasay:unlocked'));
    }, 80);
  }

  function lockApp() {
    appShell.classList.add('hidden');
    overlay.classList.remove('hidden');
    if (userTag) userTag.classList.add('hidden');
    prefillSavedLogin();
  }

  async function handleLogin(email, password) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.msg || data.error_description || data.error || 'Email atau password salah.');
    }

    if (rememberInput && rememberInput.checked) {
      saveCredentials(email, password);
    } else {
      clearCredentials();
    }

    saveSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      user: data.user,
    });
    unlockApp(data.user);
  }

  async function handleLogout() {
    const session = loadSession();
    if (session && session.access_token) {
      try {
        await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${session.access_token}`,
          },
        });
      } catch (_) {}
    }
    clearSession();
    setMsg('');
    lockApp();
  }

  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

  if (rememberInput) {
    rememberInput.addEventListener('change', () => {
      if (!rememberInput.checked) clearCredentials();
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      if (!email || !password) {
        setMsg('Email dan password wajib diisi.');
        return;
      }
      submitBtn.disabled = true;
      setMsg('');
      try {
        await handleLogin(email, password);
      } catch (err) {
        setMsg(err.message || 'Gagal masuk. Periksa email dan password.');
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  // Always show Login screen every time the app is opened
  lockApp();
  global.TakasayAuth = { handleLogout };
})(window);
