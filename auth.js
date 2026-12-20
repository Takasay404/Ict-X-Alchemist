/* ============================================================================
 * ICT x Alchemist — Takasay Auth Gate (Supabase Auth, Tanpa SQL / Profiles)
 * Aktifkan kontrol akses dengan mematikan "Allow new users to sign up" di
 * Supabase Dashboard -> Authentication -> Sign In / Providers, lalu tambahkan
 * akun member manual di Authentication -> Users -> Add user.
 * ============================================================================ */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://dsysijtlflrtwceipgye.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_hJe0-Ak1Kq6MHSktNKG8oA_OBhlNzBl';
  const SESSION_KEY = 'ict_takasay_auth_v1';

  const overlay = document.getElementById('authOverlay');
  const appShell = document.getElementById('appShell');
  const form = document.getElementById('authForm');
  const emailInput = document.getElementById('authEmail');
  const passwordInput = document.getElementById('authPassword');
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
    // Trigger resize for canvases/widgets after unhiding app shell
    setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
  }

  function lockApp() {
    appShell.classList.add('hidden');
    overlay.classList.remove('hidden');
    if (userTag) userTag.classList.add('hidden');
  }

  async function fetchCurrentUser(accessToken) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!res.ok) return null;
    return res.json();
  }

  async function refreshSession(refreshToken) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) return null;
    return res.json();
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
    if (passwordInput) passwordInput.value = '';
    setMsg('');
    lockApp();
  }

  async function restoreSession() {
    const saved = loadSession();
    if (!saved || !saved.access_token) {
      lockApp();
      return;
    }
    try {
      let active = saved;
      let user = await fetchCurrentUser(active.access_token);
      if (!user && active.refresh_token) {
        const refreshed = await refreshSession(active.refresh_token);
        if (refreshed && refreshed.access_token) {
          active = {
            access_token: refreshed.access_token,
            refresh_token: refreshed.refresh_token,
            user: refreshed.user || active.user,
          };
          user = await fetchCurrentUser(active.access_token);
        }
      }
      if (user && user.id) {
        active.user = user;
        saveSession(active);
        unlockApp(user);
        return;
      }
      clearSession();
      lockApp();
    } catch (_) {
      clearSession();
      lockApp();
    }
  }

  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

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

  restoreSession();
  global.TakasayAuth = { handleLogout };
})(window);
