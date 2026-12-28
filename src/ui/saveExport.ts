import { copyTextToClipboard } from './bugReport';

export interface SaveExportResult {
  ok: boolean;
  via: 'android-share' | 'download' | 'clipboard';
}

export function exportJsonFile(filename: string, json: string): SaveExportResult {
  try {
    if (typeof window !== 'undefined' && window.F1NativeBridge?.exportSaveFile?.(filename, json)) {
      return { ok: true, via: 'android-share' };
    }
  } catch {
    // Lanjut ke fallback download browser.
  }

  try {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, via: 'download' };
  } catch {
    void copyTextToClipboard(json);
    return { ok: true, via: 'clipboard' };
  }
}
