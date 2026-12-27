/**
 * V4-16 — Headless Evolutionary Trainer & Multi-Season Evaluator for AI Team Principals.
 *
 * Simulates full 5-season careers (2026–2031 · 5 × 24 GP = 120 GP per seed) using the real
 * `careerClock` + `careerState` + `aiTeamPrincipal` + `greyAreaInnovation` pipeline.
 *
 * Usage:
 *   npm run train:principals -- --eval-only          # evaluate TRAINED_AI_PRINCIPAL_POLICY (5 seeds)
 *   npm run train:principals -- --eval-baseline      # evaluate DEFAULT_AI_PRINCIPAL_POLICY (5 seeds)
 *   npm run train:principals -- --write              # run CMA-ES & write best weights to aiPrincipalPolicy.ts
 *   npm run train:principals -- --gens=22 --pop=14 --write
 */

import fs from 'node:fs';
import path from 'node:path';
import { DRIVERS_DATABASE, type DriverDbEntry } from '../src/data/driversDatabase';
import { advanceOneDay } from '../src/sim/careerClock';
import {
  advanceCareerRound,
  castRegulationVote,
  createCareerStateForTeam,
  getDaysUntilRace,
  recordCareerGP,
  type CareerStateV2,
  type RegulationProposal,
} from '../src/sim/careerState';
import { getCircuitTechnicalProfile } from '../src/sim/carDevelopment';
import type { CommercialResult } from '../src/sim/commercialEngine';
import { recordGpToChampionshipBook } from '../src/sim/driverHistory';
import { processGreyAreaRaceEnd, type GreyAreaRaceDriverResult } from '../src/sim/greyAreaInnovation';
import {
  AI_PRINCIPAL_POLICY_BOUNDS,
  AI_PRINCIPAL_POLICY_KEYS,
  DEFAULT_AI_PRINCIPAL_POLICY,
  TRAINED_AI_PRINCIPAL_POLICY,
  setAiPrincipalPolicyOverride,
  type AiPrincipalPolicyGenome,
} from '../src/sim/aiPrincipalPolicy';
import { aiPowerUnit, teamConstructorRank } from '../src/sim/aiTeamPrincipal';
import type { CarPerformanceProfile } from '../src/types';

// ===== Snapshot & restore DRIVERS_DATABASE to keep rollouts 100% deterministic & isolated =====
const DRIVERS_SNAPSHOT: DriverDbEntry[] = structuredClone(DRIVERS_DATABASE);
function resetDriversDb(): void {
  DRIVERS_DATABASE.length = 0;
  for (const entry of DRIVERS_SNAPSHOT) {
    DRIVERS_DATABASE.push(structuredClone(entry));
  }
}

// ===== Deterministic PRNG (Mulberry32) =====
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const PROFILE_KEYS: (keyof CarPerformanceProfile)[] = [
  'lowSpeedCorner',
  'highSpeedDownforce',
  'straightTopSpeed',
  'dirtyAirTolerance',
  'coolingEfficiency',
  'tyrePreservation',
];

function meanProfile(profile: CarPerformanceProfile | undefined): number {
  if (!profile) return 1;
  let sum = 0;
  for (const k of PROFILE_KEYS) sum += profile[k] ?? 1;
  return sum / PROFILE_KEYS.length;
}

function teamProfileForCircuit(profile: CarPerformanceProfile | undefined, round: number): number {
  if (!profile) return 1;
  const demand = getCircuitTechnicalProfile(round).demand;
  let num = 0;
  let den = 0;
  for (const k of PROFILE_KEYS) {
    const w = demand[k] ?? 0.65;
    num += (profile[k] ?? 1) * w;
    den += w;
  }
  return den > 0 ? num / den : 1;
}

function driverOvr(state: CareerStateV2, id: string): number {
  return state.driverProgression?.[id]?.ovr ?? DRIVERS_DATABASE.find((d) => d.id === id)?.ovr ?? 75;
}

function expectedVoteDirection(state: CareerStateV2, proposal: RegulationProposal, teamShort: string): 'YES' | 'NO' | null {
  const entry = state.aiTeamPrincipals?.teams?.[teamShort];
  if (!entry) return null;
  const ratings = state.rivalTeamRatings ?? {};
  const meanOf = (key: keyof CarPerformanceProfile): number => {
    const list = Object.values(ratings)
      .map((p) => p?.[key])
      .filter((n): n is number => typeof n === 'number');
    return list.length > 0 ? list.reduce((s, n) => s + n, 0) / list.length : 1;
  };
  if (proposal.kind === 'AERO_FLOOR_CUT') {
    const diff = meanOf('highSpeedDownforce') - (ratings[teamShort]?.highSpeedDownforce ?? 1);
    if (Math.abs(diff) < 0.012) return null;
    return diff > 0 ? 'YES' : 'NO';
  }
  if (proposal.kind === 'THERMAL_STRESS') {
    const diff = (ratings[teamShort]?.coolingEfficiency ?? 1) - meanOf('coolingEfficiency');
    if (Math.abs(diff) < 0.012) return null;
    return diff > 0 ? 'YES' : 'NO';
  }
  if (proposal.kind === 'COST_CAP_CHANGE') {
    const headroom = entry.costCapLimitM - entry.costCapSpentM;
    if (headroom >= 12 && headroom <= 28) return null;
    if (proposal.value < 0) return headroom > 28 ? 'YES' : 'NO';
    return headroom < 12 ? 'YES' : 'NO';
  }
  // MAJOR_REG_RESET
  const rank = teamConstructorRank(state, teamShort);
  if (rank >= 8) return 'YES';
  if (rank <= 3) return 'NO';
  return null;
}

interface RolloutMetrics {
  seed: number;
  playerTeam: string;
  totalGps: number;
  finalSeason: number;
  avgSpread: number;
  minSeasonSpread: number;
  maxSeasonSpread: number;
  avgGridMean: number;
  ceilingSaturationRate: number;
  floorSaturationRate: number;
  avgAbsRankDelta: number;
  riserBreakthrough: boolean;
  permanentBankruptcies: number;
  minEndSeasonCashM: number;
  lowCashTeamSeasons: number;
  costCapBreachesPerSeason: number;
  normalResearchPtsAvg: number;
  majorResetResearchPtsAvg: number;
  majorResetSeasons: number;
  votingAlignmentRate: number;
  greyAreaStartsPerSeason: number;
  greyAreaTdPerSeason: number;
  greyAreaFinesMPerSeason: number;
  tpChangesPerSeason: number;
  midSeasonSwapsPerSeason: number;
  boardPanicPerSeason: number;
  poachAlertsPerSeason: number;
  facilityUpgradesPerSeason: number;
  designStartsPerSeason: number;
  researchStartsPerSeason: number;
  durationMs: number;
}

function simulateFiveSeasons(policy: AiPrincipalPolicyGenome, seed: number, playerTeam: string): RolloutMetrics {
  const t0 = performance.now();
  resetDriversDb();
  const rng = makeRng(seed * 7919 + playerTeam.charCodeAt(0) * 31);
  // Keep retirements and recruits reproducible without shifting the race RNG stream.
  const regenRandom = makeRng(seed);

  setAiPrincipalPolicyOverride(policy);
  try {
    const state = createCareerStateForTeam(playerTeam, '2026-02-25');
    state.currentRound = 1;
    state.currentDateIso = '2026-02-25';
    state.raceCompletedThisRound = false;

    const aiTeamList = Object.keys(state.aiTeamPrincipals.teams);
    const baselineRatings: Record<string, number> = {};
    const initialRanks: Record<string, number> = {};
    for (const t of aiTeamList) {
      baselineRatings[t] = meanProfile(state.rivalTeamRatings[t]);
    }
    const initOrder = [...aiTeamList].sort((a, b) => baselineRatings[b] - baselineRatings[a]);
    initOrder.forEach((t, i) => {
      initialRanks[t] = i + 1;
    });

    const seasonSpreads: number[] = [];
    const seasonMeans: number[] = [];
    let ceilingSat = 0;
    let floorSat = 0;
    let teamSeasonCount = 0;
    let permanentBankruptcies = 0;
    let minEndSeasonCashM = Number.POSITIVE_INFINITY;
    let lowCashTeamSeasons = 0;
    let costCapBreaches = 0;
    let normalResearchSum = 0;
    let normalResearchN = 0;
    let resetResearchSum = 0;
    let resetResearchN = 0;
    let majorResetSeasons = 0;
    let voteAligned = 0;
    let voteTotal = 0;
    const checkedProposalIds = new Set<string>();
    const prevLowCashTeams = new Set<string>();

    let greyAreaStarts = 0;
    let greyAreaTds = 0;
    let greyAreaFinesM = 0;
    let tpChanges = 0;
    let midSeasonSwaps = 0;
    let boardPanic = 0;
    let poachAlerts = 0;
    let facilityUpgrades = 0;
    let designStarts = 0;
    let researchStarts = 0;
    let totalGps = 0;

    const finalRanks: Record<string, number> = {};
    const bestRanks: Record<string, number> = {};
    for (const t of aiTeamList) bestRanks[t] = 99;

    const parseEvents = (events: string[]): void => {
      for (const e of events) {
        if (e.includes('BOARD PANIC')) boardPanic++;
        else if (e.includes('POACH ALERT')) poachAlerts++;
        else if (e.includes('Fasilitas ') && e.includes('naik ke Lvl')) facilityUpgrades++;
        else if (e.includes('AI TP · ') && e.includes('Design ') && e.includes('dimulai')) designStarts++;
        else if (e.includes('AI TP · ') && e.includes('Riset ') && e.includes('dimulai')) researchStarts++;
        else if (e.includes('AI TP SHAKE-UP')) tpChanges++;
        else if (e.includes('AI MID-SEASON SWAP')) midSeasonSwaps++;
        else if (e.includes('terdesak →')) greyAreaStarts++;
      }
    };

    const TARGET_SEASONS = 5;
    for (let seasonIdx = 0; seasonIdx < TARGET_SEASONS; seasonIdx++) {
      const seasonYear = state.seasonYear;
      let seasonGps = 0;

      while (state.seasonYear === seasonYear && seasonGps < 24) {
        // Advance calendar days to race weekend
        let dayGuard = 0;
        while (getDaysUntilRace(state) > 0 && dayGuard < 50) {
          dayGuard++;
          const res = advanceOneDay(state);
          parseEvents(res.events);
          // Cast realistic deterministic player vote on any OPEN proposal & record AI vote alignment
          for (const p of state.regulationVoting?.proposals ?? []) {
            if (!checkedProposalIds.has(p.id) && p.season === seasonYear) {
              checkedProposalIds.add(p.id);
              for (const t of aiTeamList) {
                const exp = expectedVoteDirection(state, p, t);
                const actual = p.aiVotes[t];
                if (exp && actual) {
                  voteTotal++;
                  if (exp === actual) voteAligned++;
                }
              }
            }
            if (p.status === 'OPEN' && p.playerVote === 'PENDING') {
              const voteChoice = p.kind === 'MAJOR_REG_RESET'
                ? (teamConstructorRank(state, playerTeam) >= 4 || rng() < 0.65 ? 'YES' : 'NO')
                : (rng() < 0.5 ? 'YES' : 'NO');
              castRegulationVote(state, p.id, voteChoice);
            }
          }
        }

        const round = state.currentRound;
        // Simulate GP across all 22 cars
        const allTeams = [playerTeam, ...aiTeamList];
        interface CarSim {
          carId: number;
          driverId: string;
          teamShort: string;
          isPlayer: boolean;
          score: number;
          gridPos: number;
          dnf: boolean;
        }
        const cars: CarSim[] = [];
        let carId = 0;
        for (const teamShort of allTeams) {
          const isPlayer = teamShort === playerTeam;
          const pair: [string, string] = isPlayer
            ? [state.activeSeats.car1DriverId, state.activeSeats.car2DriverId]
            : (state.aiTeamRosters[teamShort] ?? ['', '']);
          const carPerf = isPlayer
            ? 1.02 + Math.min(0.06, Math.max(-0.06, (seasonIdx * 0.008)))
            : teamProfileForCircuit(state.rivalTeamRatings[teamShort], round);
          const puPenalty = isPlayer ? 0 : aiPowerUnit(state, teamShort, round).penalty;
          for (const dId of pair) {
            if (!dId) continue;
            const ovr = driverOvr(state, dId);
            const qualyNoise = randn(rng) * 0.018;
            const raceNoise = randn(rng) * 0.032;
            const dnf = rng() < 0.055;
            const base = carPerf + (ovr - 80) * 0.0022;
            const qualyScore = base + qualyNoise - puPenalty * 0.0012;
            const raceScore = dnf ? -999 : base + raceNoise - puPenalty * 0.0005;
            cars.push({ carId: carId++, driverId: dId, teamShort, isPlayer, score: raceScore, gridPos: qualyScore, dnf });
          }
        }

        const byGrid = [...cars].sort((a, b) => b.gridPos - a.gridPos);
        byGrid.forEach((c, i) => {
          c.gridPos = i + 1;
        });
        const byFinish = [...cars].sort((a, b) => b.score - a.score);

        const bookEntries = byFinish.map((c, idx) => ({
          carId: c.carId,
          driverId: c.driverId,
          teamShort: c.teamShort,
          gridPosition: c.gridPos,
          finishPosition: idx + 1,
          lapsCompleted: c.dnf ? 10 + Math.floor(rng() * 35) : 57,
          dnf: c.dnf,
          dsq: false,
          fastestLap: idx === 0 && !c.dnf,
        }));
        const awarded = recordGpToChampionshipBook(state.championshipBook, round, bookEntries, 57, null);
        for (const [t, pts] of Object.entries(awarded.byTeam)) {
          state.teamPoints[t] = (state.teamPoints[t] ?? 0) + pts;
        }

        const commercialResults: CommercialResult[] = byFinish.map((c, idx) => ({
          id: c.carId,
          dbId: c.driverId,
          isPlayer: c.isPlayer,
          gridPosition: c.gridPos,
          position: idx + 1,
          dnf: c.dnf,
          dsq: false,
          teamShort: c.teamShort,
        }));

        // Track pre-race-end grey area & cash before calling recordCareerGP + processGreyAreaRaceEnd
        const preGreyState = new Map<string, { hadGrey: boolean; cashUsd: number; lastNote: string }>();
        for (const t of aiTeamList) {
          const e = state.aiTeamPrincipals.teams[t];
          preGreyState.set(t, { hadGrey: Boolean(e.greyArea), cashUsd: e.cashUsd, lastNote: e.lastNote });
        }

        recordCareerGP(state, commercialResults);
        // Count AI grey area starts triggered by recordCareerGP -> applyAiTeamPrincipalRaceEnd
        for (const t of aiTeamList) {
          const e = state.aiTeamPrincipals.teams[t];
          const prev = preGreyState.get(t)!;
          if (!prev.hadGrey && e.greyArea) greyAreaStarts++;
          prev.hadGrey = Boolean(e.greyArea);
          prev.cashUsd = e.cashUsd;
          prev.lastNote = e.lastNote;
        }

        // Run V4-14 AI-vs-AI suspicion, protest & FIA Technical Directives
        const greyInputs: GreyAreaRaceDriverResult[] = byFinish.map((c, idx) => ({
          carId: c.carId,
          teamShort: c.teamShort,
          isPlayerTeam: c.isPlayer,
          position: idx + 1,
          gridPosition: c.gridPos,
          dnf: c.dnf,
          dsq: false,
          crashed: c.dnf,
          pointsEarned: awarded.byCarId[c.carId] ?? 0,
        }));
        processGreyAreaRaceEnd(state, {
          seasonYear: state.seasonYear,
          round,
          playerTeamId: playerTeam,
          results: greyInputs,
        });
        for (const t of aiTeamList) {
          const e = state.aiTeamPrincipals.teams[t];
          const prev = preGreyState.get(t)!;
          if (prev.hadGrey && !e.greyArea && e.lastNote.includes('FIA mencabut')) {
            greyAreaTds++;
            greyAreaFinesM += Math.max(0, (prev.cashUsd - e.cashUsd) / 1_000_000);
          }
        }

        totalGps++;
        seasonGps++;

        // Before R24 rollover, capture end-of-season ecosystem snapshot
        if (round >= 24) {
          const hasMajorResetPassed = (state.regulationVoting?.proposals ?? []).some(
            (p) => p.targetSeason === seasonYear + 1 && p.kind === 'MAJOR_REG_RESET' && p.status === 'PASSED',
          );
          if (hasMajorResetPassed) majorResetSeasons++;

          const means: number[] = [];
          const rankedOrder = [...aiTeamList].sort(
            (a, b) => (state.teamPoints[b] ?? 0) - (state.teamPoints[a] ?? 0),
          );
          rankedOrder.forEach((t, i) => {
            const rank = i + 1;
            if (rank < bestRanks[t]) bestRanks[t] = rank;
            finalRanks[t] = rank;
          });

          const curLowCash = new Set<string>();
          for (const t of aiTeamList) {
            const e = state.aiTeamPrincipals.teams[t];
            const profile = state.rivalTeamRatings[t];
            const m = meanProfile(profile);
            means.push(m);
            teamSeasonCount++;
            const pinnedHigh = PROFILE_KEYS.filter((k) => (profile?.[k] ?? 1) >= 1.179).length;
            if (m >= 1.165 || pinnedHigh >= 4) ceilingSat++;
            if (m <= 0.875) floorSat++;

            const cashM = e.cashUsd / 1_000_000;
            if (cashM < minEndSeasonCashM) minEndSeasonCashM = cashM;
            if (cashM < 2) {
              lowCashTeamSeasons++;
              curLowCash.add(t);
              if (prevLowCashTeams.has(t)) permanentBankruptcies++;
            }
            if (e.costCapSpentM > e.costCapLimitM) costCapBreaches++;
            if (hasMajorResetPassed) {
              resetResearchSum += e.researchPts;
              resetResearchN++;
            } else {
              normalResearchSum += e.researchPts;
              normalResearchN++;
            }
          }
          prevLowCashTeams.clear();
          for (const t of curLowCash) prevLowCashTeams.add(t);

          const maxM = Math.max(...means);
          const minM = Math.min(...means);
          const avgM = means.reduce((a, b) => a + b, 0) / means.length;
          seasonSpreads.push(maxM - minM);
          seasonMeans.push(avgM);
        }

        // Snapshot TP names/swaps before advanceCareerRound
        const preTp = new Map<string, string>();
        const preSwap = new Map<string, number>();
        for (const t of aiTeamList) {
          const e = state.aiTeamPrincipals.teams[t];
          preTp.set(t, e.principalName);
          preSwap.set(t, e.midSeasonSwap?.season ?? 0);
        }

        advanceCareerRound(state, { wdc: 'TBD', wcc: playerTeam }, undefined, regenRandom);

        for (const t of aiTeamList) {
          const e = state.aiTeamPrincipals.teams[t];
          if (e && e.principalName !== preTp.get(t)) tpChanges++;
          if (e && (e.midSeasonSwap?.season ?? 0) !== preSwap.get(t)) midSeasonSwaps++;
        }
      }
    }

    const avgSpread = seasonSpreads.reduce((a, b) => a + b, 0) / Math.max(1, seasonSpreads.length);
    const avgGridMean = seasonMeans.reduce((a, b) => a + b, 0) / Math.max(1, seasonMeans.length);
    const rankDeltas = aiTeamList.map((t) => Math.abs((finalRanks[t] ?? initialRanks[t]) - initialRanks[t]));
    const avgAbsRankDelta = rankDeltas.reduce((a, b) => a + b, 0) / Math.max(1, rankDeltas.length);
    const riserBreakthrough = aiTeamList.some(
      (t) => initialRanks[t] >= 6 && bestRanks[t] <= 3,
    );

    const seasons = TARGET_SEASONS;
    return {
      seed,
      playerTeam,
      totalGps,
      finalSeason: state.seasonYear,
      avgSpread,
      minSeasonSpread: Math.min(...seasonSpreads),
      maxSeasonSpread: Math.max(...seasonSpreads),
      avgGridMean,
      ceilingSaturationRate: ceilingSat / Math.max(1, teamSeasonCount),
      floorSaturationRate: floorSat / Math.max(1, teamSeasonCount),
      avgAbsRankDelta,
      riserBreakthrough,
      permanentBankruptcies,
      minEndSeasonCashM: Number.isFinite(minEndSeasonCashM) ? minEndSeasonCashM : 0,
      lowCashTeamSeasons,
      costCapBreachesPerSeason: costCapBreaches / seasons,
      normalResearchPtsAvg: normalResearchN > 0 ? normalResearchSum / normalResearchN : 0,
      majorResetResearchPtsAvg: resetResearchN > 0 ? resetResearchSum / resetResearchN : 0,
      majorResetSeasons,
      votingAlignmentRate: voteTotal > 0 ? voteAligned / voteTotal : 1,
      greyAreaStartsPerSeason: greyAreaStarts / seasons,
      greyAreaTdPerSeason: greyAreaTds / seasons,
      greyAreaFinesMPerSeason: greyAreaFinesM / seasons,
      tpChangesPerSeason: tpChanges / seasons,
      midSeasonSwapsPerSeason: midSeasonSwaps / seasons,
      boardPanicPerSeason: boardPanic / seasons,
      poachAlertsPerSeason: poachAlerts / seasons,
      facilityUpgradesPerSeason: facilityUpgrades / seasons,
      designStartsPerSeason: designStarts / seasons,
      researchStartsPerSeason: researchStarts / seasons,
      durationMs: performance.now() - t0,
    };
  } finally {
    setAiPrincipalPolicyOverride(null);
  }
}

interface AggregateReport {
  avgSpread: number;
  minSeasonSpread: number;
  maxSeasonSpread: number;
  avgGridMean: number;
  ceilingSaturationRate: number;
  floorSaturationRate: number;
  avgAbsRankDelta: number;
  riserBreakthroughRate: number;
  permanentBankruptcies: number;
  minEndSeasonCashM: number;
  costCapBreachesPerSeason: number;
  normalResearchPtsAvg: number;
  majorResetResearchPtsAvg: number;
  totalMajorResetSeasons: number;
  votingAlignmentRate: number;
  greyAreaStartsPerSeason: number;
  greyAreaTdPerSeason: number;
  greyAreaFinesMPerSeason: number;
  tpChangesPerSeason: number;
  midSeasonSwapsPerSeason: number;
  boardPanicPerSeason: number;
  poachAlertsPerSeason: number;
  facilityUpgradesPerSeason: number;
  designStartsPerSeason: number;
  researchStartsPerSeason: number;
  totalGps: number;
  avgDurationMs: number;
  allSeasonsExact: boolean;
  fitness: number;
  gates: Array<{ name: string; pass: boolean; value: string; target: string }>;
  allPass: boolean;
}

function bandPenalty(x: number, lo: number, hi: number, scale = 1): number {
  if (x < lo) return ((lo - x) / Math.max(0.01, hi - lo)) * scale;
  if (x > hi) return ((x - hi) / Math.max(0.01, hi - lo)) * scale;
  return 0;
}

function aggregateAndScore(runs: RolloutMetrics[]): AggregateReport {
  const n = runs.length;
  const mean = (fn: (r: RolloutMetrics) => number) => runs.reduce((s, r) => s + fn(r), 0) / Math.max(1, n);
  const avgSpread = mean((r) => r.avgSpread);
  const minSeasonSpread = Math.min(...runs.map((r) => r.minSeasonSpread));
  const maxSeasonSpread = Math.max(...runs.map((r) => r.maxSeasonSpread));
  const avgGridMean = mean((r) => r.avgGridMean);
  const ceilingSaturationRate = mean((r) => r.ceilingSaturationRate);
  const floorSaturationRate = mean((r) => r.floorSaturationRate);
  const avgAbsRankDelta = mean((r) => r.avgAbsRankDelta);
  const riserBreakthroughRate = runs.filter((r) => r.riserBreakthrough).length / Math.max(1, n);
  const permanentBankruptcies = runs.reduce((s, r) => s + r.permanentBankruptcies, 0);
  const minEndSeasonCashM = Math.min(...runs.map((r) => r.minEndSeasonCashM));
  const costCapBreachesPerSeason = mean((r) => r.costCapBreachesPerSeason);
  const normalResearchPtsAvg = mean((r) => r.normalResearchPtsAvg);
  const resetRuns = runs.filter((r) => r.majorResetSeasons > 0);
  const majorResetResearchPtsAvg = resetRuns.length > 0
    ? resetRuns.reduce((s, r) => s + r.majorResetResearchPtsAvg, 0) / resetRuns.length
    : 0;
  const totalMajorResetSeasons = runs.reduce((s, r) => s + r.majorResetSeasons, 0);
  const votingAlignmentRate = mean((r) => r.votingAlignmentRate);
  const greyAreaStartsPerSeason = mean((r) => r.greyAreaStartsPerSeason);
  const greyAreaTdPerSeason = mean((r) => r.greyAreaTdPerSeason);
  const greyAreaFinesMPerSeason = mean((r) => r.greyAreaFinesMPerSeason);
  const tpChangesPerSeason = mean((r) => r.tpChangesPerSeason);
  const midSeasonSwapsPerSeason = mean((r) => r.midSeasonSwapsPerSeason);
  const boardPanicPerSeason = mean((r) => r.boardPanicPerSeason);
  const poachAlertsPerSeason = mean((r) => r.poachAlertsPerSeason);
  const facilityUpgradesPerSeason = mean((r) => r.facilityUpgradesPerSeason);
  const designStartsPerSeason = mean((r) => r.designStartsPerSeason);
  const researchStartsPerSeason = mean((r) => r.researchStartsPerSeason);
  const totalGps = runs.reduce((s, r) => s + r.totalGps, 0);
  const avgDurationMs = mean((r) => r.durationMs);
  const allSeasonsExact = runs.every((r) => r.totalGps === 120 && r.finalSeason === 2031);

  const gates: Array<{ name: string; pass: boolean; value: string; target: string }> = [
    {
      name: 'Season Integrity (5x24=120 GP -> 2031)',
      pass: allSeasonsExact,
      value: `${totalGps} GP`,
      target: `${n * 120} GP`,
    },
    {
      name: 'Competitive Spread (avg)',
      pass: avgSpread >= 0.085 && avgSpread <= 0.220,
      value: avgSpread.toFixed(3),
      target: '0.085–0.220',
    },
    {
      name: 'Competitive Spread (min/max season)',
      pass: minSeasonSpread >= 0.050 && maxSeasonSpread <= 0.260,
      value: `${minSeasonSpread.toFixed(3)} / ${maxSeasonSpread.toFixed(3)}`,
      target: '>= 0.050 / <= 0.260',
    },
    {
      name: 'Ceiling Saturation (1.18 pinning)',
      pass: ceilingSaturationRate <= 0.10,
      value: `${(ceilingSaturationRate * 100).toFixed(1)}%`,
      target: '<= 10.0%',
    },
    {
      name: 'Floor Saturation (0.85 pinning)',
      pass: floorSaturationRate <= 0.10,
      value: `${(floorSaturationRate * 100).toFixed(1)}%`,
      target: '<= 10.0%',
    },
    {
      name: 'Average Grid Mean Rating',
      pass: avgGridMean >= 0.96 && avgGridMean <= 1.08,
      value: avgGridMean.toFixed(3),
      target: '0.960–1.080',
    },
    {
      name: 'Dynamic Order Shift (|rank delta|)',
      pass: avgAbsRankDelta >= 1.0 && avgAbsRankDelta <= 4.0,
      value: avgAbsRankDelta.toFixed(2),
      target: '1.00–4.00',
    },
    {
      name: 'Riser Breakthrough (P6+ -> Top 3)',
      pass: riserBreakthroughRate >= 0.60,
      value: `${(riserBreakthroughRate * 100).toFixed(0)}%`,
      target: '>= 60%',
    },
    {
      name: 'Permanent Bankruptcies',
      pass: permanentBankruptcies === 0,
      value: `${permanentBankruptcies}`,
      target: '0',
    },
    {
      name: 'Min End-of-Season Cash ($M)',
      pass: minEndSeasonCashM >= 5.0,
      value: `$${minEndSeasonCashM.toFixed(1)}M`,
      target: '>= $5.0M',
    },
    {
      name: 'Cost Cap Breaches / Season',
      pass: costCapBreachesPerSeason <= 1.2,
      value: costCapBreachesPerSeason.toFixed(2),
      target: '<= 1.20',
    },
    {
      name: 'Normal Season Research Pts Avg',
      pass: normalResearchPtsAvg >= 10,
      value: normalResearchPtsAvg.toFixed(1),
      target: '>= 10.0',
    },
    {
      name: 'Major Reset Research Boost (>=1.15x)',
      pass: totalMajorResetSeasons > 0
        ? majorResetResearchPtsAvg >= normalResearchPtsAvg * 1.15
        : true,
      value: totalMajorResetSeasons > 0
        ? `${majorResetResearchPtsAvg.toFixed(1)} vs ${normalResearchPtsAvg.toFixed(1)} (${(majorResetResearchPtsAvg / Math.max(0.1, normalResearchPtsAvg)).toFixed(2)}x)`
        : 'N/A (no reset)',
      target: '>= 1.15x',
    },
    {
      name: 'FIA Voting Alignment Rate',
      pass: votingAlignmentRate >= 0.75,
      value: `${(votingAlignmentRate * 100).toFixed(1)}%`,
      target: '>= 75.0%',
    },
    {
      name: 'Grey Area Starts / Season',
      pass: greyAreaStartsPerSeason >= 0.5 && greyAreaStartsPerSeason <= 6.5,
      value: greyAreaStartsPerSeason.toFixed(2),
      target: '0.50–6.50',
    },
    {
      name: 'TP Changes / Season',
      pass: tpChangesPerSeason >= 0.3 && tpChangesPerSeason <= 3.0,
      value: tpChangesPerSeason.toFixed(2),
      target: '0.30–3.00',
    },
    {
      name: 'Board Panic / Season',
      pass: boardPanicPerSeason >= 0.2 && boardPanicPerSeason <= 3.0,
      value: boardPanicPerSeason.toFixed(2),
      target: '0.20–3.00',
    },
    {
      name: 'Poach Alerts / Season',
      pass: poachAlertsPerSeason <= 5.0,
      value: poachAlertsPerSeason.toFixed(2),
      target: '<= 5.00',
    },
  ];

  // Lower penalty = better, fitness = 100 - weighted penalties + small center-preference bonuses
  let penalty = 0;
  penalty += bandPenalty(avgSpread, 0.10, 0.18, 45);
  penalty += bandPenalty(minSeasonSpread, 0.065, 0.22, 25);
  penalty += bandPenalty(maxSeasonSpread, 0.09, 0.24, 15);
  penalty += bandPenalty(avgGridMean, 0.98, 1.05, 12);
  penalty += Math.max(0, ceilingSaturationRate - 0.04) * 140;
  penalty += Math.max(0, floorSaturationRate - 0.04) * 140;
  penalty += bandPenalty(avgAbsRankDelta, 1.3, 3.2, 12);
  penalty += Math.max(0, 0.75 - riserBreakthroughRate) * 28;
  penalty += permanentBankruptcies * 40;
  penalty += Math.max(0, 12 - minEndSeasonCashM) * 1.4;
  penalty += Math.max(0, costCapBreachesPerSeason - 0.6) * 14;
  penalty += Math.max(0, 14 - normalResearchPtsAvg) * 1.2;
  if (totalMajorResetSeasons > 0) {
    const ratio = majorResetResearchPtsAvg / Math.max(0.1, normalResearchPtsAvg);
    penalty += Math.max(0, 1.28 - ratio) * 28;
  }
  penalty += Math.max(0, 0.88 - votingAlignmentRate) * 55;
  penalty += bandPenalty(greyAreaStartsPerSeason, 1.2, 4.8, 8);
  penalty += bandPenalty(tpChangesPerSeason, 0.8, 2.3, 6);
  penalty += bandPenalty(boardPanicPerSeason, 0.5, 2.2, 6);
  penalty += Math.max(0, poachAlertsPerSeason - 3.5) * 4;
  if (!allSeasonsExact) penalty += 200;

  return {
    avgSpread,
    minSeasonSpread,
    maxSeasonSpread,
    avgGridMean,
    ceilingSaturationRate,
    floorSaturationRate,
    avgAbsRankDelta,
    riserBreakthroughRate,
    permanentBankruptcies,
    minEndSeasonCashM,
    costCapBreachesPerSeason,
    normalResearchPtsAvg,
    majorResetResearchPtsAvg,
    totalMajorResetSeasons,
    votingAlignmentRate,
    greyAreaStartsPerSeason,
    greyAreaTdPerSeason,
    greyAreaFinesMPerSeason,
    tpChangesPerSeason,
    midSeasonSwapsPerSeason,
    boardPanicPerSeason,
    poachAlertsPerSeason,
    facilityUpgradesPerSeason,
    designStartsPerSeason,
    researchStartsPerSeason,
    totalGps,
    avgDurationMs,
    allSeasonsExact,
    fitness: 100 - penalty,
    gates,
    allPass: gates.every((g) => g.pass),
  };
}

function printReport(label: string, report: AggregateReport): void {
  console.log(`\n=== ${label} (fitness ${report.fitness.toFixed(2)} | ${report.totalGps} GP | ${report.avgDurationMs.toFixed(0)} ms/run) ===`);
  for (const g of report.gates) {
    console.log(`  [${g.pass ? 'PASS' : 'FAIL'}] ${g.name.padEnd(40)} ${g.value.padEnd(20)} (target ${g.target})`);
  }
  console.log(
    `  [INFO] Grey Area TDs/season: ${report.greyAreaTdPerSeason.toFixed(2)} · Fines: $${report.greyAreaFinesMPerSeason.toFixed(1)}M/season · Mid-season swaps: ${report.midSeasonSwapsPerSeason.toFixed(2)}/season`,
  );
  console.log(
    `  [INFO] Facilities/season: ${report.facilityUpgradesPerSeason.toFixed(1)} · Design/season: ${report.designStartsPerSeason.toFixed(1)} · Research/season: ${report.researchStartsPerSeason.toFixed(1)}`,
  );
  console.log(`  RESULT: ${report.allPass ? 'ALL GATES PASSED' : 'SOME GATES FAILED'}`);
}

const TRAIN_CASES: Array<{ seed: number; team: string }> = [
  { seed: 101, team: 'MER' },
  { seed: 202, team: 'WIL' },
  { seed: 303, team: 'AUD' },
];

const EVAL_CASES: Array<{ seed: number; team: string }> = [
  { seed: 101, team: 'MER' },
  { seed: 202, team: 'WIL' },
  { seed: 303, team: 'AUD' },
  { seed: 404, team: 'FER' },
  { seed: 505, team: 'HAA' },
];

function evaluatePolicy(policy: AiPrincipalPolicyGenome, cases: Array<{ seed: number; team: string }>): AggregateReport {
  const runs = cases.map((c) => simulateFiveSeasons(policy, c.seed, c.team));
  return aggregateAndScore(runs);
}

function genomeToVec(policy: AiPrincipalPolicyGenome): number[] {
  return AI_PRINCIPAL_POLICY_KEYS.map((key) => {
    const [lo, hi] = AI_PRINCIPAL_POLICY_BOUNDS[key];
    return Math.max(0, Math.min(1, (policy[key] - lo) / (hi - lo)));
  });
}

function vecToGenome(vec: number[]): AiPrincipalPolicyGenome {
  const out = { ...TRAINED_AI_PRINCIPAL_POLICY };
  AI_PRINCIPAL_POLICY_KEYS.forEach((key, i) => {
    const [lo, hi] = AI_PRINCIPAL_POLICY_BOUNDS[key];
    const clamped = Math.max(0, Math.min(1, vec[i]));
    out[key] = Number((lo + clamped * (hi - lo)).toFixed(4));
  });
  return out;
}

function formatTrainedBlock(policy: AiPrincipalPolicyGenome): string {
  const lines = AI_PRINCIPAL_POLICY_KEYS.map((k) => `  ${k}: ${policy[k]},`);
  return `export const TRAINED_AI_PRINCIPAL_POLICY: AiPrincipalPolicyGenome = {\n${lines.join('\n')}\n};`;
}

function writeTrainedPolicy(policy: AiPrincipalPolicyGenome): void {
  const target = path.resolve(process.cwd(), 'src/sim/aiPrincipalPolicy.ts');
  const src = fs.readFileSync(target, 'utf8');
  const re = /export const TRAINED_AI_PRINCIPAL_POLICY: AiPrincipalPolicyGenome = \{[\s\S]*?\};/;
  if (!re.test(src)) {
    throw new Error('Could not find TRAINED_AI_PRINCIPAL_POLICY block in src/sim/aiPrincipalPolicy.ts');
  }
  const updated = src.replace(re, formatTrainedBlock(policy));
  fs.writeFileSync(target, updated, 'utf8');
  console.log(`\nUpdated TRAINED_AI_PRINCIPAL_POLICY in ${target}`);
}

/** Antithetic sep-CMA-ES optimizer in normalized [0, 1]^d space. */
function optimizeSepCmaEs(startPolicy: AiPrincipalPolicyGenome, gens: number, popSize: number): {
  bestPolicy: AiPrincipalPolicyGenome;
  bestReport: AggregateReport;
} {
  const d = AI_PRINCIPAL_POLICY_KEYS.length;
  const lambda = popSize % 2 === 0 ? popSize : popSize + 1;
  const mu = Math.max(2, Math.floor(lambda / 2));
  const weights = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1));
  const wSum = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < mu; i++) weights[i] /= wSum;
  const muEff = 1 / weights.reduce((a, b) => a + b * b, 0);

  let mean = genomeToVec(startPolicy);
  const diag = new Array<number>(d).fill(1);
  let sigma = 0.22;
  const rng = makeRng(20261225);

  const cDiag = 2 / ((d + 1.3) ** 2 + muEff);
  const cSigma = (muEff + 2) / (d + muEff + 5);
  const dSigma = 1 + 2 * Math.max(0, Math.sqrt((muEff - 1) / (d + 1)) - 1) + cSigma;
  const chiN = Math.sqrt(d) * (1 - 1 / (4 * d) + 1 / (21 * d * d));
  const pSigma = new Array<number>(d).fill(0);

  let bestPolicy = { ...startPolicy };
  let bestReport = evaluatePolicy(bestPolicy, TRAIN_CASES);
  console.log(`Gen  0/${gens} | best ${bestReport.fitness.toFixed(2)} | spread ${bestReport.avgSpread.toFixed(3)} | sat ${(bestReport.ceilingSaturationRate * 100).toFixed(1)}% | breach ${bestReport.costCapBreachesPerSeason.toFixed(2)} | pass ${bestReport.allPass}`);

  for (let g = 1; g <= gens; g++) {
    const candidates: Array<{ vec: number[]; z: number[]; fitness: number; report: AggregateReport }> = [];
    const half = lambda / 2;
    for (let k = 0; k < half; k++) {
      const z = Array.from({ length: d }, () => randn(rng));
      for (const sign of [1, -1]) {
        const vec = mean.map((m, i) => Math.max(0, Math.min(1, m + sigma * Math.sqrt(diag[i]) * z[i] * sign)));
        const genome = vecToGenome(vec);
        const report = evaluatePolicy(genome, TRAIN_CASES);
        candidates.push({ vec, z: z.map((zi) => zi * sign), fitness: report.fitness, report });
      }
    }
    candidates.sort((a, b) => b.fitness - a.fitness);

    if (candidates[0].fitness > bestReport.fitness) {
      bestReport = candidates[0].report;
      bestPolicy = vecToGenome(candidates[0].vec);
    }

    const oldMean = mean;
    const newMean = new Array<number>(d).fill(0);
    const zWeighted = new Array<number>(d).fill(0);
    for (let i = 0; i < mu; i++) {
      const w = weights[i];
      for (let j = 0; j < d; j++) {
        newMean[j] += w * candidates[i].vec[j];
        zWeighted[j] += w * candidates[i].z[j];
      }
    }
    mean = newMean;

    let pNormSq = 0;
    for (let j = 0; j < d; j++) {
      pSigma[j] = (1 - cSigma) * pSigma[j] + Math.sqrt(cSigma * (2 - cSigma) * muEff) * zWeighted[j];
      pNormSq += pSigma[j] * pSigma[j];
    }
    sigma = Math.max(0.03, Math.min(0.45, sigma * Math.exp((cSigma / dSigma) * (Math.sqrt(pNormSq) / chiN - 1))));

    for (let j = 0; j < d; j++) {
      let varSum = 0;
      for (let i = 0; i < mu; i++) {
        const diff = (candidates[i].vec[j] - oldMean[j]) / Math.max(1e-6, sigma);
        varSum += weights[i] * diff * diff;
      }
      diag[j] = Math.max(0.04, Math.min(4.0, (1 - cDiag) * diag[j] + cDiag * varSum));
    }

    const top = candidates[0].report;
    console.log(
      `Gen ${String(g).padStart(2)}/${gens} | genTop ${top.fitness.toFixed(2)} | best ${bestReport.fitness.toFixed(2)} | spread ${bestReport.avgSpread.toFixed(3)} | sat ${(bestReport.ceilingSaturationRate * 100).toFixed(1)}% | breach ${bestReport.costCapBreachesPerSeason.toFixed(2)} | pass ${bestReport.allPass}`,
    );
  }
  return { bestPolicy, bestReport };
}

function main(): void {
  const args = process.argv.slice(2);
  const evalOnly = args.includes('--eval-only');
  const evalBaseline = args.includes('--eval-baseline');
  const shouldWrite = args.includes('--write');
  const gensArg = args.find((a) => a.startsWith('--gens='));
  const popArg = args.find((a) => a.startsWith('--pop='));
  const gens = gensArg ? Math.max(1, parseInt(gensArg.split('=')[1], 10) || 22) : 22;
  const pop = popArg ? Math.max(4, parseInt(popArg.split('=')[1], 10) || 14) : 14;

  if (evalBaseline) {
    const base = evaluatePolicy(DEFAULT_AI_PRINCIPAL_POLICY, EVAL_CASES);
    printReport('BASELINE DEFAULT_AI_PRINCIPAL_POLICY (5 seeds × 5 seasons)', base);
    process.exit(0);
  }

  if (evalOnly) {
    const report = evaluatePolicy(TRAINED_AI_PRINCIPAL_POLICY, EVAL_CASES);
    printReport('TRAINED_AI_PRINCIPAL_POLICY (5 seeds × 5 seasons)', report);
    process.exit(report.allPass ? 0 : 1);
  }

  console.log(`Starting V4-16 AI Team Principal sep-CMA-ES (${gens} gens × pop ${pop} × ${TRAIN_CASES.length} train seeds × 5 seasons)...`);
  const baseEval = evaluatePolicy(DEFAULT_AI_PRINCIPAL_POLICY, EVAL_CASES);
  printReport('BEFORE: DEFAULT_AI_PRINCIPAL_POLICY (5 seeds)', baseEval);

  const { bestPolicy } = optimizeSepCmaEs(TRAINED_AI_PRINCIPAL_POLICY, gens, pop);
  const finalEval = evaluatePolicy(bestPolicy, EVAL_CASES);
  printReport('AFTER: OPTIMIZED POLICY (5 seeds × 5 seasons)', finalEval);

  if (shouldWrite) {
    writeTrainedPolicy(bestPolicy);
  } else {
    console.log('\nDry run (pass --write to persist best weights to src/sim/aiPrincipalPolicy.ts).');
  }
  process.exit(finalEval.allPass ? 0 : 1);
}

main();
