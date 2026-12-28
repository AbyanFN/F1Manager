import { APP_FLAVOR, APP_VERSION } from '../config/buildInfo';

export interface F1NativeBridge {
  exportSaveFile?: (filename: string, json: string) => boolean;
  copyToClipboard?: (text: string) => boolean;
  getDeviceInfo?: () => string;
}

declare global {
  interface Window {
    F1NativeBridge?: F1NativeBridge;
  }
}

export interface BugReportContext {
  teamName: string;
  teamShort: string;
  seasonYear: number;
  roundNumber: number;
  totalRounds: number;
  gpName: string;
  sessionId: string;
  raceView: string;
}

const MAX_ERRORS = 5;
const errorLog: string[] = [];
let totalErrorCount = 0;
let loggerInstalled = false;

function shortSource(src: string | undefined, line?: number, col?: number): string {
  if (!src) return '';
  const clean = src.split(/[\\/]/).pop()?.split('?')[0] ?? src;
  if (!line) return clean;
  return col ? `${clean}:${line}:${col}` : `${clean}:${line}`;
}

function pushError(message: string, location = ''): void {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const msg = message.replace(/\s+/g, ' ').trim().slice(0, 240) || 'Unknown error';
  const entry = `[${hh}:${mm}:${ss}] ${msg}${location ? ` (${location})` : ''}`;
  totalErrorCount += 1;
  if (errorLog.length >= MAX_ERRORS) errorLog.shift();
  errorLog.push(entry);
}

export function recordManualError(prefix: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  pushError(`${prefix}: ${msg}`);
}

export function initErrorLogger(): void {
  if (loggerInstalled || typeof window === 'undefined') return;
  loggerInstalled = true;
  window.addEventListener('error', (event) => {
    const loc = shortSource(event.filename, event.lineno, event.colno);
    pushError(event.message || event.error?.message || 'Script error', loc);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason ?? 'Unhandled rejection');
    pushError(`Promise: ${msg}`);
  });
}

export function getRecordedErrorCount(): number {
  return totalErrorCount;
}

export function getLastErrorSummary(): string {
  if (errorLog.length === 0) return 'Tidak ada error';
  const latest = errorLog[errorLog.length - 1];
  return totalErrorCount > 1 ? `${latest} (total: ${totalErrorCount})` : latest;
}

export function getDeviceSummary(): string {
  try {
    const native = window.F1NativeBridge?.getDeviceInfo?.();
    if (native && native.trim()) {
      return `${native.trim()} · ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio.toFixed(1)}x`;
    }
  } catch {
    // Abaikan jika bridge tidak tersedia.
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const androidMatch = ua.match(/Android\s+([\d.]+)(?:;\s*([^;)]+))?/i);
  const device = androidMatch
    ? `${(androidMatch[2] || 'Android').trim()} (Android ${androidMatch[1]})`
    : ua.includes('iPhone')
      ? 'iPhone'
      : ua.includes('iPad')
        ? 'iPad'
        : ua.includes('Windows')
          ? 'Windows Browser'
          : ua.includes('Mac')
            ? 'macOS Browser'
            : ua.includes('Linux')
              ? 'Linux Browser'
              : 'Web Browser';
  return `${device} · ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio.toFixed(1)}x`;
}

export function buildBugReportText(ctx: BugReportContext): string {
  const lines = [
    `=== LAPORAN BUG F1 MANAGER ===`,
    `Versi       : v${APP_VERSION}`,
    `Jenis build : ${APP_FLAVOR.toUpperCase()}`,
    `Tim         : ${ctx.teamName} (${ctx.teamShort})`,
    `Musim       : ${ctx.seasonYear}`,
    `Ronde       : ${ctx.roundNumber}/${ctx.totalRounds} (${ctx.gpName})`,
    `Sesi        : ${ctx.sessionId} · Tampilan ${ctx.raceView.toUpperCase()}`,
    `Perangkat   : ${getDeviceSummary()}`,
    `Error akhir : ${getLastErrorSummary()}`,
    `Waktu lokal : ${new Date().toLocaleString('id-ID')}`,
  ];
  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (window.F1NativeBridge?.copyToClipboard?.(text)) return true;
  } catch {
    // Lanjut ke Web Clipboard API.
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Lanjut ke fallback textarea.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function openBugReportModal(reportText: string, copied: boolean): void {
  let backdrop = document.getElementById('bug-report-modal') as HTMLDivElement | null;
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'bug-report-modal';
    backdrop.className = 'bug-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Laporan Bug');
    backdrop.innerHTML = `<div class="bug-modal-card">
      <div class="bug-modal-head">
        <strong>🐞 Lapor Bug</strong>
        <button type="button" class="icon-mini-btn" id="bug-modal-close" aria-label="Tutup laporan bug">✕</button>
      </div>
      <div class="bug-modal-status" id="bug-modal-status"></div>
      <textarea id="bug-modal-text" class="bug-modal-text" readonly rows="10" aria-label="Isi laporan bug"></textarea>
      <div class="bug-modal-note">Tidak ada data yang dikirim ke server. Tempel laporan ini ke chat developer.</div>
      <div class="bug-modal-actions">
        <button type="button" class="hm-mini-go" id="bug-modal-copy">Salin Ulang</button>
        <button type="button" class="hm-mini-go" id="bug-modal-done">Tutup</button>
      </div>
    </div>`;
    document.body.appendChild(backdrop);

    const close = () => backdrop?.classList.add('hidden');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelector('#bug-modal-close')?.addEventListener('click', close);
    backdrop.querySelector('#bug-modal-done')?.addEventListener('click', close);
    backdrop.querySelector('#bug-modal-copy')?.addEventListener('click', async () => {
      const ta = backdrop?.querySelector('#bug-modal-text') as HTMLTextAreaElement | null;
      const st = backdrop?.querySelector('#bug-modal-status');
      if (!ta || !st) return;
      const ok = await copyTextToClipboard(ta.value);
      st.textContent = ok
        ? 'Laporan disalin ke clipboard ✓'
        : 'Gagal menyalin otomatis. Tahan teks di bawah lalu pilih Salin.';
      st.classList.toggle('is-ok', ok);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && backdrop && !backdrop.classList.contains('hidden')) close();
    });
  }

  const statusEl = backdrop.querySelector('#bug-modal-status') as HTMLElement;
  const textEl = backdrop.querySelector('#bug-modal-text') as HTMLTextAreaElement;
  textEl.value = reportText;
  statusEl.textContent = copied
    ? 'Laporan disalin ke clipboard ✓'
    : 'Clipboard diblokir. Tahan teks di bawah lalu pilih Salin.';
  statusEl.classList.toggle('is-ok', copied);
  backdrop.classList.remove('hidden');
}
