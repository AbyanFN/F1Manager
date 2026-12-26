// Layar awal + profil lokal tanpa sandi + pemilih 5 Save Slots (V4-19).
import {
  deleteSlot,
  duplicateSlot,
  ensureSaveSlotsInitialized,
  exportSlotJson,
  formatSlotUpdatedAt,
  getActiveSaveSlotMeta,
  importSlotJson,
  listSaveSlots,
  type SaveSlotId,
  type SaveSlotMeta,
} from '../sim/saveSlots';

const ACCOUNT_KEY = 'f1manager2026.account.v1';
const SKIP_START_GATE_FLAG = 'f1m.skipStartGateOnce';
const GUEST_NAME = 'Tamu';
const DEFAULT_NAME = 'Alex Pratama';

export type LocalProfile = {
  name: string;
  guest: boolean;
};

export interface StartGateSlotHandlers {
  /** Pemain masuk ke hub. `explicit` = tombol "Masuk ke paddock" / "Lanjutkan karier". */
  onEnter?: (opts: { explicit: boolean }) => void;
  onPlaySlot: (slotId: SaveSlotId, opts: { wasEmpty: boolean }) => void;
  onSlotMutated?: (
    slotId: SaveSlotId,
    action: 'duplicate' | 'delete' | 'import',
    meta?: { deletedActive?: boolean; nextActiveSlotId?: SaveSlotId },
  ) => void;
}

export interface StartGateController {
  refresh(): void;
  open(): void;
  close(): void;
  setSlotHandlers(handlers: StartGateSlotHandlers): void;
  isOpen(): boolean;
}

function escHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtBalanceM(balanceUsd: number): string {
  if (!Number.isFinite(balanceUsd)) return '$0.0M';
  const sign = balanceUsd < 0 ? '-' : '';
  return `${sign}$${(Math.abs(balanceUsd) / 1e6).toFixed(1)}M`;
}

function triggerJsonDownload(filename: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

function consumeSkipStartGateOnce(): boolean {
  try {
    if (sessionStorage.getItem(SKIP_START_GATE_FLAG) === '1') {
      sessionStorage.removeItem(SKIP_START_GATE_FLAG);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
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

export function initStartGate(): StartGateController {
  // Pastikan registry 5 slot & auto-migrasi legacy v2/v1 sudah dijalankan sebelum main.ts membaca karier.
  ensureSaveSlotsInitialized();

  let slotHandlers: StartGateSlotHandlers | null = null;
  let pendingDeleteSlotId: SaveSlotId | null = null;
  let pendingImportSlotId: SaveSlotId | null = null;
  let slotNotice: { tone: 'ok' | 'err'; text: string } | null = null;

  const gate = document.getElementById('start-gate');
  if (!gate) {
    return {
      refresh() {},
      open() {},
      close() {},
      setSlotHandlers(handlers) {
        slotHandlers = handlers;
      },
      isOpen: () => false,
    };
  }
  if (isPreviewBypass()) {
    gate.hidden = true;
    return {
      refresh() {},
      open() {},
      close() {},
      setSlotHandlers(handlers) {
        slotHandlers = handlers;
      },
      isOpen: () => false,
    };
  }

  const skipOnce = consumeSkipStartGateOnce();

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

  // Sisipkan container 5 Save Slots + hidden file input di dalam #sg-page-login tanpa mengubah index.html.
  let slotsHost = document.getElementById('sg-slots');
  if (!slotsHost) {
    slotsHost = document.createElement('div');
    slotsHost.id = 'sg-slots';
    slotsHost.className = 'sg-slots';
    pageLogin.appendChild(slotsHost);
  }
  const importFileInput = document.createElement('input');
  importFileInput.type = 'file';
  importFileInput.accept = '.json,application/json';
  importFileInput.hidden = true;
  pageLogin.appendChild(importFileInput);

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
    // Kolom Team Principal di wizard ikut nama profil selama belum diketik sendiri.
    document.querySelectorAll<HTMLInputElement>('input[data-sg-principal="auto"]').forEach((el) => {
      el.value = getLocalProfileName();
    });
  }

  function renderSlotCard(slot: SaveSlotMeta, isActive: boolean): string {
    const color = slot.occupied ? slot.teamColor : '#475569';
    const confirmingDelete = pendingDeleteSlotId === slot.slotId;
    const badgeActive = isActive ? '<span class="save-slot-badge is-active">AKTIF</span>' : '';
    const badgeGrid = slot.occupied && slot.isCustomTeam ? '<span class="save-slot-badge is-custom">24M</span>' : '';
    const title = slot.occupied ? escHtml(slot.teamName) : 'Slot Kosong';
    const metaHtml = slot.occupied
      ? `<span>${slot.seasonYear} · R${slot.currentRound}/24</span><span>${escHtml(fmtBalanceM(slot.balanceUsd))}</span><span>${escHtml(formatSlotUpdatedAt(slot.updatedAtIso))}</span>`
      : '<span>Belum ada karier tersimpan</span>';
    return `<article class="save-slot-card${slot.occupied ? '' : ' is-empty'}${isActive ? ' is-active' : ''}" style="--slot-accent:${escHtml(color)}">
      <div class="save-slot-head">
        <div class="save-slot-title">
          <small>${escHtml(slot.label)}</small>
          <strong>${title}</strong>
        </div>
        <div class="save-slot-badges">${badgeActive}${badgeGrid}</div>
      </div>
      <div class="save-slot-meta">${metaHtml}</div>
      <div class="save-slot-actions">
        <button class="save-slot-btn is-primary" type="button" data-sg-slot-play="${slot.slotId}">${slot.occupied ? 'MAIN' : 'BARU'}</button>
        <button class="save-slot-btn" type="button" data-sg-slot-dup="${slot.slotId}" ${slot.occupied ? '' : 'disabled'}>DUPLIKAT</button>
        <button class="save-slot-btn${confirmingDelete ? ' is-danger' : ''}" type="button" data-sg-slot-del="${slot.slotId}" ${slot.occupied ? '' : 'disabled'}>${confirmingDelete ? 'YAKIN?' : 'HAPUS'}</button>
        <button class="save-slot-btn" type="button" data-sg-slot-exp="${slot.slotId}" ${slot.occupied ? '' : 'disabled'}>EXPORT</button>
        <button class="save-slot-btn" type="button" data-sg-slot-imp="${slot.slotId}">IMPORT</button>
      </div>
    </article>`;
  }

  function renderSlots() {
    if (!slotsHost) return;
    const reg = ensureSaveSlotsInitialized();
    const slots = listSaveSlots();
    const noticeHtml = slotNotice
      ? `<div class="save-slot-notice ${slotNotice.tone === 'err' ? 'is-err' : 'is-ok'}">${escHtml(slotNotice.text)}</div>`
      : '';
    slotsHost.innerHTML = `<div class="sg-slots-head"><span>SAVE SLOTS</span><small>${slots.filter((s) => s.occupied).length}/5 TERISI</small></div>${noticeHtml}<div class="save-slot-grid">${slots.map((s) => renderSlotCard(s, s.slotId === reg.activeSlotId)).join('')}</div>`;
  }

  function refreshLogin() {
    const activeMeta = getActiveSaveSlotMeta();
    const profile = readStoredProfile();
    if (activeMeta.occupied) {
      continueTitle.textContent = 'Lanjutkan karier';
      continueSub.textContent = `${activeMeta.label} · ${activeMeta.teamName} · ${activeMeta.seasonYear} R${activeMeta.currentRound}/24 · ${fmtBalanceM(activeMeta.balanceUsd)}`;
    } else {
      continueTitle.textContent = 'Masuk ke paddock';
      continueSub.textContent = 'Mulai musim 2026 · 11 tim F1 atau Tim ke-12';
    }
    const lines: string[] = [];
    if (activeMeta.occupied) {
      lines.push(
        `<div><b>Slot aktif (${escHtml(activeMeta.label)})</b> · ${escHtml(activeMeta.teamId)} · ${activeMeta.seasonYear} R${activeMeta.currentRound}/24</div>`,
      );
    }
    if (profile) {
      lines.push(`<div><b>Profil lokal</b> · ${escHtml(profile.name)}</div>`);
    }
    hint.innerHTML = lines.join('');
    hint.hidden = lines.length === 0;
    if (!input.value && profile && !profile.guest) input.value = profile.name;
    renderSlots();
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
    pendingDeleteSlotId = null;
    slotNotice = null;
    gate!.hidden = false;
    lockShell(true);
    setPage('login');
    continueBtn.focus({ preventScroll: true });
  }

  function playSlot(slotId: SaveSlotId) {
    const slot = listSaveSlots().find((s) => s.slotId === slotId);
    const wasEmpty = !slot?.occupied;
    pendingDeleteSlotId = null;
    slotNotice = null;
    if (slotHandlers) {
      slotHandlers.onPlaySlot(slotId, { wasEmpty });
    } else {
      enterHub();
    }
  }

  slotsHost.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('button');
    if (!btn) return;

    const playId = btn.dataset.sgSlotPlay as SaveSlotId | undefined;
    if (playId) {
      playSlot(playId);
      return;
    }

    const dupId = btn.dataset.sgSlotDup as SaveSlotId | undefined;
    if (dupId) {
      pendingDeleteSlotId = null;
      const res = duplicateSlot(dupId);
      slotNotice = res.ok
        ? { tone: 'ok', text: `Slot disalin ke ${res.meta?.label ?? res.targetSlotId}.` }
        : { tone: 'err', text: res.error ?? 'Gagal menduplikasi slot.' };
      if (res.ok) slotHandlers?.onSlotMutated?.(dupId, 'duplicate');
      refreshLogin();
      return;
    }

    const delId = btn.dataset.sgSlotDel as SaveSlotId | undefined;
    if (delId) {
      if (pendingDeleteSlotId !== delId) {
        pendingDeleteSlotId = delId;
        slotNotice = { tone: 'err', text: `Klik "YAKIN?" lagi untuk menghapus permanen ${delId.toUpperCase()}.` };
        renderSlots();
        return;
      }
      pendingDeleteSlotId = null;
      const res = deleteSlot(delId);
      slotNotice = res.ok
        ? { tone: 'ok', text: `${delId.toUpperCase()} dihapus.` }
        : { tone: 'err', text: res.error ?? 'Gagal menghapus slot.' };
      if (res.ok) {
        slotHandlers?.onSlotMutated?.(delId, 'delete', {
          deletedActive: res.deletedActive,
          nextActiveSlotId: res.nextActiveSlotId,
        });
      }
      refreshLogin();
      return;
    }

    const expId = btn.dataset.sgSlotExp as SaveSlotId | undefined;
    if (expId) {
      pendingDeleteSlotId = null;
      const res = exportSlotJson(expId);
      if (!res.ok || !res.json || !res.filename) {
        slotNotice = { tone: 'err', text: res.error ?? 'Gagal mengekspor slot.' };
      } else {
        triggerJsonDownload(res.filename, res.json);
        slotNotice = { tone: 'ok', text: `Backup diekspor: ${res.filename}` };
      }
      renderSlots();
      return;
    }

    const impId = btn.dataset.sgSlotImp as SaveSlotId | undefined;
    if (impId) {
      pendingDeleteSlotId = null;
      pendingImportSlotId = impId;
      importFileInput.value = '';
      importFileInput.click();
    }
  });

  importFileInput.addEventListener('change', () => {
    const targetSlot = pendingImportSlotId;
    pendingImportSlotId = null;
    const file = importFileInput.files?.[0];
    if (!targetSlot || !file) return;
    file.text().then(
      (text) => {
        const res = importSlotJson(targetSlot, text);
        slotNotice = res.ok
          ? { tone: 'ok', text: `Backup diimpor ke ${res.meta?.label ?? targetSlot} (${res.meta?.teamName ?? ''}).` }
          : { tone: 'err', text: `Import ditolak: ${res.error ?? 'JSON tidak valid.'}` };
        if (res.ok) slotHandlers?.onSlotMutated?.(targetSlot, 'import');
        refreshLogin();
      },
      () => {
        slotNotice = { tone: 'err', text: 'Gagal membaca file backup.' };
        renderSlots();
      },
    );
  });

  function enterFromGate(profile?: LocalProfile) {
    enterHub(profile);
    slotHandlers?.onEnter?.({ explicit: !profile });
  }

  continueBtn.addEventListener('click', () => enterFromGate());
  openSigninBtn.addEventListener('click', () => {
    setPage('signin');
    if (window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  });
  guestBtn.addEventListener('click', () => enterFromGate({ name: GUEST_NAME, guest: true }));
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
    enterFromGate({ name, guest: false });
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

  if (skipOnce) {
    gate.hidden = true;
    lockShell(false);
    refreshLogin();
  } else {
    lockShell(true);
    setPage('login');
    refreshLogin();
  }

  return {
    refresh: refreshLogin,
    open: openGate,
    close: () => enterHub(),
    setSlotHandlers(handlers) {
      slotHandlers = handlers;
    },
    isOpen: () => !gate.hidden,
  };
}
