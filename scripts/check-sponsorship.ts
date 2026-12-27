/* Phase 3 verification: Sponsorship market, livery config binding, weekend evaluation, PR obligations. */
import type { DriverState } from '../src/types';
import { createDefaultCareerState } from '../src/sim/careerState';
import { advanceOneDay } from '../src/sim/careerClock';
import {
  buildSponsorConfig,
  evaluateWeekendSponsors,
  getAvailableSponsorOffers,
  resolveObligation,
  signSponsorDeal,
  type SponsorQualResult,
  type SponsorRaceResult,
} from '../src/sim/sponsorship';

let failures = 0;
function check(cond: boolean, label: string) {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failures++;
    console.error(`FAIL  ${label}`);
  }
}

// ===== 1. Offers & livery config =====
console.log('\n[1] Sponsor offers & livery config');
const s0 = createDefaultCareerState('2026-04-01');
const titleOffers = getAvailableSponsorOffers(s0, 'TITLE');
check(!titleOffers.some((x) => x.id === 'apex_tech'), 'Active TITLE sponsor (apex_tech) is not offered again');
const sLowRep = createDefaultCareerState('2026-04-01');
sLowRep.teamReputation = 60;
const lowRepTitleOffers = getAvailableSponsorOffers(sLowRep, 'TITLE');
check(!lowRepTitleOffers.some((x) => x.id === 'vantage_fin'), 'vantage_fin (minRep 80, titleBoost-adjusted) hidden at rep 60');
check(
  titleOffers.some((x) => x.id === 'orbit_telecom') && titleOffers.some((x) => x.id === 'kronos_oil'),
  'Eligible TITLE sponsors present (orbit_telecom, kronos_oil)',
);
check(
  titleOffers.every((x) => x.tier === 'TITLE' && s0.teamReputation >= x.minReputation),
  'All offers match tier + minReputation filter',
);
const cfg0 = buildSponsorConfig(s0);
check(
  cfg0.sidepodText === 'APEX' && cfg0.rearWingText === 'ORBIT' && cfg0.noseText === 'PRECISION' && cfg0.textColor === '#f8fafc',
  `Default buildSponsorConfig mapping (${cfg0.sidepodText}/${cfg0.rearWingText}/${cfg0.noseText})`,
);
const sNo = createDefaultCareerState('2026-04-01');
sNo.activeSponsors = [];
const cfgNo = buildSponsorConfig(sNo);
check(
  cfgNo.sidepodText === 'APEX' && cfgNo.rearWingText === 'ORBIT' && cfgNo.noseText === 'PRECISION',
  'Fallback decals when no active sponsors',
);

// ===== 2. signSponsorDeal =====
console.log('\n[2] signSponsorDeal — upfront, slot replace, obligation, inbox');
const s2 = createDefaultCareerState('2026-04-01');
s2.currentRound = 4;
const bal0 = s2.balanceUsd;
const nonCap0 = s2.nonCapSpentM;
const cap0 = s2.costCapSpentM;
const mails0 = s2.inbox.length;
const signP = signSponsorDeal(s2, 'pulsepay');
check(signP.ok, `signSponsorDeal pulsepay ok (${signP.message})`);
check(s2.balanceUsd === bal0 + 6_000_000, 'Upfront $6M added to balanceUsd');
check(
  s2.nonCapSpentM === nonCap0 && s2.costCapSpentM === cap0,
  'Upfront is non-Cap income (ledgers untouched)',
);
check(
  s2.activeSponsors.some(
    (a) =>
      a.tier === 'PRINCIPAL' &&
      a.sponsorId === 'pulsepay' &&
      a.trustPct === 60 &&
      a.weekendsEvaluated === 0 &&
      a.streakPoints === 0 &&
      a.signedIso === '2026-04-01',
  ),
  'Active sponsor state pushed with trust 60 / 0 evaluated / 0 streak',
);
check(signP.config.rearWingText === 'PULSEPAY' && signP.config.sidepodText === 'APEX', 'Returned config maps PRINCIPAL → rearWingText');
check(s2.inbox.length === mails0 + 1 && s2.inbox[0].tag === 'SPONSOR', 'Inbox SPONSOR email received');
const obP = s2.pendingObligations.find((o) => o.sponsorId === 'pulsepay' && o.raceRound === 4);
check(
  !!obP &&
    obP.resolved === 'PENDING' &&
    obP.title === 'PulsePay Digital Fan Zone' &&
    obP.payUsd === 300_000 &&
    obP.dueIso >= s2.currentDateIso,
  `PR obligation scheduled for R4 (due ${obP?.dueIso})`,
);

const signN = signSponsorDeal(s2, 'nordvolta');
check(signN.ok && signN.config.sidepodText === 'NORDVOLT', 'Replacing TITLE slot → NORDVOLT decal');
check(s2.activeSponsors.filter((a) => a.tier === 'TITLE').length === 1, 'Only one active sponsor per tier slot');
check(!s2.activeSponsors.some((a) => a.sponsorId === 'apex_tech'), 'Previous TITLE sponsor (apex_tech) replaced');

// Next-round obligation when the current round is already completed
s2.currentRound = 4;
s2.raceCompletedThisRound = true;
const signQ = signSponsorDeal(s2, 'quantumflow');
check(signQ.ok && signQ.config.noseText === 'QFLOW', 'TECHNICAL slot maps to noseText QFLOW');
const obQ = s2.pendingObligations.find((o) => o.sponsorId === 'quantumflow' && o.raceRound === 5);
check(!!obQ, 'Obligation targets next round when raceCompletedThisRound=true');
const obCountBefore = s2.pendingObligations.length;
signSponsorDeal(s2, 'quantumflow');
check(s2.pendingObligations.length === obCountBefore, 'No duplicate obligation for same sponsor+round');

// Rejection by reputation
const sLow = createDefaultCareerState('2026-04-01');
sLow.teamReputation = 20;
const balLow = sLow.balanceUsd;
const rejLow = signSponsorDeal(sLow, 'vantage_fin');
check(!rejLow.ok && sLow.balanceUsd === balLow, 'signSponsorDeal rejects low reputation without paying');
const rejUnknown = signSponsorDeal(sLow, 'does_not_exist');
check(!rejUnknown.ok && typeof rejUnknown.config.sidepodText === 'string', 'Unknown sponsor id rejected safely');

// ===== 3. evaluateWeekendSponsors =====
console.log('\n[3] evaluateWeekendSponsors — targets, trust, reputation, streak');
const s3 = createDefaultCareerState('2026-04-01');
s3.activeSponsors = [
  { tier: 'TITLE', sponsorId: 'apex_tech', signedIso: '2026-01-10', trustPct: 78, weekendsEvaluated: 0, streakPoints: 0 },
  { tier: 'PRINCIPAL', sponsorId: 'pulsepay', signedIso: '2026-01-10', trustPct: 60, weekendsEvaluated: 0, streakPoints: 0 },
  { tier: 'TECHNICAL', sponsorId: 'quantumflow', signedIso: '2026-01-10', trustPct: 60, weekendsEvaluated: 0, streakPoints: 0 },
  { tier: 'ASSOCIATE', sponsorId: 'terrafarm', signedIso: '2026-01-10', trustPct: 60, weekendsEvaluated: 0, streakPoints: 0 },
];
const qMet: SponsorQualResult[] = [
  { carId: 0, code: 'VER', position: 2 },
  { carId: 1, code: 'NOR', position: 9 },
];
const raceMet: SponsorRaceResult[] = [
  { carId: 0, code: 'VER', position: 1, dnf: false },
  { carId: 1, code: 'NOR', position: 8, dnf: false },
];
const bal3 = s3.balanceUsd;
const rep3 = s3.teamReputation;
const mails3 = s3.inbox.length;
const ev1 = evaluateWeekendSponsors(s3, qMet, raceMet, s3.playerTeamId);
check(ev1.metCount === 3 && ev1.missedCount === 1, `Weekend 1: 3 MET / 1 MISS (got ${ev1.metCount}/${ev1.missedCount})`);
check(ev1.netUsd === 6_660_000, `Weekend 1 netUsd = $6.66M (got ${ev1.netUsd})`);
check(s3.balanceUsd === bal3 + 6_660_000, 'Balance delta matches netUsd (+per-race, +bonus, -penalty)');
check(s3.teamReputation === rep3 + 2, 'Reputation delta = +1 per met, -1 per miss (+2)');
check(s3.inbox.length === mails3 + 1 && s3.inbox[0].tag === 'SPONSOR', 'Single SPONSOR summary email sent');
check(s3.inbox[0].subject.includes('Weekend Sponsor Report'), 'Summary email subject mentions Weekend Sponsor Report');
const e1Apex = ev1.entries.find((e) => e.sponsorId === 'apex_tech');
const e1Pulse = ev1.entries.find((e) => e.sponsorId === 'pulsepay');
const e1Quantum = ev1.entries.find((e) => e.sponsorId === 'quantumflow');
const e1Terra = ev1.entries.find((e) => e.sponsorId === 'terrafarm');
check(e1Apex?.met === true && e1Apex.trustBefore === 78 && e1Apex.trustAfter === 83, 'apex_tech TOP_3 met → trust +5 (78→83)');
check(e1Pulse?.met === true && e1Pulse.bonusUsd === 1_200_000, 'pulsepay POINTS_BOTH met → bonus $1.2M');
check(e1Quantum?.met === true && e1Quantum.trustAfter === 65, 'quantumflow Q3_BOTH met → trust 60→65');
check(e1Terra?.met === false && e1Terra.trustAfter === 52 && e1Terra.streakPoints === 1, 'terrafarm STREAK miss (streak 1) → trust -8 (60→52)');
check(
  s3.activeSponsors.every((a) => a.weekendsEvaluated === 1),
  'weekendsEvaluated incremented for every active sponsor',
);

// Streak: 3 consecutive double-points finishes unlock STREAK_POINTS bonus
const ev2 = evaluateWeekendSponsors(s3, qMet, raceMet, s3.playerTeamId);
const e2Terra = ev2.entries.find((e) => e.sponsorId === 'terrafarm');
check(e2Terra?.met === false && e2Terra.streakPoints === 2, 'Weekend 2: streak 1→2, not yet rewarded');
const ev3 = evaluateWeekendSponsors(s3, qMet, raceMet, s3.playerTeamId);
const e3Terra = ev3.entries.find((e) => e.sponsorId === 'terrafarm');
check(e3Terra?.met === true && e3Terra.streakPoints === 3 && e3Terra.bonusUsd === 300_000, 'Weekend 3: streak 3 → STREAK_POINTS bonus $300k');

// Miss weekend: everything misses, streak resets
const qMiss: SponsorQualResult[] = [
  { carId: 0, code: 'VER', position: 12 },
  { carId: 1, code: 'NOR', position: 5 },
];
const raceMiss: SponsorRaceResult[] = [
  { carId: 0, code: 'VER', position: 12, dnf: false },
  { carId: 1, code: 'NOR', position: 15, dnf: true },
];
const balM = s3.balanceUsd;
const repM = s3.teamReputation;
const evM = evaluateWeekendSponsors(s3, qMiss, raceMiss, 'FER');
check(evM.metCount === 0 && evM.missedCount === 4, 'Miss weekend: 0 MET / 4 MISS');
check(evM.netUsd === 860_000, `Miss weekend netUsd = $0.86M (got ${evM.netUsd})`);
check(s3.balanceUsd === balM + 860_000, 'Miss weekend balance: +per-race −missPenalty');
check(s3.teamReputation === repM - 4, 'Miss weekend reputation −1 per sponsor (−4)');
const eMTerra = evM.entries.find((e) => e.sponsorId === 'terrafarm');
const eMApex = evM.entries.find((e) => e.sponsorId === 'apex_tech');
check(eMTerra?.streakPoints === 0, 'Miss weekend resets streak to 0');
check(eMApex?.trustBefore === 93 && eMApex.trustAfter === 85, 'Trust drops 8 on miss (93→85)');

// FASTEST_PIT target
const sFp = createDefaultCareerState('2026-04-01');
sFp.activeSponsors = [
  { tier: 'TECHNICAL', sponsorId: 'precision_tools', signedIso: '2026-01-01', trustPct: 60, weekendsEvaluated: 0, streakPoints: 0 },
];
const evFpYes = evaluateWeekendSponsors(sFp, qMiss, raceMiss, sFp.playerTeamId);
check(evFpYes.entries[0]?.met === true, 'FASTEST_PIT met for player team');
const evFpNo = evaluateWeekendSponsors(sFp, qMiss, raceMiss, 'FER');
check(evFpNo.entries[0]?.met === false, 'FASTEST_PIT miss for rival team');

// Q3_BOTH fallback to gridPosition when qualifying data is empty
const sQ3 = createDefaultCareerState('2026-04-01');
sQ3.activeSponsors = [
  { tier: 'TECHNICAL', sponsorId: 'quantumflow', signedIso: '2026-01-01', trustPct: 60, weekendsEvaluated: 0, streakPoints: 0 },
];
const evQ3 = evaluateWeekendSponsors(
  sQ3,
  [],
  [
    { carId: 0, code: 'VER', position: 11, dnf: false, gridPosition: 4 },
    { carId: 1, code: 'NOR', position: 12, dnf: false, gridPosition: 8 },
  ],
  'FER',
);
check(evQ3.entries[0]?.met === true, 'Q3_BOTH falls back to gridPosition when qualResults empty');

// ===== 4. resolveObligation =====
console.log('\n[4] resolveObligation — Attend / Skip');
const s4 = createDefaultCareerState('2026-04-01');
const hospLvl = s4.facilities.hospitality.lvl; // default 2
const bal4 = s4.balanceUsd;
const rep4 = s4.teamReputation;
const mails4 = s4.inbox.length;
const testDrivers = [
  { isPlayer: true, emotion: { stability: 70, mood: 'FOCUSED' } },
  { isPlayer: true, emotion: { stability: 65, mood: 'FOCUSED' } },
  { isPlayer: false, emotion: { stability: 50, mood: 'CALM' } },
] as unknown as DriverState[];
const attendRes = resolveObligation(s4, 'ob_seed_1', true, testDrivers);
const expectedCash = Math.round(450_000 * (1 + hospLvl * 0.05));
check(attendRes.ok && attendRes.cashUsd === expectedCash, `Attend pays $${expectedCash} (Hospitality lvl ${hospLvl} bonus)`);
check(s4.balanceUsd === bal4 + expectedCash, 'Attend cash added to balanceUsd');
check(attendRes.reputationDelta === 2 && s4.teamReputation === rep4 + 2, 'Attend raises reputation +2');
check(s4.pendingObligations.find((o) => o.id === 'ob_seed_1')?.resolved === 'ATTENDED', 'Obligation marked ATTENDED');
check(s4.inbox.length === mails4 + 1 && s4.inbox[0].tag === 'SPONSOR', 'Attend sends SPONSOR inbox email');
check(testDrivers[0].emotion.stability === 67 && testDrivers[0].emotion.mood === 'FOCUSED', 'Player driver stability −3 (70→67)');
check(testDrivers[1].emotion.stability === 62 && testDrivers[1].emotion.mood === 'CALM', 'Player driver stability −3 mood recomputed (65→62 CALM)');
check(testDrivers[2].emotion.stability === 50, 'AI driver emotion untouched');
const attendAgain = resolveObligation(s4, 'ob_seed_1', true, testDrivers);
check(!attendAgain.ok && attendAgain.cashUsd === 0, 'Resolving same obligation twice rejected');

const s4b = createDefaultCareerState('2026-04-01');
s4b.pendingObligations.push({
  id: 'ob_skip_test',
  sponsorId: 'apex_tech',
  title: 'Test Skip Event',
  payUsd: 200_000,
  dueIso: '2026-04-08',
  raceRound: 4,
  resolved: 'PENDING',
});
const bal4b = s4b.balanceUsd;
const rep4b = s4b.teamReputation;
const skipDrivers = [
  { isPlayer: true, emotion: { stability: 99, mood: 'PUMPED' } },
  { isPlayer: true, emotion: { stability: 50, mood: 'CALM' } },
] as unknown as DriverState[];
const skipRes = resolveObligation(s4b, 'ob_skip_test', false, skipDrivers);
check(skipRes.ok && skipRes.cashUsd === 0 && s4b.balanceUsd === bal4b, 'Skip pays no cash and keeps balance');
check(skipRes.reputationDelta === -3 && s4b.teamReputation === rep4b - 3, 'Skip costs reputation −3');
check(s4b.pendingObligations.find((o) => o.id === 'ob_skip_test')?.resolved === 'SKIPPED', 'Obligation marked SKIPPED');
check(skipDrivers[0].emotion.stability === 100, 'Skip stability +2 clamped at 100');
check(skipDrivers[1].emotion.stability === 52 && skipDrivers[1].emotion.mood === 'CALM', 'Skip stability +2 (50→52)');
const missingRes = resolveObligation(s4b, 'ob_nope', true);
check(!missingRes.ok && missingRes.reputationDelta === 0, 'Unknown obligation rejected safely');

// ===== 5. Career clock integration =====
console.log('\n[5] Scheduled PR obligation triggers Smart Stop in careerClock');
const s5 = createDefaultCareerState('2026-04-01');
s5.currentRound = 4;
s5.pendingObligations = [];
s5.activeSponsors = [];
signSponsorDeal(s5, 'pulsepay');
const ob5 = s5.pendingObligations[0];
check(!!ob5 && ob5.sponsorId === 'pulsepay', 'Sign schedules obligation for next race');
let foundDue = false;
for (let i = 0; i < 14 && ob5; i++) {
  if (s5.currentDateIso >= ob5.dueIso) break;
  const adv = advanceOneDay(s5);
  if (adv.stopReasons.includes('obligationDue') && s5.currentDateIso === ob5.dueIso) {
    foundDue = true;
  }
}
check(foundDue, `advanceOneDay stops on obligation due date (${ob5?.dueIso})`);

// ===== Summary =====
console.log('\n===== PHASE 3 SMOKE TEST SUMMARY =====');
console.log(`Failures: ${failures}`);
if (failures > 0) process.exit(1);
console.log('PHASE 3 ALL CHECKS PASSED');
