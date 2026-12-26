/**
 * Markup tampilan sederhana untuk Gudang & pasang dan Stok mesin.
 * Hanya menyusun HTML dari data yang sudah dihitung gameMenu; aksi memakai atribut `data-*`.
 */
import { ratingRing } from './hubMarket';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const PART_SHORT: Record<string, string> = {
  FRONT_WING: 'Front wing',
  CHASSIS: 'Chassis',
  REAR_WING: 'Rear wing',
  SIDEPODS: 'Sidepods',
  SUSPENSION: 'Suspensi',
  UNDERFLOOR: 'Floor',
};

const PART_ICON: Record<string, string> = {
  FRONT_WING: '<path d="M3 11v13h5v-4c9-3 23-3 32 0v4h5V11l-5 3c-9-2-23-2-32 0z"/><path d="M21 4h6v10h-6z"/>',
  REAR_WING: '<path d="M4 4h5v24H4zM39 4h5v24h-5zM9 7h30v6H9zM9 17h30v4H9z"/>',
  UNDERFLOOR: '<path d="M4 9 14 4h22l8 6v12l-8 6H14L4 23z"/><path class="cut" d="M16 11h16M16 16h20M16 21h16"/>',
  SIDEPODS: '<path d="M4 25c1-12 10-18 21-18h11c6 0 8 5 8 11v7z"/><path class="cut" d="M10 21c1-5 4-8 9-9"/>',
  CHASSIS: '<path d="M2 21 17 13h5l4-6h5l3 6h6l6 4v7H2z"/>',
  SUSPENSION: '<path class="arm" d="M3 7 30 14M3 25 30 18"/><circle cx="35" cy="16" r="11"/><circle class="cut" cx="35" cy="16" r="5"/>',
};

const icon = (part: string) => `<svg class="gr-icon" viewBox="0 0 48 32" aria-hidden="true">${PART_ICON[part] ?? ''}</svg>`;
const pips = (have: number, queued: number, cap: number) =>
  `<span class="gr-pips${have <= 1 ? ' low' : ''}" role="img" aria-label="Cadangan ${have} dari ${cap}">${Array.from({ length: cap }, (_, i) => `<i class="${i < have ? 'on' : i < have + queued ? 'soon' : ''}"></i>`).join('')}</span>`;

export interface GarageSpec {
  id: string;
  part: string;
  version: number;
  rating: number;
  spares: number;
  queued: number;
  headroom: number;
  onCar: [boolean, boolean];
  quotes: { speed: string; days: number; costUsd: number }[];
}

export interface GarageView {
  specs: GarageSpec[];
  selectedId: string;
  cap: number;
  slots: [number, number];
  orders: { part: string; version: number; units: number; daysLeft: number; totalDays: number }[];
  /** Versi dan nilai part yang sedang terpasang, per mobil dan jenis part. */
  fitted: [Record<string, GarageSpec | undefined>, Record<string, GarageSpec | undefined>];
}

const SPEED: Record<string, string> = { NORMAL: 'Normal', RUSH: 'Cepat', EMERGENCY: 'Instan' };

export function garage(v: GarageView): string {
  const parts = Object.keys(PART_SHORT).filter((p) => v.specs.some((s) => s.part === p));
  const specsOf = (part: string) => v.specs.filter((s) => s.part === part).sort((a, b) => a.version - b.version);
  const latest = (part: string) => specsOf(part).slice(-1)[0];
  const picked = v.specs.find((s) => s.id === v.selectedId) ?? latest(parts[0]);
  if (!picked) return '<div class="hm-card hm-sub-card"><p>Belum ada part di gudang.</p></div>';
  const tiles = parts
    .map((part) => {
      const s = part === picked.part ? picked : latest(part);
      return `<button type="button" class="gr-tile${s.spares <= 1 ? ' low' : ''}" data-stock-pick="${esc(s.id)}" aria-pressed="${part === picked.part}">
        ${icon(part)}<strong>${PART_SHORT[part]}</strong>
        <span class="gr-bar"><i style="width:${s.rating}%"></i></span><b>${s.rating.toFixed(0)}%</b>
        ${pips(s.spares, s.queued, v.cap)}<b aria-hidden="true">${s.spares}/${v.cap}</b>
      </button>`;
    })
    .join('');
  const versions = specsOf(picked.part);
  const full = v.slots[0] >= v.slots[1];
  const cars = ([0, 1] as const)
    .map((car) => {
      const now = v.fitted[car][picked.part];
      const on = picked.onCar[car];
      return `<div class="gr-car${on ? ' on' : ''}"><b>Mobil ${car + 1}</b><small>${now ? `v${now.version} · ${now.rating.toFixed(0)}%` : 'kosong'}</small>
        ${on ? '<em>Terpasang ✓</em>' : `<button class="hs-btn main" type="button" data-fit="${esc(picked.id)}" data-fit-car="${car}" ${picked.spares < 1 ? 'disabled' : ''}>${picked.spares < 1 ? 'Stok habis' : `Pasang v${picked.version}`}</button>`}</div>`;
    })
    .join('');
  const make = picked.quotes
    .map((q) => {
      const blocked = picked.headroom < 1 || (full && q.speed !== 'EMERGENCY');
      return `<button type="button" class="gr-make" data-mfg="${esc(picked.id)}" data-mfg-speed="${q.speed}" ${blocked ? 'disabled' : ''}>
        <b>${SPEED[q.speed] ?? esc(q.speed)}</b><span>${q.days > 0 ? `${q.days} hari` : 'Langsung'}</span><small>$${(q.costUsd / 1e6).toFixed(2)} jt</small></button>`;
    })
    .join('');
  const orders = v.orders
    .map(
      (o) => `<div class="gr-order">${icon(o.part)}<div><b>${PART_SHORT[o.part] ?? esc(o.part)} v${o.version}${o.units > 1 ? ` ×${o.units}` : ''}</b><span class="gr-bar"><i style="width:${o.totalDays > 0 ? (100 * (o.totalDays - o.daysLeft)) / o.totalDays : 100}%"></i></span></div><small>${o.daysLeft} hari</small></div>`,
    )
    .join('');
  return `<section class="gr">
    <div class="gr-tiles">${tiles}</div>
    <div class="gr-detail">
      <div class="gr-spec">
        ${ratingRing(Math.round(picked.rating))}
        <div><strong>${PART_SHORT[picked.part]} v${picked.version}</strong><small>Cadangan ${picked.spares}/${v.cap}${picked.queued > 0 ? `, ${picked.queued} dibuat` : ''}</small>${pips(picked.spares, picked.queued, v.cap)}</div>
        ${versions.length > 1 ? `<div class="gr-versions">${versions.map((s) => `<button type="button" class="hs-btn" data-stock-pick="${esc(s.id)}" aria-pressed="${s === picked}">v${s.version}</button>`).join('')}</div>` : ''}
      </div>
      <div class="gr-cars">${cars}</div>
      <div class="gr-makes"><h3>Buat cadangan <small>${picked.headroom < 1 ? 'Gudang penuh' : full ? 'Pabrik penuh, hanya bisa instan' : `Pabrik ${v.slots[0]}/${v.slots[1]} terpakai`}</small></h3><div>${make}</div></div>
    </div>
    ${orders ? `<div class="gr-orders"><h3>Sedang dibuat</h3>${orders}</div>` : ''}
  </section>`;
}

const UNIT: Record<string, [string, string]> = {
  ICE: ['Mesin', '<path d="M5 9h3V6h8v3h3l2 3v6h-3l-2 2H8l-3-3zM2 11v6M10 3h4"/>'],
  TC: ['Turbo', '<path d="M12 5a7 7 0 1 0 7 7V5zM12 9a3 3 0 1 0 3 3"/>'],
  MGUK: ['MGU-K', '<path d="M13 2 5 14h6l-1 8 9-13h-6z"/>'],
  ES: ['Baterai', '<path d="M3 7h16v10H3zM21 10v4M7 10v4M11 10v4M15 10v4"/>'],
  CE: ['Elektronik', '<path d="M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>'],
  GBX: ['Gearbox', '<circle cx="12" cy="12" r="4"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>'],
};

export interface EngineCar {
  key: string;
  driver: string;
  lowestPct: number;
  penalty: number;
  types: {
    type: string;
    label: string;
    installedId?: string;
    units: { id: string; health: number; extra: boolean }[];
    extraCostM: number;
    extraPenalty: number;
  }[];
}

const health = (pct: number) => (pct < 45 ? 'bad' : pct < 70 ? 'warn' : 'ok');

/** Tiap unit digambar seperti sel baterai: tinggi isi dan angka menunjukkan kondisinya. */
export function engineStock(cars: EngineCar[]): string {
  return `<section class="en">${cars
    .map(
      (car, i) => `<div class="en-car">
      <header><div><b>Mobil ${i + 1}</b><small>${esc(car.driver)}</small></div>
        <div class="en-low ${health(car.lowestPct)}"><small>Terlemah</small><span class="gr-bar"><i style="width:${car.lowestPct}%"></i></span><b>${car.lowestPct.toFixed(0)}%</b></div>
        ${car.penalty > 0 ? `<em>Mundur ${car.penalty} grid</em>` : ''}</header>
      ${car.types
        .map((t) => {
          const [name, path] = UNIT[t.type] ?? [esc(t.label), ''];
          const cells = t.units
            .map((u, n) => {
              const on = u.id === t.installedId;
              return `<button type="button" class="en-cell ${health(u.health)}" style="--level:${u.health}%" data-pu-set="${car.key}:${t.type}:${esc(u.id)}" aria-pressed="${on}" aria-label="${name} unit ${n + 1}, kondisi ${u.health.toFixed(0)} persen${on ? ', terpasang' : ''}"><b>${u.health.toFixed(0)}%</b><small>${on ? 'Dipakai' : u.extra ? 'Extra' : `#${n + 1}`}</small></button>`;
            })
            .join('');
          return `<div class="en-row"><span class="en-name"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>${name}</span><div class="en-cells">${cells}
            <button type="button" class="en-add" data-pu-ask aria-label="Beli ${name} tambahan"><b>+</b></button></div>
            <div class="en-buy" hidden><span>Unit baru <b>$${t.extraCostM.toFixed(1)} jt</b>, start mundur <b>${t.extraPenalty} posisi</b></span><button type="button" class="hs-btn main" data-pu-buy="${car.key}:${t.type}">Beli</button></div></div>`;
        })
        .join('')}
    </div>`,
    )
    .join('')}</section>`;
}

const FACILITY: Record<string, [string, string]> = {
  designCentre: ['Pusat desain', '<path d="M5 25 9 13 25 3l4 5L14 21zM9 13l5 8M4 29h24"/>'],
  windTunnel: ['Wind tunnel', '<circle cx="9" cy="16" r="7"/><path d="M9 16V9M9 16l6 3.5M9 16l-6 3.5M20 9h9M20 16h7M20 23h9"/>'],
  cfdSimulator: ['CFD', '<path d="M3 5h26v17H3zM12 28h8M16 22v6M7 11c5-4 9 4 18 0M7 17c5-4 9 4 18 0"/>'],
  raceSimulator: ['Simulator balap', '<path d="M6 8h20l3 7-4 9h-5l-2-4h-4l-2 4H7l-4-9zM12 12h8v4h-8zM7 15h1M24 15h1"/>'],
  pitCrew: ['Latihan pit crew', '<circle cx="12" cy="18" r="9"/><circle cx="12" cy="18" r="4"/><path d="M19 5h10v6h-6l-2 5"/>'],
  scouting: ['Scouting', '<circle cx="9" cy="20" r="6"/><circle cx="23" cy="20" r="6"/><path d="M15 20h2M5 15 9 5h4v11M27 15 23 5h-4v11"/>'],
  hospitality: ['Hospitality', '<path d="M4 13h6l12-7v20l-12-7H4zM10 19v8h4v-6M26 12c2 2 2 6 0 8"/>'],
  powertrainDyno: ['Pusat mesin', '<path d="M8 11h3V7h10v4h4l3 4v9h-4l-3 3H11l-3-3zM4 14v9M14 3h6M18 12l-4 6h5l-3 5"/>'],
};

export interface FacilityCard {
  id: string;
  lvl: number;
  max: number;
  cond: number;
  /** Efek level sekarang dan level berikutnya, mis. "+3%" dan "+6%". */
  effect: { label: string; now: string; next?: string };
  upgradeM: number;
  canUpgrade: boolean;
  canRepair: boolean;
}

/** Kartu fasilitas: gambar, tangga level, kondisi, dan efek sekarang ke level berikutnya. */
export function facilities(cards: FacilityCard[]): string {
  return `<section class="fc">${cards
    .map((c) => {
      const [name, path] = FACILITY[c.id] ?? [esc(c.id), ''];
      const locked = c.lvl < 1;
      const max = c.lvl >= c.max;
      return `<article class="fc-card ${locked ? 'locked' : health(c.cond)}">
        <header><svg viewBox="0 0 32 32" aria-hidden="true">${path}</svg><div><strong>${name}</strong>
          <span class="fc-steps" role="img" aria-label="Level ${c.lvl} dari ${c.max}">${Array.from({ length: c.max }, (_, i) => `<i class="${i < c.lvl ? 'on' : ''}" style="height:${7 + i * 4}px"></i>`).join('')}<b>${locked ? 'Terkunci' : `Lv ${c.lvl}`}</b></span></div></header>
        <p class="fc-effect"><small>${c.effect.label}</small><b>${c.effect.now}</b>${c.effect.next ? `<i>→</i><em>${c.effect.next}</em>` : ''}</p>
        <div class="fc-cond">${locked ? '<small>Belum dibuka</small>' : `<small>Kondisi</small><span class="gr-bar"><i style="width:${c.cond}%"></i></span><b>${Math.round(c.cond)}%</b>`}</div>
        <footer><button type="button" class="hs-btn main" data-fac-up="${c.id}" ${c.canUpgrade ? '' : 'disabled'}>${max ? 'Maksimal' : `${locked ? 'Buka' : 'Naik level'} <small>$${c.upgradeM} jt</small>`}</button>
          ${locked || c.cond >= 100 ? '' : `<button type="button" class="hs-btn" data-fac-maint="${c.id}" ${c.canRepair ? '' : 'disabled'}>Rawat <small>$0.5 jt</small></button>`}</footer>
      </article>`;
    })
    .join('')}</section>`;
}
