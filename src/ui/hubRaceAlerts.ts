import './hubRaceAlerts.css';

export type HubAlert = {
  key: string;
  kind: 'flag' | 'weather' | 'pit' | 'red' | 'finish';
  text: string;
};

/** Keep a dismissed incident quiet until that condition actually clears. */
export function createHubRaceAlerts(resume: () => void) {
  const banner = document.createElement('aside');
  banner.className = 'hub-race-alert';
  banner.hidden = true;
  banner.innerHTML = `
    <button type="button" class="hra-return">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg>
      <strong role="status" aria-live="polite"></strong>
      <span>Race →</span>
    </button>
    <button type="button" class="hra-next" aria-label="Notifikasi berikutnya"></button>
    <button type="button" class="hra-close" aria-label="Tutup notifikasi">×</button>`;
  const icons = {
    flag: 'M5 21V3h15l-4 5 4 5H5',
    red: 'M5 21V3h15l-4 5 4 5H5',
    weather: 'M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 4 4 0 1 1 1 8M8 15l-2 5m7-5-2 5m6-3-1 3',
    pit: 'M12 2a10 10 0 1 1-.01 0M12 7a5 5 0 1 1-.01 0M12 7v10M7 12h10',
    finish: 'M5 21V3h15v11H5M5 8h15M10 3v11m5-11v11',
  };
  const next = banner.querySelector<HTMLButtonElement>('.hra-next')!;
  const dismissed = new Set<string>();
  let items: HubAlert[] = [];
  let selected = '';
  let rendered = '';
  function paint() {
    const visible = items.filter(item => !dismissed.has(item.key));
    const current = visible.find(item => item.key === selected) ?? visible[0];
    banner.hidden = !current;
    if (!current) {
      selected = rendered = '';
      banner.remove();
      return;
    }
    // Native dialogs make the rest of the page inert. Keep the shortcut tappable.
    const host = document.querySelector('dialog:modal') ?? document.body;
    if (banner.parentElement !== host) host.append(banner);
    selected = current.key;
    const signature = selected + ':' + visible.length + ':' + current.text;
    if (signature === rendered) return;
    rendered = signature;
    banner.dataset.kind = current.kind;
    banner.querySelector('path')!.setAttribute('d', icons[current.kind]);
    banner.querySelector('strong')!.textContent = current.text;
    next.hidden = visible.length < 2;
    next.textContent = '+' + (visible.length - 1);
  }
  next.onclick = () => {
    const visible = items.filter(item => !dismissed.has(item.key));
    const index = visible.findIndex(item => item.key === selected);
    selected = visible[(index + 1) % visible.length].key;
    paint();
  };
  banner.querySelector<HTMLButtonElement>('.hra-close')!.onclick = () => {
    dismissed.add(selected);
    paint();
  };
  banner.querySelector<HTMLButtonElement>('.hra-return')!.onclick = () => {
    banner.closest('dialog')?.close();
    resume();
  };
  return function sync(active: HubAlert[]) {
    if (!active.length && !items.length) return;
    for (const key of dismissed) {
      if (!active.some(item => item.key === key)) dismissed.delete(key);
    }
    if (active[0] && active[0].key !== items[0]?.key) selected = '';
    items = active;
    paint();
  };
}
