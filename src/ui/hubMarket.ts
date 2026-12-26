/**
 * Markup tampilan sederhana untuk rekrutmen, negosiasi kontrak, dan ringkasan R&D.
 * Modul ini hanya menyusun HTML dari data yang sudah dihitung gameMenu. Atribut `data-*`
 * sama dengan tampilan lama, jadi listener di gameMenu dipakai bersama.
 */
import { refusal } from '../sim/negotiationEngine';
import { face } from './faces';

type Terms = Parameters<typeof refusal>[0];

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (m: number) => `$${m.toFixed(m < 10 ? 2 : 1)} jt`;

export function ratingRing(value: number | undefined, unknownText = '?'): string {
  const tone = value === undefined ? '#64748b' : value >= 88 ? '#ffc14d' : value >= 80 ? '#5fe3a1' : value >= 70 ? '#63c7ff' : '#a9b8cc';
  return `<div class="hs-ring" style="--v:${value ?? 0};--tone:${tone}" role="img" aria-label="Nilai ${value ?? 'belum diketahui'}"><b>${value ?? esc(unknownText)}</b></div>`;
}

interface ScoutButton {
  attr: string;
  enabled: boolean;
  title: string;
  known: boolean;
  daysLeft?: number;
}

function scoutButton(s: ScoutButton): string {
  const text = s.daysLeft !== undefined ? `Dipantau, ${s.daysLeft} hari lagi` : s.known ? 'Sudah dikenal ✓' : s.enabled ? 'Kirim scout' : 'Semua scout sibuk';
  return `<button class="hs-btn${s.known ? ' done' : ''}" ${s.attr} type="button" ${s.enabled ? '' : 'disabled'} title="${esc(s.title)}">${text}</button>`;
}

const chip = (label: string, value: string, tone = '') =>
  `<span class="hs-chip ${tone}"><i>${label}</i>${esc(value)}</span>`;

export interface DriverCandidate {
  id: string;
  /** HTML aman dari renderDriverLink(). */
  nameHtml: string;
  badge: string;
  series: string;
  nationality: string;
  age: number;
  color: string;
  ovr?: number;
  ovrText: string;
  potential?: number;
  potentialText: string;
  salaryM: number;
  scout: ScoutButton;
  selected: boolean;
  favorite: boolean;
  showFavorite: boolean;
}

export function driverCandidateCard(d: DriverCandidate): string {
  const badge = d.badge.replace(/CAR #/, 'Mobil ').replace('RESERVE', 'Cadangan').replace('SELECTED', 'Sedang dinego');
  // Urutan <small> dipakai pengurutan OVR di gameMenu: small kedua wajib "OVR n · ...".
  return `<div class="hm-row-card hm-ot-market-row hs-cand" style="--team:${esc(d.color)}">
    ${face(d.id, esc(d.color), 'driver')}
    <div class="hs-who">
      <strong>${d.nameHtml}</strong>
      <small>${esc(d.series)}</small>
      <small hidden>OVR ${esc(d.ovrText)} · Potential ${esc(d.potentialText)}</small>
      ${badge ? `<em class="hs-badge">${esc(badge)}</em>` : ''}
    </div>
    ${ratingRing(d.ovr)}
    <div class="hs-chips">
      ${d.potential === undefined ? chip('Perkiraan', d.ovrText.replace('?', ''), 'dim') : chip('Potensi', String(d.potential), d.potential >= 90 ? 'good' : '')}
      ${chip('Usia', String(d.age))}${chip('Asal', d.nationality)}${chip('Gaji', money(d.salaryM))}
    </div>
    <div class="hs-act hm-row-right">
      ${d.showFavorite ? `<button type="button" data-scout-favorite="${esc(d.id)}" aria-pressed="${d.favorite}" aria-label="Tandai untuk dibandingkan">★</button>` : ''}
      ${scoutButton(d.scout)}
      <button class="hs-btn main" data-neg-select="${esc(d.id)}" type="button">${d.selected ? 'Lanjut nego' : 'Nego kontrak'}</button>
    </div>
  </div>`;
}

export interface StaffCandidate {
  id: string;
  nameHtml: string;
  role: string;
  affiliation: string;
  specialty: string;
  nationality: string;
  color: string;
  ovr?: number;
  buyoutM: number;
  waitDays: number;
  scout: ScoutButton;
  terms: Terms & { reason: string; clause: string };
  offerOpen: boolean;
  hires: { attr: string; label: string; main: boolean }[];
}

export function staffCandidateCard(s: StaffCandidate): string {
  const ask = s.terms.salaryM;
  return `<div class="hm-row-card hm-ot-market-row hs-cand" style="--team:${esc(s.color)}">
    ${face(s.id, esc(s.color), 'staff')}
    <div class="hs-who">
      <strong>${s.nameHtml}</strong>
      <small>${esc(s.role)} · ${esc(s.affiliation)}</small>
      <small class="hs-spec">${esc(s.specialty)}</small>
    </div>
    ${ratingRing(s.ovr)}
    <div class="hs-chips">
      ${chip('Minta', `${money(ask)}/th`)}
      ${s.buyoutM > 0 ? chip('Tebus', money(s.buyoutM)) : chip('Tebus', 'gratis', 'good')}
      ${s.waitDays > 0 ? chip('Mulai', `${s.waitDays} hari lagi`, 'warn') : chip('Mulai', 'langsung', 'good')}
      ${chip('Asal', s.nationality)}
    </div>
    <details class="hs-offer" data-offer-id="${esc(s.id)}" ${s.offerOpen ? 'open' : ''}>
      <summary>Buat tawaran</summary>
      <div class="hs-offer-body">
        <div class="hs-field"><span>Gaji per tahun (juta $)</span>${stepper('data-staff-salary', ask, 0.05, ask >= 2 ? 0.25 : 0.05)}</div>
        ${s.terms.requiresExit ? `<label class="hs-check"><input type="checkbox" data-staff-exit><span>Beri klausul keluar. Kandidat ini mewajibkannya.</span></label>` : ''}
        <p>${esc(s.terms.reason)}</p>
        <div class="hs-hires">${s.hires.map((h) => `<button class="hs-btn ${h.main ? 'main' : ''}" ${h.attr} type="button">${esc(h.label)}</button>`).join('')}</div>
      </div>
    </details>
    <div class="hs-act hm-row-right">${scoutButton(s.scout)}</div>
  </div>`;
}

function stepper(attr: string, value: number, min: number, step: number): string {
  return `<span class="hs-stepper" data-step="${step}">
    <button type="button" data-step-by="-1" aria-label="Kurangi">−</button>
    <input class="hm-ot-input" type="number" inputmode="decimal" min="${min}" step="0.01" ${attr} value="${value}">
    <button type="button" data-step-by="1" aria-label="Tambah">+</button>
  </span>`;
}

function segment(field: string, legend: string, current: string, options: [string, string, boolean?][]): string {
  return `<fieldset class="hs-seg"><legend>${legend}</legend><div>${options
    .map(
      ([value, label, locked]) =>
        `<label><input type="radio" name="hs-${field}" data-neg-field="${field}" value="${value}" ${value === current ? 'checked' : ''} ${locked ? 'disabled' : ''}><span>${label}</span></label>`,
    )
    .join('')}</div></fieldset>`;
}

export interface NegotiationView {
  id: string;
  name: string;
  series: string;
  age: number;
  color: string;
  ovr?: number;
  potential?: number;
  terms: Terms & { reason: string; clause: string };
  buyoutM: number;
  fromTeam: string;
  exitClause: boolean;
  draft: { role: string; seat: number; salaryM: number; years: number; signingBonusM: number; offerRole: string };
  /** Alasan peran belum bisa dipilih; kosong berarti boleh. */
  locks: { MAIN: string; RESERVE: string; ACADEMY: string };
  latest?: { status: string; countersRemaining: number; feedback: string };
}

const STATUS: Record<string, [string, string]> = {
  PENDING: ['Menunggu jawaban', ''],
  COUNTERED: ['Dia minta lebih', 'warn'],
  ACCEPTED: ['Sepakat', 'good'],
  REJECTED: ['Ditolak', 'bad'],
  CLOSED: ['Pembicaraan ditutup', 'bad'],
};

export function negotiationCard(n: NegotiationView): string {
  const role = n.draft.role as keyof NegotiationView['locks'];
  const locked = n.locks[role];
  const done = n.latest !== undefined && ['ACCEPTED', 'REJECTED', 'CLOSED'].includes(n.latest.status);
  const [statusText, tone] = STATUS[n.latest?.status ?? ''] ?? ['', ''];
  return `<div class="hm-card hm-sub-card hs-deal" style="--team:${esc(n.color)}">
    <header class="hs-deal-head">
      <button type="button" class="hs-btn" data-neg-back>‹ Kembali</button>
      ${face(n.id, esc(n.color), 'driver')}
      <div><strong>${esc(n.name)}</strong><small>${esc(n.series)} · ${n.age} tahun</small></div>
      ${ratingRing(n.ovr)}
      <div class="hs-pot"><b>${n.potential ?? '?'}</b><small>Potensi</small></div>
    </header>
    <div class="hs-deal-body">
      <div class="hs-deal-form">
        ${segment('role', 'Peran', n.draft.role, [
          ['MAIN', 'Pembalap utama', Boolean(n.locks.MAIN) && role !== 'MAIN'],
          ['RESERVE', 'Cadangan', Boolean(n.locks.RESERVE) && role !== 'RESERVE'],
          ['ACADEMY', 'Akademi', Boolean(n.locks.ACADEMY) && role !== 'ACADEMY'],
        ])}
        ${role === 'MAIN' ? segment('seat', 'Mobil', String(n.draft.seat), [['1', 'Mobil 1'], ['2', 'Mobil 2']]) : ''}
        ${segment('years', 'Lama kontrak', String(n.draft.years), [['1', '1 th'], ['2', '2 th'], ['3', '3 th'], ['4', '4 th']])}
        ${segment('offerRole', 'Status di tim', n.draft.offerRole, [['STAR', 'Bintang'], ['EQUAL', 'Setara'], ['SUPPORT', 'Pendukung']])}
        <div class="hs-field"><span>Gaji per tahun (juta $)</span>${stepper('data-neg-field="salary"', n.draft.salaryM, 0.05, n.terms.salaryM >= 5 ? 0.5 : 0.1)}</div>
        <div class="hs-field"><span>Bonus tanda tangan (juta $)</span>${stepper('data-neg-field="bonus"', n.draft.signingBonusM, 0, 0.1)}</div>
        <label class="hs-check"><input type="checkbox" data-neg-field="exit" ${n.exitClause ? 'checked' : ''}><span>Klausul keluar${n.terms.requiresExit ? ' (wajib untuk pembalap ini)' : ''}: ia boleh pergi kalau target akhir musim gagal.</span></label>
      </div>
      <aside class="hs-deal-sum">
        ${n.latest ? `<div class="hs-status ${tone}"><b>${statusText}</b>${done ? '' : `<span>Sisa ${n.latest.countersRemaining} kali tawar</span>`}<p>${esc(n.latest.feedback)}</p></div>` : ''}
        <div class="hs-ask"><small>Permintaannya</small><b>${money(n.terms.salaryM)}<i>/tahun</i></b>
          <button type="button" class="hs-btn" data-neg-target-salary="${n.terms.salaryM}">Samakan gaji</button></div>
        <div class="hs-meter"><i data-meter></i></div>
        <p class="hs-verdict" data-verdict role="status"></p>
        <dl>
          <div><dt>Gaji + bonus</dt><dd data-sum-pay></dd></div>
          <div><dt>Tebusan${n.fromTeam ? ` ke ${esc(n.fromTeam)}` : ''}</dt><dd>${n.buyoutM > 0 ? money(n.buyoutM) : 'gratis'}</dd></div>
          <div class="total"><dt>Dibayar sekarang</dt><dd data-sum-total></dd></div>
        </dl>
        ${locked ? `<p class="hs-lock">${esc(locked)}</p>` : ''}
        <button class="hs-btn main big" data-neg-offer="${esc(n.id)}" type="button" ${locked || done ? 'disabled' : ''}>Kirim tawaran</button>
        <details class="hs-note"><summary>Kenapa angkanya segitu?</summary><p>${esc(n.terms.reason)}</p></details>
      </aside>
    </div>
  </div>`;
}

/** Tombol −/+ dan ringkasan tawaran yang ikut berubah tanpa render ulang. */
export function wireMarket(root: HTMLElement, deal?: { terms: Terms; buyoutM: number; balanceM: number }) {
  root.querySelectorAll<HTMLButtonElement>('.hs-stepper > button').forEach((btn) => {
    btn.onclick = () => {
      const box = btn.parentElement!;
      const input = box.querySelector('input')!;
      const next = Number(input.value) + Number(btn.dataset.stepBy) * Number(box.dataset.step);
      input.value = String(Number(Math.max(Number(input.min), next).toFixed(2)));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
  });
  const card = root.querySelector<HTMLElement>('.hs-deal');
  if (!card || !deal) return;
  const num = (field: string) => Number(card.querySelector<HTMLInputElement>(`input[type="number"][data-neg-field="${field}"]`)?.value) || 0;
  const update = () => {
    const salaryM = num('salary');
    const bonusM = num('bonus');
    const years = Number(card.querySelector<HTMLInputElement>('[data-neg-field="years"]:checked')?.value) || 1;
    const exit = card.querySelector<HTMLInputElement>('[data-neg-field="exit"]')!.checked;
    const accepted = refusal(deal.terms, { salaryM, performanceExitClause: exit }, bonusM, years) === '';
    const total = salaryM + bonusM + deal.buyoutM;
    const short = total > deal.balanceM;
    const verdict = card.querySelector<HTMLElement>('[data-verdict]')!;
    const locked = card.querySelector('.hs-lock') !== null;
    verdict.textContent = locked
      ? 'Pilih peran lain dulu.'
      : short
      ? 'Kas tim tidak cukup untuk tawaran ini.'
      : accepted
        ? 'Tawaran ini memenuhi permintaannya.'
        : deal.terms.requiresExit && !exit
          ? 'Ia mewajibkan klausul keluar.'
          : 'Masih di bawah permintaannya.';
    verdict.classList.toggle('good', accepted && !short && !locked);
    const meter = card.querySelector<HTMLElement>('[data-meter]')!;
    meter.style.width = `${Math.min(100, (100 * salaryM) / deal.terms.salaryM)}%`;
    meter.classList.toggle('good', accepted);
    card.querySelector('[data-sum-pay]')!.textContent = money(salaryM + bonusM);
    card.querySelector('[data-sum-total]')!.textContent = money(total);
  };
  card.addEventListener('input', update);
  card.addEventListener('change', update);
  update();
}

export interface RdStripView {
  projects: { label: string; daysLeft: number; totalDays: number; gain: number; research: boolean }[];
  maxSlots: number;
  idleEngineers: number;
  engineers: number;
  wt: [number, number];
  cfd: [number, number];
}

export function rdStrip(v: RdStripView): string {
  const quota = (label: string, left: number, total: number) =>
    `<div class="hs-quota"><small>${label}</small><b>${left}<i>/${total}</i></b><span><i style="width:${total > 0 ? Math.min(100, (100 * left) / total) : 0}%"></i></span></div>`;
  const free = Math.max(0, v.maxSlots - v.projects.length);
  const slots = v.projects.map((p) => {
    const pct = p.totalDays > 0 ? Math.round((100 * (p.totalDays - p.daysLeft)) / p.totalDays) : 0;
    return `<div class="hs-slot"><b>${esc(p.label)}</b><small>${p.daysLeft} hari lagi · +${p.gain}${p.research ? ' riset' : ''}</small><span><i style="width:${pct}%"></i></span></div>`;
  }).join('') + (free > 0 ? `<div class="hs-slot empty"><b>${free} slot proyek kosong</b><small>Pilih part di bawah untuk mulai</small></div>` : '');
  return `<section class="hs-rd" aria-label="Ringkasan pengembangan">
    <div class="hs-slots">${slots}</div>
    <div class="hs-quotas">${quota('Engineer bebas', v.idleEngineers, v.engineers)}${quota('Wind tunnel', ...v.wt)}${quota('CFD', ...v.cfd)}</div>
  </section>`;
}

export interface CarMapAxis {
  key: string;
  partType: string;
  value: number;
  rank: number;
  deltaPct: number;
  leader: string;
  values: Record<string, number>;
}

export interface CarMapView {
  axes: CarMapAxis[];
  player: string;
  count: number;
  rivals: string[];
  /** Tim pembanding; kosong berarti tim terbaik di tiap komponen. */
  rival: string;
  car: 0 | 1;
}

const PART_NAME: Record<string, string> = {
  FRONT_WING: 'Front wing',
  UNDERFLOOR: 'Floor',
  REAR_WING: 'Rear wing',
  SIDEPODS: 'Sidepods',
  SUSPENSION: 'Suspensi',
};
const AXIS_NAME: Record<string, string> = {
  lowSpeedCorner: 'Tikungan lambat',
  highSpeedDownforce: 'Tikungan cepat',
  straightTopSpeed: 'Kecepatan lurus',
  dirtyAirTolerance: 'Udara kotor',
  coolingEfficiency: 'Pendinginan',
  tyrePreservation: 'Keawetan ban',
};

/** Mobil tampak atas: warna dan angka di tiap komponen menunjukkan peringkatnya di grid. */
export function carMap(v: CarMapView): string {
  const tone = (rank: number) => (rank === 1 ? 'top' : rank <= 3 ? 'good' : rank > v.count - 3 ? 'low' : 'mid');
  const sorted = [...v.axes].sort((a, b) => b.rank - a.rank || a.deltaPct - b.deltaPct);
  const weakest = sorted[0];
  const all = v.axes.flatMap((a) => Object.values(a.values));
  const min = Math.min(...all);
  const span = Math.max(...all) - min || 1;
  const at = (n: number) => (2 + (96 * (n - min)) / span).toFixed(1);
  // Floor memengaruhi dua hal; warna di mobil mengikuti yang lebih lemah.
  const worst = (part: string) => sorted.find((a) => a.partType === part)!;
  const part = (id: string, shapes: string, x: number, y: number) => {
    const a = worst(id);
    return `<g class="cm-part ${tone(a.rank)}${a === weakest && a.rank > 1 ? ' focus' : ''}" data-compare-part="${id}">${shapes}<circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y + 5}" text-anchor="middle">${a.rank}</text></g>`;
  };
  const car = `<svg class="cm-car" viewBox="0 0 400 200" aria-hidden="true">
    ${part('UNDERFLOOR', '<path d="M146 62 L172 46 H292 L318 66 V134 L292 154 H172 L146 138 Z"/>', 304, 100)}
    ${part('SUSPENSION', '<path class="arm" d="M96 44 L122 92 M116 44 L132 92 M96 156 L122 108 M116 156 L132 108 M318 44 L300 88 M338 44 L324 92 M318 156 L300 112 M338 156 L324 108"/><rect x="84" y="14" width="44" height="30" rx="7"/><rect x="84" y="156" width="44" height="30" rx="7"/><rect x="304" y="8" width="48" height="36" rx="8"/><rect x="304" y="156" width="48" height="36" rx="8"/>', 106, 29)}
    ${part('SIDEPODS', '<path d="M176 60 Q180 53 192 53 H256 Q280 58 290 78 V84 H176 Z"/><path d="M176 140 Q180 147 192 147 H256 Q280 142 290 122 V116 H176 Z"/>', 222, 69)}
    <path class="cm-body" d="M40 92 L120 86 L150 80 H270 L340 93 V107 L270 120 H150 L120 114 L40 108 Z"/>
    <path class="cm-cockpit" d="M168 100 Q168 87 186 87 H206 Q216 90 216 100 Q216 110 206 113 H186 Q168 113 168 100 Z"/>
    ${part('FRONT_WING', '<path d="M50 24 Q30 60 28 100 Q30 140 50 176 H34 Q14 140 12 100 Q14 60 34 24 Z"/>', 24, 100)}
    ${part('REAR_WING', '<rect x="352" y="48" width="28" height="104" rx="4"/>', 366, 100)}
  </svg>`;
  const rows = sorted
    .map((a) => {
      const rival = v.rival || a.leader;
      const others = v.rivals
        .filter((id) => id !== rival)
        .map((id) => `<i style="left:${at(a.values[id])}%"></i>`)
        .join('');
      const rivalDot = rival !== v.player ? `<i class="rival" style="left:${at(a.values[rival])}%"></i>` : '';
      const base = a.values[rival];
      const gap = rival === v.player ? 0 : 100 * (a.value / base - 1);
      return `<button type="button" class="cm-row ${tone(a.rank)}${a === weakest && a.rank > 1 ? ' focus' : ''}" data-compare-part="${a.partType}" aria-label="${PART_NAME[a.partType]}, ${AXIS_NAME[a.key]}, peringkat ${a.rank} dari ${v.count}. Tingkatkan">
        <b>${a.rank}</b>
        <span class="cm-name"><strong>${PART_NAME[a.partType]}</strong><small>${AXIS_NAME[a.key]}</small></span>
        <span class="cm-track">${others}${rivalDot}<i class="own" style="left:${at(a.value)}%"></i></span>
        <em>${rival === v.player ? 'Terbaik' : `${gap > 0 ? '+' : ''}${gap.toFixed(2)}%`}</em>
      </button>`;
    })
    .join('');
  return `<section class="hm-comparison cm">
    <div class="cm-head">
      <div class="hm-compare-controls">${[0, 1].map((i) => `<button type="button" data-compare-car="${i}" aria-pressed="${v.car === i}">Mobil ${i + 1}</button>`).join('')}</div>
      <p class="${tone(weakest.rank)}">${weakest.rank === 1 ? 'Semua komponen nomor 1' : `Paling lemah: <b>${PART_NAME[weakest.partType]}</b>`}</p>
      <select aria-label="Tim pembanding" data-compare-rival><option value="">Tim terbaik</option>${v.rivals.map((id) => `<option value="${esc(id)}" ${id === v.rival ? 'selected' : ''}>${esc(id)}</option>`).join('')}</select>
    </div>
    <div class="cm-body-grid">
      <div class="cm-visual">${car}<div class="cm-key"><span class="top">Nomor 1</span><span class="good">2-3</span><span class="mid">Tengah</span><span class="low">3 terbawah</span></div></div>
      <div class="cm-rows"><div class="cm-legend"><span class="own">Mobilmu</span><span class="rival">${v.rival ? esc(v.rival) : 'Terbaik'}</span><span>Tim lain</span><small>Makin kanan makin bagus</small></div>${rows}</div>
    </div>
  </section>`;
}
const bar = (label: string, value: number) =>
  `<div class="cr-bar"><small>${label}</small><span class="gr-bar"><i style="width:${Math.max(0, Math.min(100, value))}%"></i></span><b>${Math.round(value)}%</b></div>`;

export interface CrewMember {
  id: string;
  nameHtml: string;
  role: string;
  ovr?: number;
  morale?: number;
  salaryM?: number;
  /** HTML tombol tambahan, mis. promosi internal. */
  actionHtml: string;
}

/** Staf yang sedang bekerja di tim. */
export function crew(members: CrewMember[], color: string): string {
  return `<section class="cr">${members
    .map((m) => `<article class="cr-card">${face(m.id, esc(color), 'staff')}
      <div class="cr-who"><small>${esc(m.role)}</small><strong>${m.nameHtml}</strong>${m.salaryM === undefined ? '' : `<small>${money(m.salaryM)}/tahun</small>`}</div>
      ${m.ovr === undefined ? '' : ratingRing(m.ovr)}
      ${m.morale === undefined ? '' : bar('Morale', m.morale)}
      ${m.actionHtml ? `<div class="cr-act">${m.actionHtml}</div>` : ''}</article>`)
    .join('')}</section>`;
}

export interface RacePair {
  seat: number;
  engineerId: string;
  engineerHtml: string;
  driverId: string;
  driverName: string;
  affinity: number;
  ratings: { label: string; value: number }[];
}

/** Race engineer dan pembalapnya berdampingan, dengan kecocokan di tengah. */
export function racePairs(pairs: RacePair[], color: string): string {
  return `<section class="cr">${pairs
    .map((p) => `<article class="cr-card pair"><header>Mobil ${p.seat}</header>
      <div class="cr-duo"><div>${face(p.engineerId, esc(color), 'staff')}<small>Race engineer</small><strong>${p.engineerHtml}</strong></div>
        <div class="cr-link"><b>${Math.round(p.affinity)}%</b><span class="gr-bar"><i style="width:${p.affinity}%"></i></span><small>Kecocokan</small></div>
        <div>${face(p.driverId, esc(color), 'driver')}<small>Pembalap</small><strong>${esc(p.driverName)}</strong></div></div>
      ${p.ratings.map((x) => bar(x.label, x.value)).join('')}</article>`)
    .join('')}</section>`;
}
