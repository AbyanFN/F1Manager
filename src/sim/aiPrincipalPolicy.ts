/**
 * V4-16 — Evolutionary Policy Genome for AI Team Principals.
 *
 * Ekstraksi seluruh parameter adaptif keputusan AI Team Principal:
 * 1) Design vs Next-Year Research (ATR, diminishing returns, reset regulasi FIA, gap poin)
 * 2) Cost Cap discipline, Board Panic, cadangan kas & investasi fasilitas
 * 3) Grey Area risk & cadangan kas
 * 4) Silly Season, poaching staf, pergantian TP & mid-season swap
 * 5) Bobot voting regulasi FIA berbasis kekuatan/kelemahan mobil
 *
 * Zero-allocation runtime access via `getActiveAiPrincipalPolicy()`.
 */

export interface AiPrincipalPolicyGenome {
  // 1. Pace, ATR, Diminishing Returns & Design vs Research
  designGainScale: number;
  diminishingCeilingStrength: number;
  atrCatchupSwing: number;
  seasonConceptDecayPct: number;
  researchPacePerPtScale: number;
  researchSwitchRoundBase: number;
  moneyballResearchRound: number;
  majorResetResearchShift: number;
  pointsGapResearchThreshold: number;
  rushGainEfficiency: number;

  // 2. Cost Cap Discipline, Cash Solvency, Board Panic & Facilities
  capBufferNormalM: number;
  capPanicSlackM: number;
  boardPanicMinRound: number;
  facilityInvestProbBuilder: number;
  facilityInvestProbOther: number;
  facilityCashReserveM: number;
  designCashReserveM: number;

  // 3. Grey Area Risk
  greyAreaBaseChance: number;
  greyAreaPanicBonus: number;
  greyAreaMinCashM: number;

  // 4. Silly Season, Poaching, TP Turnover & Mid-Season Swaps
  poachStaffProb: number;
  poachCashReserveM: number;
  sillyStarOvrMin: number;
  principalPoachProb: number;
  principalTargetRankSlack: number;
  midSeasonSwapProb: number;
  midSeasonFlopScale: number;

  // 5. FIA Regulation Voting Weights
  voteAeroStrengthWeight: number;
  voteCoolingStrengthWeight: number;
  voteCapHeadroomWeight: number;
  voteResetRankWeight: number;
  voteNoiseAmp: number;
}

export type AiPrincipalPolicyKey = keyof AiPrincipalPolicyGenome;

export const AI_PRINCIPAL_POLICY_KEYS: readonly AiPrincipalPolicyKey[] = [
  'designGainScale',
  'diminishingCeilingStrength',
  'atrCatchupSwing',
  'seasonConceptDecayPct',
  'researchPacePerPtScale',
  'researchSwitchRoundBase',
  'moneyballResearchRound',
  'majorResetResearchShift',
  'pointsGapResearchThreshold',
  'rushGainEfficiency',
  'capBufferNormalM',
  'capPanicSlackM',
  'boardPanicMinRound',
  'facilityInvestProbBuilder',
  'facilityInvestProbOther',
  'facilityCashReserveM',
  'designCashReserveM',
  'greyAreaBaseChance',
  'greyAreaPanicBonus',
  'greyAreaMinCashM',
  'poachStaffProb',
  'poachCashReserveM',
  'sillyStarOvrMin',
  'principalPoachProb',
  'principalTargetRankSlack',
  'midSeasonSwapProb',
  'midSeasonFlopScale',
  'voteAeroStrengthWeight',
  'voteCoolingStrengthWeight',
  'voteCapHeadroomWeight',
  'voteResetRankWeight',
  'voteNoiseAmp',
] as const;

export const AI_PRINCIPAL_POLICY_BOUNDS: Record<AiPrincipalPolicyKey, readonly [number, number]> = {
  designGainScale: [0.45, 1.15],
  diminishingCeilingStrength: [0.05, 0.90],
  atrCatchupSwing: [0.05, 0.55],
  seasonConceptDecayPct: [1.50, 6.50],
  researchPacePerPtScale: [0.60, 1.50],
  researchSwitchRoundBase: [16, 22],
  moneyballResearchRound: [10, 16],
  majorResetResearchShift: [3, 8],
  pointsGapResearchThreshold: [35, 120],
  rushGainEfficiency: [0.75, 0.96],
  capBufferNormalM: [1.0, 14.0],
  capPanicSlackM: [1.0, 9.0],
  boardPanicMinRound: [3, 6],
  facilityInvestProbBuilder: [0.06, 0.28],
  facilityInvestProbOther: [0.02, 0.14],
  facilityCashReserveM: [18.0, 50.0],
  designCashReserveM: [4.0, 18.0],
  greyAreaBaseChance: [0.02, 0.28],
  greyAreaPanicBonus: [0.02, 0.25],
  greyAreaMinCashM: [8.0, 22.0],
  poachStaffProb: [0.04, 0.22],
  poachCashReserveM: [16.0, 45.0],
  sillyStarOvrMin: [81, 88],
  principalPoachProb: [0.20, 0.70],
  principalTargetRankSlack: [-0.5, 1.5],
  midSeasonSwapProb: [0.15, 0.65],
  midSeasonFlopScale: [0.75, 1.50],
  voteAeroStrengthWeight: [0.35, 1.40],
  voteCoolingStrengthWeight: [0.35, 1.40],
  voteCapHeadroomWeight: [0.35, 1.40],
  voteResetRankWeight: [0.40, 1.50],
  voteNoiseAmp: [0.06, 0.30],
};

/** Baseline pra-training (mendekati konstanta manual sebelumnya). */
export const DEFAULT_AI_PRINCIPAL_POLICY: AiPrincipalPolicyGenome = {
  designGainScale: 0.95,
  diminishingCeilingStrength: 0.25,
  atrCatchupSwing: 0.12,
  seasonConceptDecayPct: 1.50,
  researchPacePerPtScale: 1.00,
  researchSwitchRoundBase: 22,
  moneyballResearchRound: 10,
  majorResetResearchShift: 3.0,
  pointsGapResearchThreshold: 110,
  rushGainEfficiency: 0.85,
  capBufferNormalM: 1.0,
  capPanicSlackM: 8.0,
  boardPanicMinRound: 3,
  facilityInvestProbBuilder: 0.22,
  facilityInvestProbOther: 0.12,
  facilityCashReserveM: 18.0,
  designCashReserveM: 4.0,
  greyAreaBaseChance: 0.28,
  greyAreaPanicBonus: 0.25,
  greyAreaMinCashM: 8.0,
  poachStaffProb: 0.22,
  poachCashReserveM: 16.0,
  sillyStarOvrMin: 83,
  principalPoachProb: 0.60,
  principalTargetRankSlack: 0.0,
  midSeasonSwapProb: 0.50,
  midSeasonFlopScale: 1.00,
  voteAeroStrengthWeight: 0.60,
  voteCoolingStrengthWeight: 0.55,
  voteCapHeadroomWeight: 0.55,
  voteResetRankWeight: 0.70,
  voteNoiseAmp: 0.25,
};

/**
 * Bobot hasil kalibrasi evolusioner (CMA-ES) 5 musim × 24 GP (2026–2031).
 * Nilai awal di-seed mendekati ekuilibrium wajar lalu diperbarui oleh `train:principals -- --write`.
 */
export const TRAINED_AI_PRINCIPAL_POLICY: AiPrincipalPolicyGenome = {
  designGainScale: 1.15,
  diminishingCeilingStrength: 0.8157,
  atrCatchupSwing: 0.096,
  seasonConceptDecayPct: 4.455,
  researchPacePerPtScale: 1.4095,
  researchSwitchRoundBase: 22,
  moneyballResearchRound: 10,
  majorResetResearchShift: 6.5245,
  pointsGapResearchThreshold: 110.074,
  rushGainEfficiency: 0.96,
  capBufferNormalM: 4.6928,
  capPanicSlackM: 1,
  boardPanicMinRound: 5.9318,
  facilityInvestProbBuilder: 0.06,
  facilityInvestProbOther: 0.1157,
  facilityCashReserveM: 33.3535,
  designCashReserveM: 15.6407,
  greyAreaBaseChance: 0.02,
  greyAreaPanicBonus: 0.1725,
  greyAreaMinCashM: 14.7807,
  poachStaffProb: 0.1952,
  poachCashReserveM: 29.0437,
  sillyStarOvrMin: 83.5815,
  principalPoachProb: 0.3191,
  principalTargetRankSlack: 0.9193,
  midSeasonSwapProb: 0.65,
  midSeasonFlopScale: 0.7727,
  voteAeroStrengthWeight: 1.1687,
  voteCoolingStrengthWeight: 1.0063,
  voteCapHeadroomWeight: 1.2186,
  voteResetRankWeight: 0.8924,
  voteNoiseAmp: 0.2213,
};

let policyOverride: AiPrincipalPolicyGenome | null = null;

export function clampAiPrincipalPolicy(raw: Partial<AiPrincipalPolicyGenome>): AiPrincipalPolicyGenome {
  const out = { ...TRAINED_AI_PRINCIPAL_POLICY };
  for (const key of AI_PRINCIPAL_POLICY_KEYS) {
    const [lo, hi] = AI_PRINCIPAL_POLICY_BOUNDS[key];
    const candidate = raw[key];
    const value = typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : out[key];
    out[key] = value < lo ? lo : value > hi ? hi : value;
  }
  return out;
}

export function getActiveAiPrincipalPolicy(): AiPrincipalPolicyGenome {
  return policyOverride ?? TRAINED_AI_PRINCIPAL_POLICY;
}

export function setAiPrincipalPolicyOverride(policy: AiPrincipalPolicyGenome | null): void {
  policyOverride = policy;
}
