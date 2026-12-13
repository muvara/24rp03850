// Accessible Form Validation After Interaction + ARIA Sync
(() => {
  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.append(announcer);

  let timer;
  const flagged = new WeakSet();
  const announced = new WeakSet();
  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announceError = (el) => {
    const errorEl = document.getElementById(el.dataset.error);
    if (!errorEl) return;
    const labelText = el.labels?.[0]?.textContent?.trim() || '';
    clearTimeout(timer);
    announcer.textContent = '';
    timer = setTimeout(() => {
      announcer.textContent = `${labelText ? `${labelText}: ` : ''}${errorEl.textContent.trim()}`;
    }, 350);
  };

  const syncField = (el, shouldAnnounce = false, forceFallbackCheck = false) => {
    if (!el.matches?.('input, select, textarea')) return;
    const invalid = supportsUserInvalid
      ? el.matches(':user-invalid')
      : forceFallbackCheck && !el.validity.valid;

    if (!supportsUserInvalid && forceFallbackCheck) {
      el.classList.toggle('user-invalid-fallback', !el.validity.valid);
    }

    if (invalid) {
      if (shouldAnnounce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
    }
  };

  document.querySelectorAll('input, select, textarea').forEach((el) => syncField(el));
  document.addEventListener('blur', (e) => syncField(e.target, true, true), true);
  document.addEventListener('input', (e) => {
    if (e.target.hasAttribute('aria-invalid')) syncField(e.target, false, true);
  });
  document.addEventListener('change', (e) => syncField(e.target, true, true), true);
  document.addEventListener(
    'invalid',
    (e) => {
      announced.add(e.target);
      syncField(e.target, false, true);
    },
    true
  );
})();

// Global Logout Handler
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-logout]');
  if (!btn) return;
  await fetch('/api/auth/logout', { method: 'POST' });
  window.location.href = '/login';
});

// Shared Helper for API Requests
window.fypApi = async function fypApi(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? options.headers || {}
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const err = new Error(data?.error || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
};

window.escapeHtml = function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

window.highlightMatchedWords = function highlightMatchedWords(text, matchedKeywords) {
  const raw = String(text ?? '');
  if (!Array.isArray(matchedKeywords) || matchedKeywords.length === 0) {
    return window.escapeHtml(raw);
  }
  const stems = matchedKeywords.map((k) => String(k).toLowerCase()).filter((k) => k.length >= 2);
  return raw
    .split(/([A-Za-z0-9]+)/)
    .map((part) => {
      if (!/^[A-Za-z0-9]+$/.test(part)) return window.escapeHtml(part);
      const lower = part.toLowerCase();
      const hit = stems.some((s) => (s.length >= 3 ? lower.startsWith(s) : lower === s));
      return hit
        ? `<mark class="sim-highlight">${window.escapeHtml(part)}</mark>`
        : window.escapeHtml(part);
    })
    .join('');
};

// Load unread notification count for header bell
document.addEventListener('DOMContentLoaded', async () => {
  const badge = document.getElementById('notif-badge');
  if (!badge) return;
  try {
    const data = await window.fypApi('/api/notifications');
    if (data.unreadCount > 0) {
      badge.textContent = String(data.unreadCount);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  } catch (_) {
    // Ignore when unauthenticated
  }
});

// Mobile Sidebar Drawer Toggle
document.addEventListener('DOMContentLoaded', () => {
  const sidebar = document.getElementById('app-sidebar');
  const toggleBtn = document.getElementById('sidebar-toggle');
  const closeBtn = document.getElementById('sidebar-close');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar || !toggleBtn || !backdrop) return;

  const setOpen = (open) => {
    sidebar.classList.toggle('is-open', open);
    backdrop.hidden = !open;
    toggleBtn.setAttribute('aria-expanded', String(open));
  };

  toggleBtn.addEventListener('click', () => setOpen(!sidebar.classList.contains('is-open')));
  closeBtn?.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar.classList.contains('is-open')) setOpen(false);
  });
});
