// Layar awal + profil lokal tanpa sandi. Tidak menyentuh penyimpanan karier.
const ACCOUNT_KEY = 'f1manager2026.account.v1';
const CAREER_KEY = 'f1manager2026.career.v2';
const GUEST_NAME = 'Tamu';
const DEFAULT_NAME = 'Alex Pratama';

export type LocalProfile = {
  name: string;
  guest: boolean;
};

type SavedCareerSummary = {
  teamId: string;
  round: number;
  dateLabel: string;
};

function escHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function readStoredProfile(): LocalProfile | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { name?: unknown; guest?: unknown };
    const name = typeof data?.name === 'string' ? data.name.trim().slice(0, 28) : '';
    if (!name) return null;
    return { name, guest: data.guest === true };
  } catch {
    return null;
  }
}

/** Nama profil lokal aktif; default mengikuti perilaku demo (Alex Pratama). */
export function getLocalProfileName(): string {
  return readStoredProfile()?.name || DEFAULT_NAME;
}

function saveProfile(profile: LocalProfile): void {
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ name: profile.name, guest: profile.guest }));
  } catch {
    /* Penyimpanan tidak tersedia: sesi tetap berjalan. */
  }
}

function readSavedCareer(): SavedCareerSummary | null {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as {
      playerTeamId?: unknown;
      currentRound?: unknown;
      currentDateIso?: unknown;
    };
    const round =
      typeof data.currentRound === 'number' && Number.isFinite(data.currentRound)
        ? Math.min(24, Math.max(1, Math.round(data.currentRound)))
        : 1;
    const teamId = typeof data.playerTeamId === 'string' && data.playerTeamId ? data.playerTeamId : 'APX';
    let dateLabel = typeof data.currentDateIso === 'string' ? data.currentDateIso : '';
    if (/^\d{4}-\d{2}-\d{2}/.test(dateLabel)) {
      const parsed = new Date(dateLabel.slice(0, 10) + 'T00:00:00');
      if (!Number.isNaN(parsed.getTime())) {
        dateLabel = parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      }
    }
    return { teamId, round, dateLabel };
  } catch {
    return null;
  }
}

function isPreviewBypass(): boolean {
  if (document.documentElement.classList.contains('mobile-preview')) return true;
  try {
    const frame = window.frameElement as (Element & { launch?: unknown }) | null;
    return Boolean(frame && frame.launch);
  } catch {
    return false;
  }
}

export function initStartGate(): void {
  const gate = document.getElementById('start-gate');
  if (!gate) return;
  if (isPreviewBypass()) {
    gate.hidden = true;
    return;
  }

  const shell = document.getElementById('app-shell');
  const panel = document.getElementById('sg-panel');
  const pageLogin = document.getElementById('sg-page-login')!;
  const pageSignin = document.getElementById('sg-page-signin')!;
  const backBtn = document.getElementById('sg-back') as HTMLButtonElement;
  const continueBtn = document.getElementById('sg-continue') as HTMLButtonElement;
  const continueTitle = document.getElementById('sg-continue-title')!;
  const continueSub = document.getElementById('sg-continue-sub')!;
  const openSigninBtn = document.getElementById('sg-open-signin') as HTMLButtonElement;
  const guestBtn = document.getElementById('sg-guest') as HTMLButtonElement;
  const hint = document.getElementById('sg-save-hint')!;
  const form = document.getElementById('sg-signin-form') as HTMLFormElement;
  const input = document.getElementById('sg-username') as HTMLInputElement;
  const errorEl = document.getElementById('sg-error')!;
  let page: 'login' | 'signin' = 'login';

  function lockShell(locked: boolean) {
    if (!shell) return;
    shell.inert = locked;
    if (locked) shell.setAttribute('aria-hidden', 'true');
    else shell.removeAttribute('aria-hidden');
  }

  function showError(message: string) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    errorEl.textContent = '';
    errorEl.hidden = true;
    input.removeAttribute('aria-invalid');
  }

  function syncProfileLabels() {
    document.querySelectorAll<HTMLElement>('[data-sg-profile]').forEach((el) => {
      el.textContent = getLocalProfileName();
    });
  }

  function refreshLogin() {
    const savedCareer = readSavedCareer();
    const profile = readStoredProfile();
    if (savedCareer) {
      continueTitle.textContent = 'Lanjutkan karier';
      continueSub.textContent = `${savedCareer.teamId} · Ronde ${savedCareer.round} / 24${savedCareer.dateLabel ? ' · ' + savedCareer.dateLabel : ''}`;
    } else {
      continueTitle.textContent = 'Masuk ke paddock';
      continueSub.textContent = 'Mulai musim 2026 · 11 tim F1';
    }
    const lines: string[] = [];
    if (savedCareer) {
      const date = savedCareer.dateLabel ? ` · ${escHtml(savedCareer.dateLabel)}` : '';
      lines.push(`<div><b>Karier tersimpan</b> · ${escHtml(savedCareer.teamId)} · Ronde ${savedCareer.round} / 24${date}</div>`);
    }
    if (profile) {
      lines.push(`<div><b>Profil lokal</b> · ${escHtml(profile.name)}</div>`);
    }
    hint.innerHTML = lines.join('');
    hint.hidden = lines.length === 0;
    if (!input.value && profile && !profile.guest) input.value = profile.name;
  }

  function setPage(next: 'login' | 'signin') {
    page = next;
    const login = next === 'login';
    pageLogin.hidden = !login;
    pageSignin.hidden = login;
    backBtn.style.visibility = login ? 'hidden' : 'visible';
    backBtn.disabled = login;
    clearError();
    if (login) refreshLogin();
    panel?.scrollTo({ top: 0 });
  }

  function enterHub(profile?: LocalProfile) {
    if (profile) saveProfile(profile);
    gate!.hidden = true;
    lockShell(false);
    clearError();
    syncProfileLabels();
  }

  function openGate() {
    gate!.hidden = false;
    lockShell(true);
    setPage('login');
    continueBtn.focus({ preventScroll: true });
  }

  continueBtn.addEventListener('click', () => enterHub());
  openSigninBtn.addEventListener('click', () => {
    setPage('signin');
    if (window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  });
  guestBtn.addEventListener('click', () => enterHub({ name: GUEST_NAME, guest: true }));
  backBtn.addEventListener('click', () => setPage('login'));
  input.addEventListener('input', clearError);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) {
      showError('Nama pengguna wajib diisi.');
      input.focus({ preventScroll: true });
      return;
    }
    if (input.value.length > 28 || name.length > 28) {
      showError('Nama pengguna maksimal 28 karakter.');
      input.focus({ preventScroll: true });
      return;
    }
    enterHub({ name, guest: false });
  });
  document.addEventListener('keydown', (event) => {
    if (gate!.hidden || event.key !== 'Escape' || page !== 'signin') return;
    event.preventDefault();
    setPage('login');
    openSigninBtn.focus({ preventScroll: true });
  });

  // Tombol "Layar awal" di hub dirender ulang oleh gameMenu, jadi pakai delegasi.
  document.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    if (!target?.closest?.('[data-open-start]')) return;
    event.preventDefault();
    openGate();
  });

  lockShell(true);
  setPage('login');
  refreshLogin();
}
