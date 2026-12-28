/**
 * Tampilan sederhana Hub: gaya visual lama dipertahankan, isinya dibuat lebih mudah dipahami.
 * Bekerja di atas DOM hasil render() gameMenu, jadi tampilan lama bisa dipakai lagi kapan saja
 * lewat tombol di Panduan (localStorage `f1m_hub_view_v1` = 'full').
 */
import './hubSimple.css';
import { reveal } from './motion';

const VIEW_KEY = 'f1m_hub_view_v1';
const ROW_LIMIT = 6;

export interface HubTodo {
  title: string;
  detail: string;
  /** Tab hub yang dibuka. */
  tab?: string;
  /** Indeks sub-tab Home di HP yang dibuka. */
  panel?: number;
  /** Elemen yang digulir ke layar sesudah panel dibuka. */
  target?: string;
  /** Email yang dipilih saat tab Pesan dibuka. */
  mailId?: string;
}

export interface HubSimpleContext {
  tab: string;
  tip: string;
  todos: HubTodo[];
  /** Kartu tes pramusim hanya ditonjolkan saat jendelanya terbuka. */
  preSeasonOpen: boolean;
  openTab: (tab: string, todo?: HubTodo) => void;
  rerender: () => void;
  clearNotice: () => void;
}

const LABELS: Record<string, string> = {
  Home: 'Beranda',
  Inbox: 'Pesan',
  Calendar: 'Kalender',
  Circuits: 'Sirkuit',
  Race: 'Balapan',
  Cars: 'Mobil',
  Drivers: 'Pembalap',
  Staff: 'Staf',
  Facilities: 'Fasilitas',
  Board: 'Pemilik tim',
  Finances: 'Keuangan',
  Standings: 'Klasemen',
  Overview: 'Ringkasan',
  Team: 'Tim',
  Weekend: 'Akhir pekan',
  Events: 'Agenda',
  Career: 'Karier',
  Development: 'Pengembangan',
  'Warehouse & Fitting': 'Gudang & pasang',
  'Power Unit Pool': 'Stok mesin',
  Powertrain: 'Program mesin',
  'My Team': 'Tim saya',
  'Junior Academy': 'Akademi',
  'Scouting & Market': 'Cari pembalap',
  Training: 'Latihan',
  'Department Leads': 'Kepala divisi',
  'Race Engineers': 'Race engineer',
  'Recruitment Market': 'Rekrut staf',
  'Cost Cap & Ledger': 'Kas & batas biaya',
  'Sponsorships & PR': 'Sponsor',
};

/** Teks kecil yang sering tampil; dicocokkan utuh supaya data pemain tidak ikut berubah. */
const SMALL_TEXT: Record<string, string> = {
  'CAREER DATE': 'TANGGAL',
  'NEXT EVENT': 'ACARA BERIKUTNYA',
  'RACE WEEKEND': 'BALAPAN',
  TODAY: 'HARI INI',
  'IN 2 DAYS': '2 HARI LAGI',
  'IN 5 DAYS': '5 HARI LAGI',
  'IN 1 WEEK': 'SEMINGGU LAGI',
  'Race Weekend': 'Akhir pekan balapan',
  'Season Championship': 'Klasemen musim',
  'Board Confidence': 'Kepercayaan pemilik',
  'Season Objective': 'Target musim',
  'Season Constructor Target': 'Target konstruktor',
  'Long-Term Objective': 'Target jangka panjang',
  'Team Reputation': 'Reputasi tim',
  'Sponsor Trust': 'Kepercayaan sponsor',
  'Cost Cap Compliance': 'Batas biaya',
  'Rookie FP1 Mandatory': 'Wajib rookie di FP1',
  'Active FIA Ruleset': 'Aturan FIA',
  'Race Distance / Pit Limit': 'Jarak balapan / batas pit',
  'Dry Compound Rule': 'Aturan ban kering',
};
const SMALL_SELECTOR =
  '.hm-ot-clock-cell > small, .hm-ev-gtitle, .hm-ev-txt > strong, .hm-kv-list span, .hm-kv-list > div > span';

const HEADINGS: [RegExp, string][] = [
  [/^Upcoming Events$/i, 'Agenda terdekat'],
  [/^PADDOCK DILEMMAS · (\d+) ACTIVE$/i, 'Keputusan paddock ($1)'],
  [/^Pre-Race Finish Target.*$/i, 'Target finis balapan ini'],
  [/^⚡ FAST & REALISTIC SESSION SIMULATION$/i, 'Simulasikan sesi'],
  [/^PRE-SEASON TESTING.*$/i, 'Tes pramusim'],
  [/^Car Performance & Grid Ranking$/i, 'Performa mobil dibanding tim lain'],
  [/^Warehouse Stock & Fitting.*$/i, 'Stok dan pemasangan part'],
  [/^Manufacturing Queue (.*)$/i, 'Antrean produksi $1'],
  [/^Driver Scouting & Market.*$/i, 'Cari pembalap'],
  [/^Engineer Recruitment Market.*$/i, 'Rekrut engineer'],
  [/^Junior Academy (.*)$/i, 'Akademi pembalap muda $1'],
  [/^Car Design Engineers.*$/i, 'Kepala divisi desain'],
  [/^HQ Factory & R&D Facilities.*$/i, 'Fasilitas pabrik'],
  [/^Board Expectations.*$/i, 'Harapan pemilik tim'],
  [/^Reputation History$/i, 'Riwayat reputasi'],
  [/^Board Pressure.*$/i, 'Tekanan dan tawaran pindah tim'],
  [/^FIA Regulation Vote (\d+).*$/i, 'Voting aturan FIA $1'],
  [/^Merchandise & Fanbase.*$/i, 'Merchandise dan penggemar'],
  [/^\d+ FIA Cost Cap & Ledger$/i, 'Batas biaya dan pengeluaran'],
  [/^Cost Cap Categories$/i, 'Rincian batas biaya'],
  [/^Active Sponsorship Slots.*$/i, 'Sponsor aktif'],
  [/^\d+ FIA Formula 1 Calendar.*$/i, 'Kalender musim'],
  [/^\d+ ATR Period Reset.*$/i, 'Tanggal penting'],
  [/^Circuit & Weather Profiles.*$/i, 'Profil sirkuit dan cuaca'],
  [/^Constructors Championship.*$/i, 'Klasemen konstruktor'],
  [/^Drivers Championship.*$/i, 'Klasemen pembalap'],
  [/^Pit Crew Fatigue & Training.*$/i, 'Kondisi dan latihan kru pit'],
  [/^Kontrak · (\d+)$/i, 'Kontrak $1'],
];

/** Kartu pelengkap: awalnya tertutup, tetap bisa dibuka dengan sekali ketuk. */
const SECONDARY =
  /^(Kontrak|Merchandise|Cost Cap Categories|Reputation History|\d+ ATR Period Reset|PRE-SEASON TESTING|⚡ FAST)/i;

const openCards = new Map<string, boolean>();
const expandedLists = new Set<string>();

export function isSimpleHub(): boolean {
  try {
    return localStorage.getItem(VIEW_KEY) !== 'full';
  } catch {
    return true;
  }
}

function setSimpleHub(on: boolean) {
  try {
    localStorage.setItem(VIEW_KEY, on ? 'simple' : 'full');
  } catch {
    /* penyimpanan diblokir: pilihan hanya tidak diingat */
  }
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}

function relabel(el: Element | null, simple: boolean) {
  if (!(el instanceof HTMLElement)) return;
  const current = (el.textContent ?? '').trim();
  if (simple) {
    const next = LABELS[current];
    if (!next) return;
    el.dataset.fullLabel = current;
    el.textContent = next;
  } else if (el.dataset.fullLabel && current === LABELS[el.dataset.fullLabel]) {
    el.textContent = el.dataset.fullLabel;
  }
}

function simplifyContinue() {
  const label = document.getElementById('hub-continue-label');
  const sub = document.getElementById('hub-continue-sub');
  if (!label || !sub) return;
  label.textContent = (label.textContent ?? '')
    .replace(/^Continue$/, 'Lanjut')
    .replace(/^Go To /, 'Masuk ')
    .replace(/^Next Round$/, 'Ronde berikutnya');
  sub.textContent = (sub.textContent ?? '').replace(/^To (.+) Weekend, (\d+) days?$/, '$1 $2 hari lagi');
}

function addViewSwitch(root: HTMLElement, ctx: HubSimpleContext, simple: boolean) {
  const foot = root.querySelector('.hm-help-foot');
  if (!foot) return;
  if (simple) {
    root.querySelectorAll('.hm-help-step p b').forEach((el) => {
      if (el.textContent === 'Continue') el.textContent = 'Lanjut';
      else relabel(el, true);
    });
  }
  if (simple && ctx.tip) {
    root.querySelector('.hm-help-grid')?.before(make('p', 'hs-help-tip', ctx.tip.replace(/\bContinue\b/g, 'Lanjut')));
  }
  const btn = make('button', 'hm-mini-go hs-view-switch', simple ? 'Pakai tampilan lama' : 'Pakai tampilan sederhana');
  btn.type = 'button';
  btn.onclick = () => {
    setSimpleHub(!simple);
    ctx.rerender();
  };
  foot.prepend(btn);
}

function buildTodoCard(root: HTMLElement, ctx: HubSimpleContext): HTMLElement {
  const box = make('section', 'hs-todo');
  const count = ctx.todos.length;
  box.append(make('h2', '', count ? `${count} hal menunggu keputusanmu` : 'Semua beres. Tekan Lanjut untuk maju.'));
  const list = make('div', 'hs-todo-list');
  ctx.todos.forEach((todo) => {
    const btn = make('button', 'hs-todo-row');
    btn.type = 'button';
    const text = make('span', '');
    text.append(make('b', '', todo.title), make('small', '', todo.detail));
    btn.append(text, make('i', '', '›'));
    btn.onclick = () => {
      if (todo.tab) {
        ctx.openTab(todo.tab, todo);
        const card = todo.target ? root.querySelector(todo.target)?.closest<HTMLElement>('.hm-card') : null;
        if (!card) return;
        if (card.closest('.sponsor-overview')) {
          root.querySelectorAll<HTMLButtonElement>('.sponsor-pages button')[1]?.click();
        }
        card.querySelector<HTMLElement>(':scope > .hs-toggle[aria-expanded="false"]')?.click();
        card.scrollIntoView({ block: 'start' });
        return;
      }
      if (todo.panel !== undefined) {
        root.querySelectorAll<HTMLButtonElement>('.live-home [data-panel]')[todo.panel]?.click();
      }
      const inner = todo.target ? root.querySelector<HTMLElement>(todo.target) : null;
      const card = inner?.closest<HTMLElement>('.hm-card');
      if (!card) return;
      card.querySelector<HTMLElement>(':scope > .hs-toggle[aria-expanded="false"]')?.click();
      // Di HP, target finis ada di halaman kedua sub-tab Balapan.
      if (card.closest('[hidden]') || card.hidden) {
        const page = [...root.querySelectorAll<HTMLButtonElement>('.weekend-tabs button')].find(
          (b) => b.textContent === 'Target',
        );
        page?.click();
      }
      card.scrollIntoView({ block: 'start' });
    };
    list.append(btn);
  });
  if (count) box.append(list);
  return box;
}

function simplifyHome(root: HTMLElement, ctx: HubSimpleContext) {
  const strip = root.querySelector('.live-home .home-strip');
  if (strip) {
    strip.before(buildTodoCard(root, ctx));
    // Keputusan paddock lebih penting daripada pengaturan karier.
    const paddock = root.querySelector('.live-home .hm-paddock-card');
    const agenda = root.querySelectorAll('.live-home > .mp-panel')[3];
    if (paddock && agenda) agenda.prepend(paddock);
    return;
  }
  const left = root.querySelector<HTMLElement>('.hm-bento > .hm-left-col');
  if (!left) return;
  const clock = left.querySelector('.hm-ot-clock-card');
  if (clock) clock.after(buildTodoCard(root, ctx));
  else left.prepend(buildTodoCard(root, ctx));
  const team = left.querySelector(':scope > .hm-top-row');
  const paddock = left.querySelector(':scope > .hm-paddock-card');
  if (team && paddock) paddock.before(team);
  if (!ctx.preSeasonOpen) {
    const testing = left.querySelector('[data-pst-toggle]')?.closest('.hm-card');
    if (testing) left.append(testing);
  }
  const career = left.querySelector('#hm-open-newcareer')?.closest('.hm-ot-btn-row');
  if (career) left.append(career);
}

function makeCollapsible(root: HTMLElement, ctx: HubSimpleContext) {
  const cards = [...root.querySelectorAll<HTMLElement>('.hm-card')].filter(
    (card) =>
      card.querySelector(':scope > .hm-events-head') &&
      !card.closest('.training-roster, .hm-help-backdrop') &&
      !card.parentElement?.closest('.hm-card'),
  );
  let mainOpen = false;
  cards.forEach((card) => {
    const head = card.querySelector<HTMLElement>(':scope > .hm-events-head')!;
    const raw = (head.textContent ?? '').trim();
    const pair = /^(Car #|Power Unit Pool)/.test(raw);
    const isHome = ctx.tab === 'home';
    let secondary = SECONDARY.test(raw);
    if (/^PRE-SEASON/i.test(raw) && ctx.preSeasonOpen) secondary = false;
    for (const [pattern, text] of HEADINGS) {
      if (pattern.test(raw)) {
        head.textContent = raw.replace(pattern, text);
        break;
      }
    }
    // Standings already have tabs. Collapsing them hides the points behind a second tap.
    if (pair || card.closest('.weekend-panel, .standings-pages, .standings-trophy') || card.querySelector('.hm-st-list')) return;
    const alwaysOpen = isHome && !secondary;
    const key = `${ctx.tab}|${raw.replace(/\d+/g, '')}`;
    // Voting dan lobi FIA yang masih terbuka jangan sampai terlipat.
    const needsAction = Boolean(card.querySelector('[data-reg-vote], [data-lobby-pick]'));
    const startOpen = alwaysOpen || needsAction || (!secondary && !mainOpen);
    if (startOpen && !needsAction) mainOpen = true;
    if (startOpen && !openCards.has(key)) return;
    const apply = (open: boolean) => {
      card.classList.toggle('hs-closed', !open);
      head.setAttribute('aria-expanded', String(open));
    };
    head.classList.add('hs-toggle');
    head.setAttribute('role', 'button');
    head.tabIndex = 0;
    const toggle = () => {
      const open = card.classList.contains('hs-closed');
      openCards.set(key, open);
      apply(open);
      if (open) reveal(card);
    };
    head.onclick = toggle;
    head.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggle();
    };
    apply(openCards.get(key) ?? startOpen);
  });
  // Kontrak jarang dibuka: taruh sesudah isi utama tab Pembalap dan Staf.
  if (ctx.tab === 'drivers' || ctx.tab === 'staff') {
    const contract = cards.find((c) => /^Kontrak/.test(c.querySelector('.hm-events-head')?.textContent ?? ''));
    if (contract && contract.parentElement === root) root.append(contract);
  }
}

function limitLongLists(root: HTMLElement, ctx: HubSimpleContext) {
  root.querySelectorAll<HTMLElement>('.hm-table-list').forEach((list, index) => {
    const total = list.children.length;
    if (total <= ROW_LIMIT + 4 || !list.querySelector('.hm-ot-market-row')) return;
    const key = `${ctx.tab}|${index}`;
    if (expandedLists.has(key)) return;
    list.classList.add('hs-limit');
    const more = make('button', 'hm-mini-go hs-more', `Tampilkan semua (${total})`);
    more.type = 'button';
    const expand = () => {
      list.classList.remove('hs-limit');
      more.remove();
    };
    more.onclick = () => {
      expandedLists.add(key);
      expand();
    };
    list.after(more);
    // Pencarian dan urutan harus menjangkau seluruh daftar.
    list.closest('.hm-card')?.querySelectorAll('input[type="search"]').forEach((el) => {
      el.addEventListener('input', expand, { once: true });
    });
  });
}

const MARKET_FILTERS: Record<string, string> = {
  ALL: 'Semua',
  F1_RESERVE: 'Cadangan F1',
  F1_ACADEMY: 'F1 Academy',
  CAR_ENGINEER: 'Desain mobil (di luar batas biaya)',
  RACE_ENGINEER: 'Race engineer (kena batas biaya)',
};

/** Pengembangan: ringkasan proyek selalu di atas perbandingan dan meja kerja. */
function arrangeDevelopment(root: HTMLElement) {
  const strip = root.querySelector('.hs-rd');
  if (strip) root.querySelector('.hm-comparison')?.before(strip);
  // Pindah langkah menggulung halaman ke 0, padahal meja kerja ada di bawah perbandingan.
  // Tetap di tempat, atau ke awal meja kerja kalau tombolnya ada di bagian bawah.
  const desk = root.querySelector<HTMLElement>('.rd-desk');
  let before = 0;
  desk?.addEventListener('click', () => { before = root.scrollTop; }, true);
  desk?.addEventListener('click', () => {
    if (!desk.isConnected || root.scrollTop >= before) return;
    const top = root.scrollTop + desk.getBoundingClientRect().top - root.getBoundingClientRect().top;
    root.scrollTop = Math.min(before, top);
  });
}

function foldLongNotes(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.hm-ot-note').forEach((note) => {
    if ((note.textContent ?? '').trim().length < 90) return;
    if (note.querySelector('button, input, select') || note.closest('details, .hm-help-backdrop')) return;
    const details = make('details', 'hs-note');
    details.append(make('summary', '', 'Penjelasan'));
    note.before(details);
    details.append(note);
  });
}

/** Dipanggil sekali di akhir render() Hub, sesudah semua listener terpasang. */
export function simplifyHub(root: HTMLElement, ctx: HubSimpleContext) {
  const simple = isSimpleHub();
  document.documentElement.classList.toggle('hub-simple', simple);
  document
    .querySelectorAll('#hub-page-title, #hub-dock .hub-nav-btn[data-hubtab] > small')
    .forEach((el) => relabel(el, simple));
  addViewSwitch(root, ctx, simple);
  if (!simple) return;
  root.querySelectorAll('.hm-ot-subtabs button').forEach((el) => relabel(el, true));
  simplifyContinue();
  root.dataset.simpleTab = ctx.tab;
  root.querySelectorAll('.hm-comparison > .hm-events-head').forEach((el) => {
    el.textContent = 'Performa mobil dibanding tim lain';
  });
  root.querySelectorAll<HTMLElement>(SMALL_SELECTOR).forEach((el) => {
    const next = el.children.length === 0 ? SMALL_TEXT[(el.textContent ?? '').trim()] : undefined;
    if (next) el.textContent = next;
  });
  root.querySelectorAll<HTMLElement>('[data-target-tier]').forEach((el) => {
    el.textContent = (el.textContent ?? '')
      .replace('Conservative', 'Aman')
      .replace('Realistic', 'Realistis')
      .replace('Ambitious', 'Ambisius');
  });
  if (ctx.tab === 'home') simplifyHome(root, ctx);
  const notice = root.querySelector<HTMLElement>(':scope > .hm-ot-notice');
  if (notice && !/^(LOW SPARE|Cadangan menipis)/.test(notice.textContent ?? '')) {
    notice.classList.add('hs-dismiss');
    notice.setAttribute('role', 'status');
    notice.title = 'Tutup pesan';
    notice.onclick = () => {
      ctx.clearNotice();
      notice.remove();
    };
  }
  root.querySelectorAll<HTMLElement>('[data-scout-tier], [data-market-kind]').forEach((el) => {
    el.textContent = MARKET_FILTERS[el.dataset.scoutTier ?? el.dataset.marketKind ?? ''] ?? el.textContent;
    el.parentElement!.classList.add('hs-filter');
  });
  if (ctx.tab === 'cars') arrangeDevelopment(root);
  makeCollapsible(root, ctx);
  limitLongLists(root, ctx);
  foldLongNotes(root);
}
