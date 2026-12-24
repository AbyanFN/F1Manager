import { DRIVERS_DATABASE, getDriverDbById } from '../data/driversDatabase';
import { TEAMS_DATABASE, type TeamDbEntry } from '../data/teamsDatabase';
import {
  addInboxEmail,
  boardObjective,
  getPlayerTeam,
  normalizePressureAndTargets,
  transferPlayerTeam,
  type BoardOfferKind,
  type BoardTeamOffer,
  type CareerStateV2,
  type DriverTargetTier,
  type PreRaceTargetOutcome,
  type PreRaceTargetOutcomeKind,
  type PreRaceTargetPick,
} from './careerState';
import { developDriver } from './driverDevelopment';

// ===== TASK-20: Tekanan Board (Pemecatan & Pindah Tim) + Target Finis Pre-Race =====

export const DRIVER_TARGET_TIERS: readonly DriverTargetTier[] = ['CONSERVATIVE', 'REALISTIC', 'AMBITIOUS'];

export const DRIVER_TARGET_TIER_META: Record<
  DriverTargetTier,
  { label: string; offset: number; bonusUsd: number; moraleGain: number; confidenceBoost: number; hint: string }
> = {
  CONSERVATIVE: {
    label: 'Conservative',
    offset: 3,
    bonusUsd: 120_000,
    moraleGain: 3,
    confidenceBoost: 3,
    hint: 'Target aman +3 posisi. Bonus kecil; bintang tim (baseline P1–P3) merasa diremehkan.',
  },
  REALISTIC: {
    label: 'Realistic',
    offset: 0,
    bonusUsd: 350_000,
    moraleGain: 5,
    confidenceBoost: 4,
    hint: 'Sesuai baseline mobil & pembalap.',
  },
  AMBITIOUS: {
    label: 'Ambitious',
    offset: -3,
    bonusUsd: 750_000,
    moraleGain: 8,
    confidenceBoost: 8,
    hint: 'Target muluk: beban mental −6 morale sebelum start, bonus & lonjakan confidence terbesar.',
  },
};

/** Beban mental pre-race untuk target AMBITIOUS (morale pembalap turun sebelum start). */
export const AMBITIOUS_MENTAL_BURDEN = 6;
/** Penalti morale bila target CONSERVATIVE dipakai pembalap bintang (baseline P1–P3). */
export const UNDERESTIMATED_MORALE_PENALTY = 5;
/** Tim dianggap kecil bila rating ≤ nilai ini (syarat tawaran promosi akhir musim). */
export const SMALL_TEAM_RATING_MAX = 82;
/** Posisi konstruktor maksimum agar tim kecil dianggap overachieve (tawaran tim besar). */
export const PROMOTION_RANK_MAX = 3;

function moraleOf(state: CareerStateV2, driverId: string): number {
  return developDriver(state, driverId).seasonMorale ?? 70;
}

function setMorale(state: CareerStateV2, driverId: string, value: number): void {
  const driver = developDriver(state, driverId);
  driver.seasonMorale = Math.max(0, Math.min(100, Math.round(value)));
}

/** Pastikan state `pressureAndTargets` ada & valid (pola sama dengan `ensureGreyAreaState`). */
export function ensurePressureState(state: CareerStateV2): boolean {
  const cur = state.pressureAndTargets;
  if (cur && typeof cur === 'object' && Array.isArray(cur.pendingOffers) && cur.confidenceBoosts &&
    typeof cur.confidenceBoosts === 'object') {
    return false;
  }
  state.pressureAndTargets = normalizePressureAndTargets(cur);
  return true;
}

function ovrOf(state: CareerStateV2, driverId: string): number {
  return state.driverProgression?.[driverId]?.ovr ?? getDriverDbById(driverId)?.ovr ?? 60;
}

/**
 * Baseline resmi (target kualifikasi/ekspektasi) untuk sebuah pembalap: peringkat OVR di antara
 * seluruh pembalap F1 + kursi aktif pemain, clamp 1..20. Dipakai `preparedScore` di `main.ts`
 * (TASK-12/13) dan sebagai acuan target finis pre-race. 0 bila driver tidak dikenal.
 */
export function getQualifyingTargetPosition(state: CareerStateV2, driverId: string): number {
  if (!driverId) return 0;
  const ids = new Set<string>();
  for (const d of DRIVERS_DATABASE) if (d.tier === 'F1') ids.add(d.id);
  for (const id of Object.values(state.activeSeats)) if (id) ids.add(id);
  ids.add(driverId);
  const ranked = [...ids].sort((a, b) => ovrOf(state, b) - ovrOf(state, a) || a.localeCompare(b));
  const idx = ranked.indexOf(driverId);
  if (idx < 0) return 0;
  return Math.max(1, Math.min(20, idx + 1));
}

/** Target finis resmi untuk tier pilihan pemain (Conservative +3, Realistic 0, Ambitious −3). */
export function getPreRaceTargetPosition(state: CareerStateV2, driverId: string, tier: DriverTargetTier): number {
  const base = getQualifyingTargetPosition(state, driverId);
  const meta = DRIVER_TARGET_TIER_META[tier];
  if (!base) return Math.max(1, Math.min(20, 15 + meta.offset));
  return Math.max(1, Math.min(20, base + meta.offset));
}

/** Target finis pre-race aktif milik kursi (hanya berlaku di musim/ronde & pembalap yang sama). */
export function getPreRaceTargetPick(state: CareerStateV2, seat: 0 | 1): PreRaceTargetPick | null {
  const pre = state.pressureAndTargets?.preRace;
  if (!pre || pre.season !== state.seasonYear || pre.round !== state.currentRound) return null;
  const pick = seat === 0 ? pre.picks.car1 : pre.picks.car2;
  if (!pick) return null;
  const driverId = seat === 0 ? state.activeSeats.car1DriverId : state.activeSeats.car2DriverId;
  return pick.driverId === driverId ? pick : null;
}

/**
 * Pilih/ubah target finis pre-race untuk Car #1 / Car #2 sebelum GP ronde berjalan.
 * Mengubah pilihan membalikkan beban mental pilihan sebelumnya (idempoten saat pilih ulang).
 */
export function setPreRaceTarget(
  state: CareerStateV2,
  seat: 0 | 1,
  tier: DriverTargetTier,
): { ok: boolean; message: string } {
  if (!DRIVER_TARGET_TIERS.includes(tier)) return { ok: false, message: 'Tier target tidak dikenal.' };
  if (state.raceCompletedThisRound) {
    return { ok: false, message: 'Balapan ronde ini sudah selesai — target finis dikunci sampai GP berikutnya.' };
  }
  ensurePressureState(state);
  const pressure = state.pressureAndTargets;
  const driverId = seat === 0 ? state.activeSeats.car1DriverId : state.activeSeats.car2DriverId;
  if (!driverId) return { ok: false, message: 'Kursi pembalap kosong — tidak ada target yang bisa dipilih.' };
  const prev = getPreRaceTargetPick(state, seat);
  if (prev && prev.tier === 'AMBITIOUS') {
    setMorale(state, driverId, moraleOf(state, driverId) + AMBITIOUS_MENTAL_BURDEN);
  }
  if (!pressure.preRace || pressure.preRace.season !== state.seasonYear || pressure.preRace.round !== state.currentRound) {
    pressure.preRace = { season: state.seasonYear, round: state.currentRound, picks: { car1: null, car2: null } };
  }
  pressure.preRace.picks[seat === 0 ? 'car1' : 'car2'] = { tier, driverId };
  if (tier === 'AMBITIOUS') {
    setMorale(state, driverId, moraleOf(state, driverId) - AMBITIOUS_MENTAL_BURDEN);
  }
  const target = getPreRaceTargetPosition(state, driverId, tier);
  const burden = tier === 'AMBITIOUS' ? ` · beban mental −${AMBITIOUS_MENTAL_BURDEN} morale sebelum start` : '';
  return {
    ok: true,
    message: `Target Car #${seat + 1} · ${DRIVER_TARGET_TIER_META[tier].label} · minimal P${target} atau lebih baik${burden}`,
  };
}

export interface PreRaceResultInput {
  driverId: string;
  position: number;
  dnf: boolean;
  dsq: boolean;
}

/**
 * Evaluasi target finis setelah GP: capai target → bonus kas (langsung `balanceUsd`, terpisah dari
 * `commercial.lastGP` TASK-18) + morale + boost Driver Confidence GP berikutnya; terlalu rendah
 * untuk bintang → morale turun; DNF/meleset → tanpa bonus.
 */
export function evaluatePreRaceTargetsOnResult(
  state: CareerStateV2,
  results: PreRaceResultInput[],
): { outcomes: PreRaceTargetOutcome[]; bonusUsd: number; notice: string } {
  ensurePressureState(state);
  const pressure = state.pressureAndTargets;
  const outcomes: PreRaceTargetOutcome[] = [];
  let totalBonus = 0;
  const next = state.currentRound >= 24
    ? { season: state.seasonYear + 1, round: 1 }
    : { season: state.seasonYear, round: state.currentRound + 1 };
  for (const seat of [0, 1] as const) {
    const pick = getPreRaceTargetPick(state, seat);
    if (!pick) continue;
    const input = results.find((r) => r.driverId === pick.driverId);
    if (!input) continue;
    const tier = pick.tier;
    const meta = DRIVER_TARGET_TIER_META[tier];
    const targetPosition = getPreRaceTargetPosition(state, pick.driverId, tier);
    const baseline = getQualifyingTargetPosition(state, pick.driverId);
    const finished = input.dnf || input.dsq ? null : input.position;
    let outcome: PreRaceTargetOutcomeKind;
    let bonusUsd = 0;
    let moraleDelta = 0;
    if (finished == null) {
      outcome = 'DNF';
    } else if (tier === 'CONSERVATIVE' && baseline > 0 && baseline <= 3) {
      outcome = 'UNDERESTIMATED';
      moraleDelta = -UNDERESTIMATED_MORALE_PENALTY;
    } else if (finished <= targetPosition) {
      outcome = 'ACHIEVED';
      bonusUsd = meta.bonusUsd;
      moraleDelta = meta.moraleGain;
      pressure.confidenceBoosts[pick.driverId] = { season: next.season, round: next.round, boost: meta.confidenceBoost };
    } else {
      outcome = 'MISSED';
    }
    if (moraleDelta !== 0) setMorale(state, pick.driverId, moraleOf(state, pick.driverId) + moraleDelta);
    totalBonus += bonusUsd;
    outcomes.push({
      season: state.seasonYear,
      round: state.currentRound,
      seat,
      driverId: pick.driverId,
      tier,
      targetPosition,
      finishPosition: finished,
      outcome,
      bonusUsd,
      moraleDelta,
    });
  }
  if (outcomes.length === 0) return { outcomes, bonusUsd: 0, notice: '' };
  if (totalBonus > 0) state.balanceUsd += totalBonus;
  pressure.lastOutcomes = outcomes;
  const bits = outcomes.map((o) => {
    const label = DRIVER_TARGET_TIER_META[o.tier].label;
    const finish = o.finishPosition == null ? 'DNF' : `P${o.finishPosition}`;
    if (o.outcome === 'ACHIEVED') {
      return `Car #${o.seat + 1} ${label} P${o.targetPosition} ✓ (${finish}, +$${Math.round(o.bonusUsd / 1000)}k, morale +${o.moraleDelta})`;
    }
    if (o.outcome === 'UNDERESTIMATED') {
      return `Car #${o.seat + 1} target terlalu rendah untuk bintang (morale ${o.moraleDelta})`;
    }
    if (o.outcome === 'DNF') return `Car #${o.seat + 1} ${label} · DNF`;
    return `Car #${o.seat + 1} ${label} P${o.targetPosition} ✗ (${finish})`;
  });
  const notice = `TARGET FINIS GP · ${bits.join(' · ')}`;
  addInboxEmail(state, {
    from: 'Team Principal Office',
    role: 'Pre-Race Target',
    subject: `Target Finis GP · R${state.currentRound} · ${outcomes.some((o) => o.outcome === 'ACHIEVED') ? 'Bonus Tercapai' : 'Evaluasi'}`,
    body: `${notice}. Bonus target${totalBonus > 0 ? ` $${totalBonus.toLocaleString('en-US')}` : ''} dibayarkan langsung ke saldo kas aktual, terpisah dari pendapatan komersial GP.`,
    tag: 'BOARD',
  });
  return { outcomes, bonusUsd: totalBonus, notice };
}

/** Boost Driver Confidence untuk GP berikutnya setelah target finis sebelumnya tercapai. */
export function getDriverConfidenceBonus(state: CareerStateV2, driverId: string): number {
  const boost = state.pressureAndTargets?.confidenceBoosts?.[driverId];
  if (!boost) return 0;
  return boost.season === state.seasonYear && boost.round === state.currentRound ? Math.max(0, boost.boost) : 0;
}

function buildBoardOffer(state: CareerStateV2, team: TeamDbEntry, kind: BoardOfferKind, rank?: number): BoardTeamOffer {
  const current = getPlayerTeam(state);
  const headline = kind === 'DISMISSAL_RESCUE'
    ? `${team.name} menawarkan kursi Team Principal untuk bangkit`
    : `${team.name} menawarkan kontrak baru setelah musim overachieve`;
  const detail = kind === 'DISMISSAL_RESCUE'
    ? `Board ${current.name} memecatmu setelah Board Confidence 0%. ${team.name} (rating ${team.rating} · target ${team.objectiveText}) memberi kesempatan membangun ulang proyek dengan kontrak 2 musim.`
    : `Kamu membawa ${current.name} (rating ${current.rating}) finis P${rank ?? PROMOTION_RANK_MAX} konstruktor. ${team.name} (rating ${team.rating}) menawarkan kontrak 2 musim mulai musim ${state.seasonYear}.`;
  return {
    id: `offer_${kind}_${team.short}_${state.seasonYear}_${state.currentRound}`,
    teamId: team.short,
    kind,
    season: state.seasonYear,
    round: state.currentRound,
    contractYears: 2,
    headline,
    detail,
  };
}

function pickDismissalTeams(state: CareerStateV2): TeamDbEntry[] {
  const current = getPlayerTeam(state);
  const pool = TEAMS_DATABASE.filter((t) => t.short !== state.playerTeamId).sort((a, b) => a.rating - b.rating);
  const weaker = pool.filter((t) => t.rating < current.rating);
  if (weaker.length >= 2) return weaker.slice(0, 2);
  const notBigger = pool.filter((t) => t.rating <= current.rating);
  if (notBigger.length >= 2) return notBigger.slice(0, 2);
  return pool.slice(0, 2);
}

/**
 * Dipanggil tepat setelah evaluasi GP (`recordRaceResult`): bila Board Confidence menyentuh 0%,
 * Board memecat pemain dan menawarkan kursi di tim lain (bukan game over). Idempoten per musim.
 */
export function evaluateBoardPressureAfterGP(state: CareerStateV2): { fired: boolean; notice: string } {
  ensurePressureState(state);
  const pressure = state.pressureAndTargets;
  if (state.boardConfidence > 0) return { fired: false, notice: '' };
  if (pressure.firedSeason === state.seasonYear && pressure.pendingOffers.some((o) => o.kind === 'DISMISSAL_RESCUE')) {
    return { fired: false, notice: '' };
  }
  const offers = pickDismissalTeams(state).map((team) => buildBoardOffer(state, team, 'DISMISSAL_RESCUE'));
  if (offers.length === 0) return { fired: false, notice: '' };
  pressure.pendingOffers = [...pressure.pendingOffers.filter((o) => o.kind !== 'DISMISSAL_RESCUE'), ...offers];
  pressure.dismissals += 1;
  pressure.firedSeason = state.seasonYear;
  const current = getPlayerTeam(state);
  const names = offers.map((o) => TEAMS_DATABASE.find((t) => t.short === o.teamId)?.name ?? o.teamId).join(' / ');
  addInboxEmail(state, {
    from: 'Board of Directors',
    role: 'Team Ownership',
    subject: `BOARD DISMISSAL · ${current.name} (Confidence 0%)`,
    body: `Board ${current.name} resmi memecatmu setelah Board Confidence menyentuh 0%. Karier tidak berakhir di sini: ${names} menawarkan kursi Team Principal. Buka tab Board untuk menerima kontrak tim baru dan bangkit.`,
    tag: 'BOARD',
  });
  return {
    fired: true,
    notice: `BOARD DISMISSAL · ${current.name} memecatmu · tawaran tim baru siap di tab Board (${names})`,
  };
}

/**
 * Rollover akhir musim (dipanggil `handleContinue` setelah `advanceCareerRound`): overachieve di
 * tim kecil (rating ≤ 82) dengan finis 3 besar konstruktor → tim besar menawarkan kontrak baru.
 */
export function processSeasonRolloverBoardOffers(
  state: CareerStateV2,
  finishedSeason: number,
): { offered: boolean; notice: string } {
  ensurePressureState(state);
  const pressure = state.pressureAndTargets;
  if (pressure.promotionOfferedSeason === finishedSeason) return { offered: false, notice: '' };
  const history = [...state.seasonHistory].reverse().find((h) => h.season === finishedSeason);
  if (!history) return { offered: false, notice: '' };
  const order = Object.entries(history.teamPoints).sort((a, b) => b[1] - a[1]);
  const rank = order.findIndex(([short]) => short === state.playerTeamId) + 1;
  const current = getPlayerTeam(state);
  if (rank < 1 || rank > PROMOTION_RANK_MAX || current.rating > SMALL_TEAM_RATING_MAX) {
    return { offered: false, notice: '' };
  }
  const bigger = TEAMS_DATABASE
    .filter((t) => t.short !== state.playerTeamId && t.rating >= current.rating + 8)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 2);
  if (bigger.length === 0) return { offered: false, notice: '' };
  const offers = bigger.map((team) => buildBoardOffer(state, team, 'PROMOTION', rank));
  pressure.pendingOffers = [...pressure.pendingOffers.filter((o) => o.kind !== 'PROMOTION'), ...offers];
  pressure.promotionOfferedSeason = finishedSeason;
  const names = bigger.map((t) => `${t.name} (rating ${t.rating})`).join(' / ');
  addInboxEmail(state, {
    from: 'Team Principal Market',
    role: 'Contracts',
    subject: `PROMOTION OFFER · ${bigger.map((t) => t.name).join(' / ')}`,
    body: `Kamu membawa ${current.name} (rating ${current.rating}) finis P${rank} konstruktor musim ${finishedSeason}. ${names} menawarkan kontrak baru mulai musim ${state.seasonYear}. Buka tab Board untuk menerima atau menolak tawaran.`,
    tag: 'CONTRACT',
  });
  return {
    offered: true,
    notice: `PROMOTION OFFER · ${bigger.map((t) => t.name).join(' / ')} mengincar jasamu (tab Board)`,
  };
}

/** Terima tawaran tim: pindah tim (identity, roster, staf, fasilitas, Board) tanpa merusak data lintas-task. */
export function acceptBoardOffer(state: CareerStateV2, offerId: string): { ok: boolean; message: string } {
  ensurePressureState(state);
  const offer = state.pressureAndTargets.pendingOffers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, message: 'Tawaran tim tidak ditemukan.' };
  const oldTeam = getPlayerTeam(state);
  if (!transferPlayerTeam(state, offer.teamId)) {
    return { ok: false, message: 'Pindah tim gagal — tim tidak valid atau sama dengan tim saat ini.' };
  }
  state.pressureAndTargets.pendingOffers = [];
  const newTeam = getPlayerTeam(state);
  addInboxEmail(state, {
    from: 'Board of Directors',
    role: 'Team Ownership',
    subject: `CONTRACT SIGNED · ${newTeam.name}`,
    body: `Kontrak ${offer.contractYears} musim ditandatangani bersama ${newTeam.name}. ${
      offer.kind === 'DISMISSAL_RESCUE'
        ? `Kamu mengambil alih kursi Team Principal setelah pemecatan dari ${oldTeam.name}.`
        : `Promosi dari ${oldTeam.name} setelah musim overachieve.`
    } Target Board baru: ${boardObjective(state)}. Target finis pre-race direset untuk pembalap baru; pitGarageOrder, Concorde, pinjaman akademi, rekor karier & program grey-area dipertahankan.`,
    tag: 'CONTRACT',
  });
  return { ok: true, message: `KONTRAK BARU · ${newTeam.name} (${newTeam.short}) · target ${newTeam.objectiveText}` };
}

/** Tolak tawaran promosi (tawaran pemulihan pemecatan wajib diterima agar karier berlanjut). */
export function declineBoardOffer(state: CareerStateV2, offerId: string): { ok: boolean; message: string } {
  ensurePressureState(state);
  const offer = state.pressureAndTargets.pendingOffers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, message: 'Tawaran tim tidak ditemukan.' };
  if (offer.kind === 'DISMISSAL_RESCUE') {
    return { ok: false, message: 'Tawaran pemulihan setelah pemecatan tidak bisa ditolak — pilih tim untuk melanjutkan karier.' };
  }
  state.pressureAndTargets.pendingOffers = state.pressureAndTargets.pendingOffers.filter((o) => o.id !== offerId);
  return { ok: true, message: `Tawaran ${offer.headline} ditolak.` };
}
