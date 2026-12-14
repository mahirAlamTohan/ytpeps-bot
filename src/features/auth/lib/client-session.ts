'use client';

/**
 * The session cookie is HttpOnly, so client code cannot see it. This reads its
 * non-secret twin (`pj_auth`), which only exists while a session does — enough
 * to notice that the desk has signed you out *before* a form posts and loses
 * what you typed.
 */
const MARKER = 'pj_auth';

export function sessionAlive(): boolean {
  if (typeof document === 'undefined') return true;
  return document.cookie.split('; ').some((c) => c.startsWith(`${MARKER}=`));
}

/** Park a draft across the sign-in round trip. */
export function rememberDraft(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* private mode — the draft is simply lost, as before */
  }
}

export function takeDraft(key: string): string {
  try {
    const value = sessionStorage.getItem(key);
    if (value !== null) sessionStorage.removeItem(key);
    return value ?? '';
  } catch {
    return '';
  }
}

/** The ordinary draft: survives navigation and reloads on this device. */
export function loadDraft(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export function saveDraft(key: string, value: string): void {
  try {
    if (value.trim()) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* private mode — nothing to do */
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function goToLogin(next: string): void {
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
}
