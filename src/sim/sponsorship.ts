import { getRound } from '../config/calendar2026';
import { sponsorTerms, titleBoost } from './commercialEngine';
import {
  SPONSORS_DATABASE,
  getSponsorById,
  type SponsorDbEntry,
  type SponsorTargetKind,
  type SponsorTier,
} from '../data/sponsorsDatabase';
import { computeEmotionMood, type DriverState, type SponsorConfig } from '../types';
import {
  addDaysIso,
  addInboxEmail,
  adjustTeamReputation,
  syncCashflow,
  type CareerStateV2,
  type PendingObligation,
} from './careerState';

/** Qualifying result row fed into weekend sponsor evaluation (position <= 10 = Q3). */
export interface SponsorQualResult {
  carId: number;
  code: string;
  position: number;
  /** Optional fallback used when qualifying rows are unavailable. */
  gridPosition?: number;
}

/** Race result row fed into weekend sponsor evaluation. Player cars are carId 0 | 1. */
export interface SponsorRaceResult {
  carId: number;
  code: string;
  position: number;
  dnf: boolean;
  /** Optional grid slot fallback for Q3_BOTH when qualResults is empty. */
  gridPosition?: number;
}

export interface SignSponsorResult {
  ok: boolean;
  message: string;
  sponsor?: SponsorDbEntry;
  config: SponsorConfig;
}

export interface SponsorEvaluationEntry {
  sponsorId: string;
  tier: SponsorTier;
  targetKind: SponsorTargetKind;
  targetLabel: string;
  met: boolean;
  perRaceUsd: number;
  bonusUsd: number;
  penaltyUsd: number;
  netUsd: number;
  trustBefore: number;
  trustAfter: number;
  streakPoints: number;
}

export interface SponsorWeekendEvaluation {
  metCount: number;
  missedCount: number;
  netUsd: number;
  entries: SponsorEvaluationEntry[];
}

export interface ResolveObligationResult {
  ok: boolean;
  message: string;
  reputationDelta: number;
  cashUsd: number;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getActiveSponsor(state: CareerStateV2, tier: SponsorTier): SponsorDbEntry | undefined {
  const active = state.activeSponsors.find((a) => a.tier === tier);
  return active ? getSponsorById(active.sponsorId) : undefined;
}

/** Lists sponsors of a tier which the team is allowed to sign right now (not already active). */
export function getAvailableSponsorOffers(state: CareerStateV2, tier: SponsorTier): SponsorDbEntry[] {
  const boost = titleBoost(state);
  return SPONSORS_DATABASE.map(s => sponsorTerms(s, boost)).filter(
    (s) =>
      s.tier === tier &&
      state.teamReputation >= s.minReputation &&
      !state.activeSponsors.some((a) => a.tier === tier && a.sponsorId === s.id),
  );
}

/** Builds 3D livery sponsor decal config from active sponsorship slots. */
export function buildSponsorConfig(state: CareerStateV2): SponsorConfig {
  const title = getActiveSponsor(state, 'TITLE');
  const principal = getActiveSponsor(state, 'PRINCIPAL');
  const technical = getActiveSponsor(state, 'TECHNICAL');
  return {
    sidepodText: title?.liveryText ?? 'APEX',
    rearWingText: principal?.liveryText ?? 'ORBIT',
    noseText: technical?.liveryText ?? 'PRECISION',
    textColor: '#f8fafc',
  };
}

/** Signs a sponsor into its tier slot: pays upfront fee (non-Cap income) and schedules the next PR obligation. */
export function sponsorDuration(tier: SponsorTier) {
  return tier === 'TITLE' ? 3 : tier === 'ASSOCIATE' ? 1 : 2;
}

function removeDeal(state: CareerStateV2, id: string) {
  state.activeSponsors = state.activeSponsors.filter(a => a.sponsorId !== id);
  state.pendingObligations = state.pendingObligations.filter(o => o.sponsorId !== id || o.resolved !== 'PENDING');
}

export function expireSponsorDeals(state: CareerStateV2) {
  state.sponsorRenewals = [];
  for (const deal of [...state.activeSponsors]) {
    if ((deal.endSeason ?? state.seasonYear - 1) >= state.seasonYear) continue;
    removeDeal(state, deal.sponsorId);
    const offer = getAvailableSponsorOffers(state, deal.tier).find(s => s.id === deal.sponsorId);
    if (offer) state.sponsorRenewals.push(offer.id);
    addInboxEmail(state, {from:'Commercial', role:'Sponsorship', tag:'SPONSOR',
      subject: `${deal.tier} · ${offer ? 'Renewal' : 'Kontrak berakhir'}`,
      body: offer ? `${offer.name} · $${(offer.upfrontUsd / 1e6).toFixed(2)}M · Finances → Sponsorships` : 'Reputasi belum memenuhi syarat perpanjangan.'});
  }
}

export function signSponsorDeal(state: CareerStateV2, sponsorId: string): SignSponsorResult {
  const base = getSponsorById(sponsorId);
  if (!base) {
    return { ok: false, message: 'Sponsor tidak ditemukan di database.', config: buildSponsorConfig(state) };
  }
  const fameBonusPct = base.tier === 'TITLE' ? titleBoost(state) : 0;
  const sponsor = sponsorTerms(base, fameBonusPct);
  if (state.teamReputation < sponsor.minReputation) {
    return {
      ok: false,
      message: `${sponsor.name} menolak: butuh Reputasi ${sponsor.minReputation} (saat ini ${Math.round(state.teamReputation)}).`,
      config: buildSponsorConfig(state),
    };
  }

  const previous = state.activeSponsors.find((a) => a.tier === sponsor.tier);
  if (previous?.sponsorId === sponsorId) {
    return { ok: false, message: 'Sponsor sudah aktif.', config: buildSponsorConfig(state) };
  }
  const previousSponsor = previous ? getSponsorById(previous.sponsorId) : undefined;

  // Upfront fee is commercial income (non-Cap) — never routed through recordExpenditure.
  state.balanceUsd += sponsor.upfrontUsd;
  if (previous) removeDeal(state, previous.sponsorId);
  state.sponsorRenewals = state.sponsorRenewals.filter(id => getSponsorById(id)?.tier !== sponsor.tier);
  state.activeSponsors.push({
    endSeason: state.seasonYear + sponsorDuration(sponsor.tier) - 1,
    fameBonusPct,
    tier: sponsor.tier,
    sponsorId: sponsor.id,
    signedIso: state.currentDateIso,
    trustPct: 60,
    weekendsEvaluated: 0,
    streakPoints: 0,
  });

  // Schedule the next PR obligation (due 3..7 days before the upcoming race).
  const targetRound = state.raceCompletedThisRound ? Math.min(24, state.currentRound + 1) : state.currentRound;
  try {
    const raceStart = state.seasonYear + getRound(targetRound).startDate.slice(4);
    const offset = 3 + (hashStr(`${sponsor.id}:${targetRound}`) % 5);
    const dueIso = addDaysIso(raceStart, -offset);
    const alreadyScheduled = state.pendingObligations.some(
      (o) => o.sponsorId === sponsor.id && o.raceRound === targetRound,
    );
    if (dueIso >= state.currentDateIso && !alreadyScheduled) {
      const obligation: PendingObligation = {
        id: `ob_${state.nextMailId++}`,
        sponsorId: sponsor.id,
        title: sponsor.obligationTitle,
        payUsd: sponsor.obligationPayUsd,
        dueIso,
        raceRound: targetRound,
        resolved: 'PENDING',
      };
      state.pendingObligations.push(obligation);
    }
  } catch {
    // Invalid round — skip obligation scheduling, deal itself still valid.
  }

  addInboxEmail(state, {
    from: sponsor.name,
    role: 'Sponsorship Desk',
    subject: `Sponsor Deal Signed · ${sponsor.name} (${sponsor.tier})`,
    body: `${sponsor.name} resmi menjadi mitra ${sponsor.tier} tim. Upfront fee $${(sponsor.upfrontUsd / 1_000_000).toFixed(1)}M masuk kas (non-Cap), fee per race $${(sponsor.perRaceUsd / 1000).toFixed(0)}k dengan target "${sponsor.targetLabel}" (bonus $${(sponsor.targetBonusUsd / 1_000_000).toFixed(2)}M / penalti miss $${(sponsor.missPenaltyUsd / 1000).toFixed(0)}k).${
      sponsor.techPerk ? ` Tech perk aktif: ${sponsor.techPerk.label}.` : ''
    }${previousSponsor && previousSponsor.id !== sponsor.id ? ` Slot ${sponsor.tier} sebelumnya (${previousSponsor.name}) digantikan.` : ''}`,
    tag: 'SPONSOR',
  });

  const config = buildSponsorConfig(state);
  return {
    ok: true,
    message: `${sponsor.name} resmi bergabung di slot ${sponsor.tier}! Upfront $${(sponsor.upfrontUsd / 1_000_000).toFixed(1)}M diterima.`,
    sponsor,
    config,
  };
}

function evaluateTarget(
  kind: SponsorTargetKind,
  ctx: {
    hasTop3: boolean;
    hasTop5: boolean;
    pointsBoth: boolean;
    q3Both: boolean;
    fastestPit: boolean;
    streakMet: boolean;
  },
): boolean {
  switch (kind) {
    case 'TOP_3':
    case 'PODIUM':
      return ctx.hasTop3;
    case 'TOP_5':
      return ctx.hasTop5;
    case 'POINTS_BOTH':
      return ctx.pointsBoth;
    case 'Q3_BOTH':
      return ctx.q3Both;
    case 'FASTEST_PIT':
      return ctx.fastestPit;
    case 'STREAK_POINTS':
      return ctx.streakMet;
    default:
      return false;
  }
}

/**
 * Evaluates all active sponsors after the Grand Prix: pays per-race fee, target bonus or miss penalty,
 * updates trust (+5 / -8) and team reputation (+1 / -1), and sends a single summary email.
 */
export function evaluateWeekendSponsors(
  state: CareerStateV2,
  qualResults: SponsorQualResult[],
  raceResults: SponsorRaceResult[],
  fastestPitTeam: string | null,
  greyDsq = false,
): SponsorWeekendEvaluation {
  const playerRace = raceResults.filter((r) => r.carId === 0 || r.carId === 1);
  const finishedPositions = playerRace
    .filter((r) => !r.dnf && Number.isFinite(r.position) && r.position > 0)
    .map((r) => r.position);
  const bestRacePos = finishedPositions.length ? Math.min(...finishedPositions) : Number.POSITIVE_INFINITY;

  const pointsBoth = playerRace.length >= 2 && playerRace.every((r) => !r.dnf && r.position <= 10);
  const hasTop3 = bestRacePos <= 3;
  const hasTop5 = bestRacePos <= 5;

  const qualPosFor = (carId: number): number | null => {
    const q = qualResults.find((r) => r.carId === carId && Number.isFinite(r.position));
    if (q) return q.position;
    const qg = qualResults.find((r) => r.carId === carId && typeof r.gridPosition === 'number');
    if (qg && typeof qg.gridPosition === 'number') return qg.gridPosition;
    const rg = raceResults.find((r) => r.carId === carId && typeof r.gridPosition === 'number');
    if (rg && typeof rg.gridPosition === 'number') return rg.gridPosition;
    return null;
  };
  let q3Both = false;
  if (qualResults.length > 0) {
    const q0 = qualPosFor(0);
    const q1 = qualPosFor(1);
    if (q0 !== null && q1 !== null) q3Both = q0 <= 10 && q1 <= 10;
  } else {
    // Fallback: grid slot when qualifying data is unavailable.
    const g0 = qualPosFor(0);
    const g1 = qualPosFor(1);
    if (g0 !== null && g1 !== null) q3Both = g0 <= 10 && g1 <= 10;
  }
  const fastestPit = fastestPitTeam === state.playerTeamId;

  const entries: SponsorEvaluationEntry[] = [];
  let metCount = 0;
  let missedCount = 0;
  let netUsd = 0;

  const actives = [...state.activeSponsors];
  for (const active of actives) {
    const base = getSponsorById(active.sponsorId);
    if (!base) continue;
    const sponsor = sponsorTerms(base, active.fameBonusPct);

    // Streak only advances on a double-points finish for the weekend.
    const prevStreak = active.streakPoints ?? 0;
    const streakPoints = pointsBoth ? prevStreak + 1 : 0;
    active.streakPoints = streakPoints;

    const met = evaluateTarget(sponsor.targetKind, {
      hasTop3,
      hasTop5,
      pointsBoth,
      q3Both,
      fastestPit,
      streakMet: streakPoints >= 3,
    });

    const trustBefore = active.trustPct ?? 60;
    let trustAfter = trustBefore;
    let bonusUsd = 0;
    let penaltyUsd = 0;
    let entryNet = sponsor.perRaceUsd;

    // Per-race fee is always paid.
    state.balanceUsd += sponsor.perRaceUsd;
    if (met) {
      bonusUsd = sponsor.targetBonusUsd;
      state.balanceUsd += bonusUsd;
      trustAfter = Math.min(100, trustBefore + 5);
      adjustTeamReputation(state, 1);
      metCount++;
    } else {
      penaltyUsd = sponsor.missPenaltyUsd;
      syncCashflow(state);
      state.balanceUsd -= penaltyUsd;
      trustAfter = Math.max(0, trustBefore - 8);
      adjustTeamReputation(state, -1);
      missedCount++;
    }
    entryNet += bonusUsd - penaltyUsd;
    netUsd += entryNet;

    active.trustPct = trustAfter;
    const round = state.seasonYear * 24 + state.currentRound;
    const terminate = greyDsq || (trustAfter <= 15 && active.lowTrustRound === round - 1);
    if (trustAfter <= 15) active.lowTrustRound = round;
    else delete active.lowTrustRound;
    if (terminate) {
      removeDeal(state, active.sponsorId);
      adjustTeamReputation(state, -3);
      addInboxEmail(state, { from: sponsor.name, role: 'Commercial', tag: 'SPONSOR',
        subject: `Kontrak diputus · ${sponsor.name}`,
        body: `${greyDsq ? 'DSQ Grey Area' : 'Trust ≤15% dua GP beruntun'} · Reputasi −3` });
    }
    active.weekendsEvaluated = (active.weekendsEvaluated ?? 0) + 1;

    entries.push({
      sponsorId: sponsor.id,
      tier: sponsor.tier,
      targetKind: sponsor.targetKind,
      targetLabel: sponsor.targetLabel,
      met,
      perRaceUsd: sponsor.perRaceUsd,
      bonusUsd,
      penaltyUsd,
      netUsd: entryNet,
      trustBefore,
      trustAfter,
      streakPoints,
    });
  }

  if (entries.length > 0) {
    const lines = entries.map(
      (e) =>
        `${e.tier} ${getSponsorById(e.sponsorId)?.name ?? e.sponsorId}: ${e.met ? 'MET' : 'MISS'} — ${e.targetLabel} · per-race $${(e.perRaceUsd / 1000).toFixed(0)}k${e.met ? ` + bonus $${(e.bonusUsd / 1_000_000).toFixed(2)}M` : ` - penalti $${(e.penaltyUsd / 1000).toFixed(0)}k`} · Trust ${Math.round(e.trustBefore)}% → ${Math.round(e.trustAfter)}%`,
    );
    addInboxEmail(state, {
      from: 'Commercial Department',
      role: 'Sponsorship Report',
      subject: `Weekend Sponsor Report · ${metCount} MET / ${missedCount} MISS (Net ${netUsd >= 0 ? '+' : '-'}$${(Math.abs(netUsd) / 1_000_000).toFixed(2)}M)`,
      body: lines.join('\n'),
      tag: 'SPONSOR',
    });
  }

  return { metCount, missedCount, netUsd, entries };
}

/**
 * Resolves a pending PR obligation: Attending pays the bonus boosted by Hospitality,
 * raises reputation and tires drivers slightly; Skipping protects drivers but costs reputation.
 */
export function resolveObligation(
  state: CareerStateV2,
  obligationId: string,
  attend: boolean,
  drivers?: DriverState[],
): ResolveObligationResult {
  const ob = state.pendingObligations.find((o) => o.id === obligationId && o.resolved === 'PENDING');
  if (!ob) {
    return { ok: false, message: 'PR obligation tidak ditemukan atau sudah selesai.', reputationDelta: 0, cashUsd: 0 };
  }
  const sponsor = getSponsorById(ob.sponsorId);
  const repBefore = state.teamReputation;
  let cashUsd = 0;

  if (attend) {
    const hospLvl = state.facilities?.hospitality?.lvl ?? 0;
    cashUsd = Math.round(ob.payUsd * (1 + hospLvl * 0.05));
    state.balanceUsd += cashUsd;
    adjustTeamReputation(state, 2);
    if (drivers) {
      for (const d of drivers) {
        if (!d.isPlayer) continue;
        d.emotion.stability = Math.max(0, d.emotion.stability - 3);
        d.emotion.mood = computeEmotionMood(d.emotion.stability);
      }
    }
    ob.resolved = 'ATTENDED';
    addInboxEmail(state, {
      from: sponsor?.name ?? 'Sponsorship Desk',
      role: 'PR Obligation',
      subject: `PR Obligation Attended · ${ob.title}`,
      body: `Tim menghadiri "${ob.title}". Pendapatan PR $${(cashUsd / 1000).toFixed(0)}k masuk kas (non-Cap), Reputasi +2. Pembalap sedikit lelah (-3 stabilitas emosi).`,
      tag: 'SPONSOR',
    });
  } else {
    adjustTeamReputation(state, -3);
    if (drivers) {
      for (const d of drivers) {
        if (!d.isPlayer) continue;
        d.emotion.stability = Math.min(100, d.emotion.stability + 2);
        d.emotion.mood = computeEmotionMood(d.emotion.stability);
      }
    }
    ob.resolved = 'SKIPPED';
    addInboxEmail(state, {
      from: sponsor?.name ?? 'Sponsorship Desk',
      role: 'PR Obligation',
      subject: `PR Obligation Skipped · ${ob.title}`,
      body: `Tim melewati "${ob.title}". Reputasi -3. Pembalap mendapat istirahat ekstra (+2 stabilitas emosi).`,
      tag: 'SPONSOR',
    });
  }

  return {
    ok: true,
    message: attend
      ? `Menghadiri ${ob.title}: +$${(cashUsd / 1000).toFixed(0)}k & Reputasi +2.`
      : `Melewati ${ob.title}: Reputasi -3, pembalap lebih segar.`,
    reputationDelta: Math.round(state.teamReputation - repBefore),
    cashUsd,
  };
}
