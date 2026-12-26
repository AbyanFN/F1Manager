/**
 * Tampilan New Career Wizard: kartu tim Mode A, pilihan mesin & TRC, serta tab Skenario / Mesin /
 * Pembalap / Staf Mode B. Modul ini hanya merender HTML dari state yang diberikan `gameMenu.ts`;
 * listener dan perubahan state tetap di `gameMenu.ts`.
 */
import { getDriverDbById, type DriverDbEntry } from '../data/driversDatabase';
import {
  getCarEngineerById,
  getPowertrainHeadById,
  getRaceEngineerById,
  type CarEngineerDbEntry,
  type CarEngineerRole,
  type PowertrainHeadDbEntry,
  type RaceEngineerDbEntry,
} from '../data/engineersDatabase';
import { TEAMS_DATABASE, type TeamDbEntry } from '../data/teamsDatabase';
import {
  CUSTOM_TEAM_PRESETS,
  CUSTOM_TEAM_PRESET_IDS,
  FACILITY_IDS,
  TRC_CUSTOMER_COST_CAP_SAVING_M,
  TRC_CUSTOMER_EXTRA_RD_SLOTS,
  getTeamFacilityLevel,
  type CustomTeamPresetId,
} from '../sim/careerState';
import {
  SETUP_CAR_ROLES,
  SETUP_YOUTH_MAX_AGE,
  STAFF_BUDGET_IDS,
  STAFF_BUDGET_META,
  STAFF_FOCUS_IDS,
  STAFF_FOCUS_LABELS,
  getSetupCarEngineerPool,
  getSetupDriverPool,
  getSetupRaceEngineerPool,
  setupHireCost,
  type CustomTeamBudget,
  type CustomTeamRosterOverride,
  type StaffAutoCriteria,
} from '../sim/customTeamSetup';
import {
  NEW_WORKS_PU_HEAD_ID,
  PU_SUPPLIERS,
  PU_SUPPLIER_IDS,
  getSetupPowertrainHeads,
  quotePowertrainSetup,
  resolveDefaultPuSupplierId,
  setupSigningFeeUsd,
  type PowertrainChoice,
} from '../sim/powertrainProgram';

export type DriverSlot = 'car1' | 'car2' | 'reserve';
export type StaffSlot = CarEngineerRole | 'RE1' | 'RE2' | 'PU_HEAD';
export type DriverFilter = 'ALL' | 'FREE' | 'POACH' | 'YOUTH';
export type StaffFilter = 'ALL' | 'FREE' | 'POACH';

export interface SetupUiState {
  pu: PowertrainChoice | null;
  trc: boolean;
  roster: CustomTeamRosterOverride | null;
  driverSlot: DriverSlot;
  driverFilter: DriverFilter;
  staffSlot: StaffSlot;
  staffFilter: StaffFilter;
  staffMode: 'MANUAL' | 'AUTO';
  auto: StaffAutoCriteria;
  /** Ringkasan hasil isi otomatis terakhir. */
  notice: string;
}

export function createSetupUiState(): SetupUiState {
  return {
    pu: null,
    trc: true,
    roster: null,
    driverSlot: 'car1',
    driverFilter: 'ALL',
    staffSlot: 'TECHNICAL_DIRECTOR',
    staffFilter: 'ALL',
    staffMode: 'MANUAL',
    auto: { focus: 'SEIMBANG', allowPoach: false, budget: 'STANDAR' },
    notice: '',
  };
}

/** Resolver nama mode-aware (REAL / PARODY / kustom) milik `gameMenu.ts`. */
export interface SetupNames {
  esc: (s: string) => string;
  driver: (d: DriverDbEntry) => string;
  carEngineer: (e: CarEngineerDbEntry) => string;
  raceEngineer: (e: RaceEngineerDbEntry) => string;
}

const money = (usd: number): string => `${usd < 0 ? '−' : ''}$${(Math.abs(usd) / 1e6).toFixed(Math.abs(usd) < 9.995e6 ? 2 : 1)}M`;
const pressed = (on: boolean): string => `aria-pressed="${on}"${on ? ' data-on' : ''}`;

export function boardTargetLabel(objective: string): string {
  const pos = objective.match(/\d+/)?.[0];
  return pos ? `P${pos} Konstruktor` : objective;
}

function teamBadge(short: string | null): string {
  if (!short) return '<em class="cs-team is-free">FREE</em>';
  const team = TEAMS_DATABASE.find((t) => t.short === short);
  return `<em class="cs-team" style="--tc:${team?.color ?? '#64748b'}">${short}</em>`;
}

// ===== Mode A =====
export function ratingTone(rating: number): string {
  return rating >= 88 ? '#2dd4bf' : rating >= 80 ? '#60a5fa' : rating >= 75 ? '#fbbf24' : '#fb7185';
}

export function renderTeamHero(
  team: TeamDbEntry,
  carSvg: string,
  tier: { label: string; cls: string },
  names: SetupNames,
  isCurrent: boolean,
): string {
  const { esc } = names;
  const lvls = FACILITY_IDS.filter((f) => f !== 'powertrainDyno').map((f) => getTeamFacilityLevel(team, f));
  const avg = lvls.reduce((a, b) => a + b, 0) / lvls.length;
  const maxCash = Math.max(...TEAMS_DATABASE.map((t) => t.startingBalanceUsd));
  const bar = (label: string, value: string, pct: number) =>
    `<div class="cs-stat"><span>${label}</span><i><b style="width:${Math.round(Math.max(0, Math.min(100, pct)))}%"></b></i><strong>${value}</strong></div>`;
  const engineers = [team.raceEngineerIds.car1EngineerId, team.raceEngineerIds.car2EngineerId];
  const drivers = team.driverIds.map((id, i) => {
    const d = getDriverDbById(id);
    const re = getRaceEngineerById(engineers[i]);
    if (!d) return '';
    return `<div class="cs-driver"><b class="cs-num">#${d.number}</b><div><strong>${esc(names.driver(d))}</strong><small>Race Eng: ${re ? esc(names.raceEngineer(re)) : '-'}</small></div><em class="cs-ovr">${d.ovr}</em></div>`;
  }).join('');
  return `<div class="cs-hero" id="hm-nc-team-selected" data-selected-team="${team.short}" style="--tc:${team.livery.primary}">
    <div class="cs-hero-car">${carSvg}
      <strong id="hm-nc-team-name">${esc(team.name)}</strong>
      <div class="cs-badges"><span>${team.puStatus}</span><span class="hm-nc-tier-badge ${tier.cls}">${tier.label}</span><span>CAR ${team.rating}</span>${isCurrent ? '<span>TIM AKTIF</span>' : ''}</div>
    </div>
    <div class="cs-hero-info">
      <div class="cs-stats">
        ${bar('Mobil', `${team.rating}`, team.rating)}
        ${bar('Fasilitas', `Lv ${avg.toFixed(1)}`, avg * 20)}
        ${bar('Reputasi', `${team.reputation}`, team.reputation)}
        ${bar('Kas', `$${(team.startingBalanceUsd / 1e6).toFixed(0)}M`, (team.startingBalanceUsd / maxCash) * 100)}
      </div>
      <div class="cs-drivers">${drivers}</div>
      <div class="cs-target">🎯 Target: <b>${esc(boardTargetLabel(team.objectiveText))}</b></div>
    </div>
  </div>`;
}

// ===== Mesin & TRC =====
const SUPPLIER_SHORT: Record<string, string> = {
  FERRARI: 'Ferrari', MERCEDES: 'Mercedes', RBPT_FORD: 'RBPT-Ford', HONDA: 'Honda', AUDI: 'Audi',
};

function deltaLabel(delta: number): string {
  if (Math.abs(delta) < 0.005) return '<u class="is-even">tenaga ±0%</u>';
  return `<u class="${delta > 0 ? 'is-up' : 'is-down'}">tenaga ${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}%</u>`;
}

export function renderTechnicalSetup(team: TeamDbEntry, ui: SetupUiState, names: SetupNames): string {
  const { esc } = names;
  if (team.puStatus === 'WORKS') {
    const own = TEAMS_DATABASE.some((t) => t.short === team.short);
    return own
      ? `<div class="cs-works" id="hm-nc-works"><b>⚙ Full Works · ${esc(team.powerUnit)}</b><small>Tim pabrikan default Full Works &amp; mesin sendiri — perubahan paket musim depan bisa diatur in-game di tab Cars.</small></div>`
      : `<div class="cs-works" id="hm-nc-works"><b>⚙ Full Works · Mesin sendiri · Dyno Lv.2</b><small>Tanpa biaya sewa PU. Head of Powertrain: ${esc(getPowertrainHeadById(ui.pu?.headOfPowertrainId ?? NEW_WORKS_PU_HEAD_ID)?.fullName ?? '-')} (ganti di tab Staf).</small></div>`;
  }
  const inHouse = ui.pu?.mode === 'IN_HOUSE';
  const original = resolveDefaultPuSupplierId(team);
  const selected = ui.pu?.mode === 'CUSTOMER_PU' && ui.pu.supplierId ? ui.pu.supplierId : original;
  const suppliers = PU_SUPPLIER_IDS.map((id) => {
    const quote = quotePowertrainSetup(team, { mode: 'CUSTOMER_PU', supplierId: id });
    return `<button type="button" class="cs-pu" data-setup-pu="${id}" ${pressed(!inHouse && selected === id)} title="${esc(PU_SUPPLIERS[id].label)}">
      <strong>${SUPPLIER_SHORT[id]}</strong><span>$${PU_SUPPLIERS[id].leaseFeeM}M/musim</span>${id === original ? '<u class="is-even">bawaan</u>' : deltaLabel(quote.deltaPct)}</button>`;
  }).join('');
  const own = quotePowertrainSetup(team, { mode: 'IN_HOUSE' });
  const ownBtn = `<button type="button" class="cs-pu is-own" data-setup-pu="IN_HOUSE" ${pressed(inHouse)} ${own.ok ? '' : `disabled title="${esc(own.reason)}"`}>
      <strong>Mesin sendiri</strong><span>${money(own.costUsd)} luar cap</span>${own.ok ? deltaLabel(own.deltaPct) : `<u class="is-down">${esc(own.reason)}</u>`}</button>`;
  const trc = inHouse
    ? '<div class="cs-switch"><span><b>Full Works</b><small>Gearbox &amp; suspensi didesain sendiri bersama mesin.</small></span></div>'
    : `<button type="button" class="cs-switch" id="hm-nc-trc" role="switch" aria-checked="${ui.trc}"><span><b>Customer TRC</b><small>Hemat $${TRC_CUSTOMER_COST_CAP_SAVING_M}M Cost Cap · +${TRC_CUSTOMER_EXTRA_RD_SLOTS} Slot R&amp;D · suspensi terkunci ke pemasok</small></span><i>${ui.trc ? 'ON' : 'OFF'}</i></button>`;
  return `<div class="cs-tech"><div class="cs-label">PROGRAM MESIN (PU)</div><div class="cs-pu-row">${suppliers}${ownBtn}</div>${trc}</div>`;
}

export function renderPreSeasonToggle(on: boolean): string {
  return `<div class="cs-switch"><span><b>Pre-Season Testing (3 Hari)</b></span><div class="cs-onoff" role="group" aria-label="Pre-Season Testing">
    <button type="button" data-pst-wizard="ON" ${pressed(on)}>ON</button><button type="button" data-pst-wizard="OFF" ${pressed(!on)}>OFF</button></div></div>`;
}

// ===== Mode B =====
export const CUSTOM_PAGES = ['Identitas', 'Skenario', 'Mesin', 'Pembalap', 'Staf'] as const;

/** Navigasi 7 langkah Mode B. `current` 0..4 = halaman studio, 5 = Profil TP, 6 = Mulai. */
export function renderCustomNav(current: number, blocked: boolean): string {
  const steps = [...CUSTOM_PAGES, 'Profil TP', 'Mulai'];
  return `<nav class="cs-nav" aria-label="Langkah Mode B">${steps.map((label, i) => {
    const attr = i < 5 ? `data-ct-page="${i}"` : i === 5 ? 'data-ct-profile' : 'data-ct-start';
    const locked = (i === 5 && blocked) || (i === 6 && current !== 6);
    return `<button type="button" ${attr} ${pressed(i === current)} ${i < current ? 'data-done' : ''} ${locked ? 'disabled' : ''}>${label}</button>`;
  }).join('')}</nav>`;
}

export function renderBudgetBar(b: CustomTeamBudget): string {
  const cell = (label: string, usd: number, cls = '') => `<div class="${cls}"><small>${label}</small><b>${cls ? money(usd) : `−${money(usd)}`}</b></div>`;
  const over = b.remainingUsd < 0;
  return `<div class="cs-budget ${over ? 'is-over' : ''}" id="ct-budget" data-remaining="${b.remainingUsd}">
    ${cell('Modal Awal', b.capitalUsd, 'is-cap')}${cell('PU &amp; Entry', b.puEntryUsd)}${cell('Pembalap', b.driversUsd)}${cell('Staf', b.staffUsd)}${cell('Sisa Kas', b.remainingUsd, 'is-rest')}
  </div>${over ? `<div class="hm-ct-error" role="alert">Kas kurang ${money(-b.remainingUsd)}. Kurangi biaya mesin, pembalap, atau staf untuk melanjutkan.</div>` : ''}`;
}

const PRESET_PERK: Record<CustomTeamPresetId, string> = {
  UNDERDOG: 'Hemat & bangun dari nol',
  MIDFIELD: 'Modal seimbang',
  BILLIONAIRE: 'Belanja bintang',
  FACTORY_WORKS: '⚙ Mesin sendiri · Dyno Lv.2',
  YOUTH_ACADEMY: '★ Scouting & Simulator Lv.2',
  FALLEN_GIANT: '♜ Design & Wind Tunnel Lv.2 (55%)',
};

export function renderPresetCards(active: CustomTeamPresetId, names: SetupNames): string {
  return `<div class="cs-presets">${CUSTOM_TEAM_PRESET_IDS.map((id) => {
    const p = CUSTOM_TEAM_PRESETS[id];
    return `<button type="button" class="cs-preset" data-ct-preset="${id}" ${pressed(active === id)} title="${names.esc(p.blurb)}">
      <strong>${names.esc(p.label)}</strong>
      <div class="cs-trio"><span><small>Kas</small>$${(p.startingBalanceUsd / 1e6).toFixed(0)}M</span><span><small>Rep</small>${p.reputation}</span><span><small>Mobil</small>${p.carRating}</span></div>
      <em>${PRESET_PERK[id]}</em><small>🎯 ${boardTargetLabel(p.objectiveText)}</small>
    </button>`;
  }).join('')}</div>`;
}

function filterRow<T extends string>(attr: string, current: T, options: ReadonlyArray<readonly [T, string]>): string {
  return `<div class="cs-chips">${options.map(([id, label]) => `<button type="button" ${attr}="${id}" ${pressed(current === id)}>${label}</button>`).join('')}</div>`;
}

export function rosterDriverId(r: CustomTeamRosterOverride, slot: DriverSlot): string | null {
  return slot === 'car1' ? r.car1DriverId : slot === 'car2' ? r.car2DriverId : r.reserveDriverId ?? null;
}

const DRIVER_SLOT_LABELS: Record<DriverSlot, string> = { car1: 'Car #1', car2: 'Car #2', reserve: 'Reserve' };

export function renderDriversPage(ui: SetupUiState, names: SetupNames): string {
  const { esc } = names;
  const roster = ui.roster!;
  const slots = (['car1', 'car2', 'reserve'] as const).map((slot) => {
    const id = rosterDriverId(roster, slot);
    const d = id ? getDriverDbById(id) : undefined;
    return `<div class="cs-slot"><button type="button" data-setup-driver-slot="${slot}" ${pressed(ui.driverSlot === slot)}>
      <small>${DRIVER_SLOT_LABELS[slot]}${slot === 'reserve' ? ' · opsional' : ''}</small>
      <strong>${d ? esc(names.driver(d)) : 'Kosong'}</strong>
      ${d ? `<span>${teamBadge(d.currentTeamShort)} OVR ${d.ovr} · ${money(setupHireCost(d).totalUsd)}</span>` : ''}</button>
      ${slot === 'reserve' && d ? '<button type="button" class="cs-clear" data-setup-clear-reserve aria-label="Kosongkan reserve">✕</button>' : ''}</div>`;
  }).join('');
  const pool = getSetupDriverPool().filter((d) =>
    ui.driverFilter === 'FREE' ? !d.currentTeamShort
      : ui.driverFilter === 'POACH' ? !!d.currentTeamShort
        : ui.driverFilter === 'YOUTH' ? d.age <= SETUP_YOUTH_MAX_AGE : true);
  const current = rosterDriverId(roster, ui.driverSlot);
  const rows = pool.map((d) => {
    const cost = setupHireCost(d);
    const usedIn = (['car1', 'car2', 'reserve'] as const).find((s) => rosterDriverId(roster, s) === d.id);
    return `<button type="button" class="cs-row" data-setup-driver="${d.id}" ${pressed(current === d.id)}>
      <span class="cs-name"><strong>${esc(names.driver(d))}</strong><small>${d.age} th · ${teamBadge(d.currentTeamShort)}${usedIn ? ` · ${DRIVER_SLOT_LABELS[usedIn]}` : ''}</small></span>
      <span class="cs-cell"><small>OVR</small><b>${d.ovr}</b></span><span class="cs-cell"><small>POT</small><b>${d.potential}</b></span>
      <span class="cs-cell is-wide"><small>${cost.buyoutUsd ? 'Buyout' : 'Signing'}</small><b>${money(cost.totalUsd)}</b></span>
      <span class="cs-cell is-wide"><small>Gaji/musim</small><b>$${d.salaryM}M</b></span></button>`;
  }).join('');
  return `<div class="cs-split"><aside>${slots}<button type="button" class="hm-mini-go cs-auto" id="ct-auto-drivers">⚡ Isi Otomatis</button></aside>
    <section>${filterRow('data-setup-driver-filter', ui.driverFilter, [['ALL', 'Semua'], ['FREE', 'Free Agent'], ['POACH', 'Bajak Tim F1'], ['YOUTH', `Talenta Muda (≤${SETUP_YOUTH_MAX_AGE})`]])}
    <div class="cs-list" data-keep-scroll="drivers-${ui.driverFilter}">${rows}</div></section></div>`;
}

const STAFF_SLOT_LABELS: Record<StaffSlot, string> = {
  TECHNICAL_DIRECTOR: 'Technical Director',
  HEAD_OF_AERO: 'Head of Aero',
  CHIEF_DESIGNER: 'Chief Designer',
  RE1: 'Race Engineer #1',
  RE2: 'Race Engineer #2',
  PU_HEAD: 'Head of Powertrain',
};

type StaffRow = { id: string; name: string; from: string | null; ovr: number; specialty: string; costUsd: number };

function staffRow(e: CarEngineerDbEntry | RaceEngineerDbEntry, names: SetupNames): StaffRow {
  return {
    id: e.id,
    name: 'role' in e ? names.carEngineer(e) : names.raceEngineer(e),
    from: e.currentTeamShort,
    ovr: e.ovr,
    specialty: e.specialty,
    costUsd: setupHireCost(e).totalUsd,
  };
}

function headRow(h: PowertrainHeadDbEntry, isFactory: boolean): StaffRow {
  const free = isFactory && h.id === NEW_WORKS_PU_HEAD_ID;
  return { id: h.id, name: h.fullName, from: null, ovr: h.ovr, specialty: h.specialty, costUsd: free ? 0 : setupSigningFeeUsd(h.salaryM) };
}

export function renderStaffPage(
  ui: SetupUiState,
  presetId: CustomTeamPresetId,
  budget: CustomTeamBudget,
  names: SetupNames,
): string {
  const { esc } = names;
  const roster = ui.roster!;
  const isFactory = CUSTOM_TEAM_PRESETS[presetId].puStatus === 'WORKS';
  const inHouse = budget.powertrain.choice.mode === 'IN_HOUSE';
  const chosen = (slot: StaffSlot): StaffRow | null => {
    if (slot === 'PU_HEAD') {
      const h = getPowertrainHeadById(budget.powertrain.choice.headOfPowertrainId);
      return h ? headRow(h, isFactory) : null;
    }
    const e = slot === 'RE1' || slot === 'RE2'
      ? getRaceEngineerById(roster.raceEngineerIds?.[slot === 'RE1' ? 'car1EngineerId' : 'car2EngineerId'] ?? '')
      : getCarEngineerById(roster.carEngineerIds?.[slot] ?? '');
    return e ? staffRow(e, names) : null;
  };
  const slotIds: StaffSlot[] = [...SETUP_CAR_ROLES, 'RE1', 'RE2', ...(inHouse ? (['PU_HEAD'] as const) : [])];
  const active: StaffSlot = slotIds.includes(ui.staffSlot) ? ui.staffSlot : 'TECHNICAL_DIRECTOR';
  const slots = slotIds.map((slot) => {
    const e = chosen(slot);
    return `<div class="cs-slot"><button type="button" data-setup-staff-slot="${slot}" ${pressed(ui.staffMode === 'MANUAL' && active === slot)}>
      <small>${STAFF_SLOT_LABELS[slot]}</small><strong>${e ? esc(e.name) : 'Kosong'}</strong>
      ${e ? `<span>${teamBadge(e.from)} OVR ${e.ovr} · ${money(e.costUsd)}</span>` : ''}</button></div>`;
  }).join('');
  const mode = filterRow('data-setup-staff-mode', ui.staffMode, [['MANUAL', 'Manual'], ['AUTO', 'Otomatis']]);
  if (ui.staffMode === 'AUTO') {
    const cash = budget.remainingUsd + budget.staffUsd;
    return `<div class="cs-split"><aside>${slots}</aside><section>${mode}<div class="cs-criteria">
      <div class="cs-label">FOKUS TIM</div>${filterRow('data-setup-focus', ui.auto.focus, STAFF_FOCUS_IDS.map((id) => [id, STAFF_FOCUS_LABELS[id]] as const))}
      <div class="cs-label">POOL</div>${filterRow('data-setup-pool', ui.auto.allowPoach ? 'POACH' : 'FREE', [['FREE', 'Free Agent Saja'], ['POACH', 'Izinkan Bajak Tim F1']])}
      <div class="cs-label">BATAS BUDGET (dari ${money(Math.max(0, cash))})</div>${filterRow('data-setup-budget', ui.auto.budget, STAFF_BUDGET_IDS.map((id) => [id, STAFF_BUDGET_META[id].label] as const))}
      <button type="button" class="hm-mini-go hm-nc-go-primary" id="ct-auto-staff">⚡ Cari Otomatis</button>
      ${ui.notice ? `<div class="cs-result" role="status">${esc(ui.notice)}</div>` : ''}</div></section></div>`;
  }
  const current = chosen(active);
  const pool: StaffRow[] = active === 'PU_HEAD'
    ? getSetupPowertrainHeads().map((h) => headRow(h, isFactory))
    : (active === 'RE1' || active === 'RE2' ? getSetupRaceEngineerPool() : getSetupCarEngineerPool(active)).map((e) => staffRow(e, names));
  const rows = pool
    .filter((e) => (ui.staffFilter === 'FREE' ? !e.from : ui.staffFilter === 'POACH' ? !!e.from : true))
    .map((e) => {
      const after = budget.remainingUsd + (current?.costUsd ?? 0) - e.costUsd;
      return `<button type="button" class="cs-row" data-setup-staff="${e.id}" ${pressed(current?.id === e.id)}>
        <span class="cs-name"><strong>${esc(e.name)}</strong><small>${teamBadge(e.from)} ${esc(e.specialty)}</small></span>
        <span class="cs-cell"><small>OVR</small><b>${e.ovr}</b></span>
        <span class="cs-cell is-wide"><small>${e.from ? 'Buyout' : 'Signing'}</small><b>${money(e.costUsd)}</b></span>
        <span class="cs-cell is-wide ${after < 0 ? 'is-bad' : ''}"><small>Sisa kas</small><b>${money(after)}</b></span></button>`;
    }).join('');
  const filter = active === 'PU_HEAD' ? '' : filterRow('data-setup-staff-filter', ui.staffFilter, [['ALL', 'Semua'], ['FREE', 'Free Agent'], ['POACH', 'Bajak Tim F1']]);
  return `<div class="cs-split"><aside>${slots}</aside><section><div class="cs-bar">${mode}${filter}</div>
    <div class="cs-list" data-keep-scroll="staff-${active}-${ui.staffFilter}">${rows}</div></section></div>`;
}
