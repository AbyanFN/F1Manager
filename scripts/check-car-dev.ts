/* Phase 2 verification: Car Development, ATR, Warehouse, Damage/Fallback/Emergency, PU Pool, f1Physics parity. */
import {
  PU_COMPONENT_TYPES,
  createDefaultCareerState,
  neutralCarProfile,
} from '../src/sim/careerState';
import { advanceOneDay } from '../src/sim/careerClock';
import {
  applyPostRaceCarDamage,
  applySessionPuWear,
  buyExtraPuComponent,
  computeCarProfile,
  fitPartToCar,
  getCarPuWearPct,
  getMfgDiscountPct,
  getPitCrewBaseSec,
  getRdSpeedBonusPct,
  orderManufacture,
  previewRdProject,
  quoteManufacture,
  resetPendingGridPenalty,
  startRdProject,
  swapPuComponent,
} from '../src/sim/carDevelopment';
import { createF1Physics, type CarPhysicsInput } from '../src/sim/f1Physics';

let failures = 0;
function check(cond: boolean, label: string) {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failures++;
    console.error(`FAIL  ${label}`);
  }
}

const fullDamage = () => ({
  frontWing: 100,
  floor: 100,
  sidepods: 100,
  rearWing: 100,
  suspension: 100,
  powerUnit: 100,
});

// ===== 1. Baseline profile & helpers =====
console.log('\n[1] Baseline profile & helpers');
const s0 = createDefaultCareerState('2026-04-01');
// A neutral car is a controlled fixture. Real teams start with different parts.
for (const bp of s0.partBlueprints) bp.perfRating = 50;
s0.facilities.pitCrew.lvl = 3;
const baseProfile = computeCarProfile(s0, 0);
check(
  (Object.keys(baseProfile) as (keyof typeof baseProfile)[]).every((k) => baseProfile[k] === 1),
  'Baseline computeCarProfile == neutral 1.0 (all 6 attributes)',
);
check(
  JSON.stringify(baseProfile) === JSON.stringify(neutralCarProfile()),
  'Baseline profile equals neutralCarProfile()',
);
check(Math.abs(getPitCrewBaseSec(s0) - 2.2) < 1e-6, `Pit crew base sec lvl3 = 2.20 (got ${getPitCrewBaseSec(s0)})`);
s0.facilities.pitCrew.lvl = 5;
check(Math.abs(getPitCrewBaseSec(s0) - 2.06) < 1e-6, 'Pit crew lvl5 = 2.06s');
s0.facilities.pitCrew.lvl = 3;
s0.facilities.pitCrew.cond = 40;
check(Math.abs(getPitCrewBaseSec(s0) - 2.28) < 1e-6, 'Pit crew low condition adds +0.08s');
s0.facilities.pitCrew.cond = 95;
const disc0 = getMfgDiscountPct(s0);
check(disc0 > 0 && disc0 <= 40, `Mfg discount from engineers (${disc0.toFixed(2)}%)`);
check(getRdSpeedBonusPct(s0) === 0, 'No TECHNICAL sponsor => R&D speed 0%');

// ===== 2. R&D Design -> ATR -> blueprint & Cost Cap =====
console.log('\n[2] R&D Design, ATR deduction, Cost Cap, blueprint completion');
const s1 = createDefaultCareerState('2026-04-01');
const fwRating = s1.partBlueprints.find(b => b.id === s1.fittedSpecs.car1.FRONT_WING)!.perfRating;
const firstBefore = computeCarProfile(s1, 0);
const secondBefore = computeCarProfile(s1, 1);
s1.balanceUsd = 60_000_000;
s1.pendingObligations = [];
s1.activeSponsors = [];
const wtBefore = s1.atrState.remainingWtRuns;
const cfdBefore = s1.atrState.remainingCfdRuns;
const capBefore = s1.costCapSpentM;
const balBefore = s1.balanceUsd;
const rdReq = {
  partType: 'FRONT_WING' as const,
  mode: 'DESIGN' as const,
  wtRuns: 20,
  cfdRuns: 200,
  engineersAllocated: 2,
  intensity: 'NORMAL' as const,
};
const preview = previewRdProject(s1, rdReq);
const rdRes = startRdProject(s1, rdReq);
check(rdRes.ok && !!rdRes.project, `startRdProject ok (${rdRes.message})`);
check(s1.activeRdProjects.length === 1, 'Project pushed to activeRdProjects');
check(s1.atrState.remainingWtRuns === wtBefore - 20, 'ATR WT quota deducted by 20');
check(s1.atrState.remainingCfdRuns === cfdBefore - 200, 'ATR CFD quota deducted by 200');
check(s1.balanceUsd === balBefore - preview.costUsd, 'Balance deducted by project cost');
check(s1.costCapSpentM > capBefore, 'R&D cost counted toward Cost Cap');
check(rdRes.project!.totalDays === preview.totalDays, 'Project totalDays matches preview');
check(
  preview.costUsd === Math.round((1.2 * 1e6 + 20 * 12_000 + 200 * 250) * 1),
  `Cost = base + WT/CFD ($${(preview.costUsd / 1e6).toFixed(2)}M)`,
);

// Validation failures
const s1b = createDefaultCareerState('2026-04-01');
s1b.balanceUsd = 10;
check(
  !startRdProject(s1b, { partType: 'FRONT_WING', mode: 'DESIGN', wtRuns: 5, cfdRuns: 50, engineersAllocated: 1, intensity: 'NORMAL' }).ok,
  'startRdProject rejects insufficient balance',
);
const s1c = createDefaultCareerState('2026-04-01');
check(
  !startRdProject(s1c, { partType: 'FRONT_WING', mode: 'DESIGN', wtRuns: 5, cfdRuns: 50, engineersAllocated: 5, intensity: 'NORMAL' }).ok,
  'startRdProject rejects engineers > 4',
);
check(
  !startRdProject(s1c, { partType: 'FRONT_WING', mode: 'DESIGN', wtRuns: 9999, cfdRuns: 50, engineersAllocated: 1, intensity: 'NORMAL' }).ok,
  'startRdProject rejects WT exceeding ATR quota',
);
s1c.activeRdProjects = Array.from({ length: s1c.facilities.designCentre.lvl }, (_, i) => ({
  ...rdRes.project!,
  id: `fill_${i}`,
}));
check(
  !startRdProject(s1c, { partType: 'REAR_WING', mode: 'DESIGN', wtRuns: 5, cfdRuns: 50, engineersAllocated: 1, intensity: 'NORMAL' }).ok,
  'startRdProject rejects when Design Centre slots are full',
);

const totalDays = rdRes.project!.totalDays;
for (let i = 0; i < totalDays; i++) advanceOneDay(s1);
const newBpId = 'bp_FRONT_WING_2026_v2';
const newBp = s1.partBlueprints.find((b) => b.id === newBpId);
check(!!newBp, `Blueprint ${newBpId} created after ${totalDays} days`);
check(newBp?.perfRating === Number((fwRating + rdRes.project!.perfGain).toFixed(1)), 'Blueprint gain applied to fitted front wing');
check(s1.warehouseStock[newBpId] === 0, 'New blueprint warehouse stock starts at 0');
check(s1.activeRdProjects.length === 0, 'Completed project removed from activeRdProjects');

// ===== 3. Manufacturing (Normal) -> Fit -> Profile change =====
console.log('\n[3] Manufacturing -> Fit -> CarPerformanceProfile');
const quote = quoteManufacture(s1, newBp!, 'NORMAL');
const mfgRes = orderManufacture(s1, newBpId, 1, 'NORMAL');
check(quote.days === 12 && mfgRes.ok && mfgRes.order?.totalDays === quote.days, 'Default team manufacturing bonus and queue duration');
check(s1.manufacturingQueue.length === 1, 'Manufacturing queue has 1 order');
check(s1.manufacturingQueue[0].costUsd > 0, 'Manufacturing cost computed');
for (let i = 1; i < quote.days; i++) advanceOneDay(s1);
check(s1.warehouseStock[newBpId] === 0, 'No early delivery');
advanceOneDay(s1);
check(s1.warehouseStock[newBpId] === 1, 'Manufactured unit arrives in warehouse');
check(s1.manufacturingQueue.length === 0, 'Queue cleared after completion');
const fitRes = fitPartToCar(s1, newBpId, 0);
check(fitRes.ok && s1.fittedSpecs.car1.FRONT_WING === newBpId, `Fit part to Car #1 (${fitRes.message})`);
check(s1.warehouseStock[newBpId] === 0, 'Warehouse stock decremented on fit');
check(!fitPartToCar(s1, newBpId, 0).ok, 'Re-fitting same part to same car rejected');
const upgraded = computeCarProfile(s1, 0);
check(upgraded.lowSpeedCorner > firstBefore.lowSpeedCorner, 'Car #1 improves after fitting front wing');
check(upgraded.coolingEfficiency === firstBefore.coolingEfficiency, 'Cooling unchanged by new front wing');
check(JSON.stringify(computeCarProfile(s1, 1)) === JSON.stringify(secondBefore), 'Car #2 unaffected by Car #1 fit');
check(!fitPartToCar(s1, newBpId, 1).ok, 'Fit rejected when warehouse stock is 0');

// Chassis blend: 100-rated chassis raises all 6 attributes
const sCh = createDefaultCareerState('2026-04-01');
sCh.partBlueprints.push({ id: 'bp_CHASSIS_2026_v2', partType: 'CHASSIS', specVersion: 2, season: 2026, perfRating: 100, createdAtIso: '2026-04-01' });
sCh.fittedSpecs.car1.CHASSIS = 'bp_CHASSIS_2026_v2';
const chProfile = computeCarProfile(sCh, 0);
check(
  (Object.keys(chProfile) as (keyof typeof chProfile)[]).every((k) => chProfile[k] > 1 && chProfile[k] <= 1.18),
  `CHASSIS blend raises all 6 attributes (${chProfile.lowSpeedCorner})`,
);

// ===== 4. Research 2027 =====
console.log('\n[4] Research 2027');
const sR = createDefaultCareerState('2026-04-01');
sR.balanceUsd = 50_000_000;
sR.pendingObligations = [];
sR.activeSponsors = [];
const rRes = startRdProject(sR, { partType: 'REAR_WING', mode: 'RESEARCH', wtRuns: 10, cfdRuns: 100, engineersAllocated: 2, intensity: 'INTENSE' });
check(rRes.ok && rRes.project?.season === 2027, 'RESEARCH project targets season 2027');
for (let i = 0; i < (rRes.project?.totalDays ?? 0); i++) advanceOneDay(sR);
check(sR.nextSeasonResearchPts > 0, `Research completion adds nextSeasonResearchPts (${sR.nextSeasonResearchPts})`);

// ===== 5. Post-race damage, fallback, emergency =====
console.log('\n[5] Post-race damage · stock / fallback / emergency');
const sD = createDefaultCareerState('2026-04-01');
sD.warehouseStock['bp_FRONT_WING_2026_v1'] = 1;
const dmgA = applyPostRaceCarDamage(sD, [{ ...fullDamage(), frontWing: 20, dnf: false }]);
check(dmgA.destroyed.length === 1 && dmgA.destroyed[0].includes('Front Wing'), `Destroyed list contains Front Wing (${dmgA.destroyed[0]})`);
check(sD.warehouseStock['bp_FRONT_WING_2026_v1'] === 0, 'Warehouse stock reduced to 0');
check(dmgA.emergencyNeeded.length === 0, 'Last spare repairs damage without emergency production');
const exhausted = applyPostRaceCarDamage(sD, [{ ...fullDamage(), frontWing: 20, dnf: false }]);
check(exhausted.emergencyNeeded.length === 1, 'No fallback available => emergencyNeeded');
check(
  sD.inbox.some((m) => m.subject.includes('EMERGENCY MANUFACTURE REQUIRED')),
  'Urgent EMERGENCY MANUFACTURE REQUIRED inbox email sent',
);
check(sD.inbox.some((m) => m.subject.includes('Post-Race Damage Report')), 'Damage summary inbox email sent');
check(sD.fittedSpecs.car1.FRONT_WING === 'bp_FRONT_WING_2026_v1', 'Fitted spec unchanged when no fallback');

// Emergency manufacture: instant stock, no queue
const qBefore = sD.manufacturingQueue.length;
const emRes = orderManufacture(sD, 'bp_FRONT_WING_2026_v1', 1, 'EMERGENCY');
check(emRes.ok && emRes.order?.totalDays === 0, `EMERGENCY manufacture returns 0-day order (${emRes.message})`);
check(sD.warehouseStock['bp_FRONT_WING_2026_v1'] === 1, 'EMERGENCY unit added instantly to warehouse');
check(sD.manufacturingQueue.length === qBefore, 'EMERGENCY order does not enter manufacturing queue');

// Fallback to older blueprint when stock exhausted
const sF = createDefaultCareerState('2026-04-01');
sF.partBlueprints.push({ id: 'bp_FRONT_WING_2026_v2', partType: 'FRONT_WING', specVersion: 2, season: 2026, perfRating: 70, createdAtIso: '2026-04-01' });
sF.fittedSpecs.car1.FRONT_WING = 'bp_FRONT_WING_2026_v2';
sF.warehouseStock['bp_FRONT_WING_2026_v2'] = 0;
sF.warehouseStock['bp_FRONT_WING_2026_v1'] = 2;
const dmgF = applyPostRaceCarDamage(sF, [{ ...fullDamage(), frontWing: 0, dnf: false }]);
check(dmgF.fallbacks.length === 1 && dmgF.emergencyNeeded.length === 0, 'Fallback fitted when v1 stock available');
check(sF.fittedSpecs.car1.FRONT_WING === 'bp_FRONT_WING_2026_v1', 'Car #1 fitted spec downgraded to v1 fallback');
check(sF.warehouseStock['bp_FRONT_WING_2026_v1'] === 1, 'Fallback consumed 1 unit from warehouse');

// DNF destroys all 6 fitted parts
const sDnf = createDefaultCareerState('2026-04-01');
const chassisBefore = sDnf.warehouseStock['bp_CHASSIS_2026_v1'];
const dmgDnf = applyPostRaceCarDamage(sDnf, [{ ...fullDamage(), dnf: true }]);
check(dmgDnf.destroyed.length === 6, `DNF destroys all 6 fitted parts (got ${dmgDnf.destroyed.length})`);
check(sDnf.warehouseStock['bp_CHASSIS_2026_v1'] === chassisBefore - 1, 'CHASSIS stock decremented on DNF');

// ===== 6. Power Unit Pool =====
console.log('\n[6] Power Unit Pool wear, swap, buy extra (+10/+5)');
const sP = createDefaultCareerState('2026-04-01');
sP.balanceUsd = 60_000_000;
const puWearRes = applySessionPuWear(sP, 'RACE', 110);
check(puWearRes.lowCondition === false && puWearRes.events.length === 0, 'Fresh PU race wear below warning threshold');
check(getCarPuWearPct(sP, 0) < 100 && getCarPuWearPct(sP, 0) > 80, `Car PU condition after one race (${getCarPuWearPct(sP, 0).toFixed(1)}%)`);
let anyWear = true;
for (const type of PU_COMPONENT_TYPES) {
  const pool = sP.puPool.car1;
  const comp = pool.components.find((c) => c.id === pool.installed[type]);
  if (!comp || comp.wearPct <= 0) anyWear = false;
}
check(anyWear, 'All installed PU components gained wear');

// Low condition triggers PU_FAILURE warning + inbox
const sL = createDefaultCareerState('2026-04-01');
for (const type of PU_COMPONENT_TYPES) {
  const pool = sL.puPool.car1;
  const comp = pool.components.find((c) => c.id === pool.installed[type]);
  if (comp) comp.wearPct = 95;
}
const lowRes = applySessionPuWear(sL, 'RACE', 110);
check(lowRes.lowCondition === true, 'lowCondition true when component condition < 45%');
check(lowRes.events.some((e) => e.includes('PU_FAILURE')), 'PU_FAILURE risk event emitted');
check(sL.inbox.some((m) => m.subject.includes('PU_FAILURE RISK')), 'PU_FAILURE RISK inbox email sent');

// Swap component
const sS = createDefaultCareerState('2026-04-01');
const swapRes = swapPuComponent(sS, 0, 'ICE', 'car1_ICE_2');
check(swapRes.ok && sS.puPool.car1.installed.ICE === 'car1_ICE_2', `Swap PU component ok (${swapRes.message})`);
check(!swapPuComponent(sS, 0, 'ICE', 'car1_TC_1').ok, 'Swap rejects component of wrong type');
check(!swapPuComponent(sS, 0, 'ICE', 'car1_ICE_2').ok, 'Swap rejects already-installed component');

// Buy extra PU component: first +10, then +5, accumulated per car
const sB = createDefaultCareerState('2026-04-01');
sB.balanceUsd = 60_000_000;
const capBeforePu = sB.costCapSpentM;
const buy1 = buyExtraPuComponent(sB, 0, 'ICE');
check(buy1.ok && buy1.gridPenaltyPlaces === 10, `First extra ICE = +10 grid places (${buy1.gridPenaltyPlaces})`);
check(sB.pendingGridPenalty.car1 === 10, 'pendingGridPenalty.car1 = 10');
check(sB.puPool.car1.extraPurchased.ICE === 1, 'extraPurchased.ICE incremented to 1');
check(sB.puPool.car1.components.some((c) => c.id === 'car1_ICE_extra1' && c.isExtra), 'Extra component added to pool');
check(sB.costCapSpentM > capBeforePu, 'PU extra cost counted toward Cost Cap');
const buy2 = buyExtraPuComponent(sB, 0, 'ICE');
check(buy2.ok && buy2.gridPenaltyPlaces === 5, `Second extra ICE = +5 grid places (${buy2.gridPenaltyPlaces})`);
check(sB.pendingGridPenalty.car1 === 15, 'Pending grid penalty accumulated (15)');
const buyCar2 = buyExtraPuComponent(sB, 1, 'ICE');
check(buyCar2.ok && buyCar2.gridPenaltyPlaces === 10 && sB.pendingGridPenalty.car2 === 10, 'Car #2 first extra ICE = +10 (per-car per-type first)');
resetPendingGridPenalty(sB);
check(sB.pendingGridPenalty.car1 === 0 && sB.pendingGridPenalty.car2 === 0, 'resetPendingGridPenalty clears both cars');

// ===== 7. f1Physics parity & CarPerformanceProfile / PU wear effects =====
console.log('\n[7] f1Physics backward parity & perf/PU-wear effects');
const mkInputs = (): CarPhysicsInput[] => {
  const mk = (t: number, lane: number): CarPhysicsInput => ({
    t,
    lane,
    idealLane: 0,
    speedKmh: 220,
    accelMs2: 0,
    cornerW: 0.6,
    tyre: 'SOFT',
    tyreLife: 80,
    paceMode: 'STANDARD',
    fuelMode: 'BALANCED',
    inPit: false,
    flag: 'GREEN',
    waterDepthMm: 0,
    trackTempC: 40,
    wetSpeedMult: 1,
    wetWearMult: 1,
    wetTempBias: 0,
    damage: fullDamage(),
    dnf: false,
  });
  // Car #2 runs 20m AHEAD of Car #1 in the same lane band so Car #1 sits in its dirty air.
  return [mk(0.2, 0), mk(0.2 + 20 / 5412, 0.4)];
};
const runSteps = (mutator?: (inputs: CarPhysicsInput[]) => void) => {
  const phys = createF1Physics(2);
  const inputs = mkInputs();
  if (mutator) mutator(inputs);
  for (let i = 0; i < 300; i++) phys.step(0.1, inputs);
  return phys;
};
const pBaseline = runSteps();
const pNeutral = runSteps((inputs) => {
  for (const inp of inputs) {
    inp.carPerf = neutralCarProfile();
    inp.puWearPct = 100;
  }
});
const b0 = pBaseline.getCar(0);
const n0 = pNeutral.getCar(0);
const closeAll = (a: number, b: number) => Math.abs(a - b) < 1e-9;
check(
  closeAll(b0.speedMultiplier, n0.speedMultiplier) &&
    closeAll(b0.wearMultiplier, n0.wearMultiplier) &&
    closeAll(b0.puTemp, n0.puTemp) &&
    closeAll(b0.carcassTemp, n0.carcassTemp) &&
    closeAll(b0.dirtyAirLossPct, n0.dirtyAirLossPct) &&
    closeAll(b0.cornerTemps[0], n0.cornerTemps[0]) &&
    closeAll(b0.slipstreamKmh, n0.slipstreamKmh),
  'f1Physics outputs identical (omitted vs explicit neutral carPerf/puWearPct)',
);

const pBetter = runSteps((inputs) => {
  for (const inp of inputs) {
    inp.carPerf = {
      lowSpeedCorner: 1.1,
      highSpeedDownforce: 1.1,
      straightTopSpeed: 1.1,
      dirtyAirTolerance: 1.1,
      coolingEfficiency: 1.1,
      tyrePreservation: 1.1,
    };
    inp.puWearPct = 100;
  }
});
const bt0 = pBetter.getCar(0);
check(bt0.speedMultiplier > n0.speedMultiplier, `Better cornerPerf raises speedMultiplier (${n0.speedMultiplier.toFixed(5)} -> ${bt0.speedMultiplier.toFixed(5)})`);
check(bt0.dirtyAirLossPct < n0.dirtyAirLossPct, 'Higher dirtyAirTolerance lowers dirtyAirLossPct');
check(bt0.wearMultiplier < n0.wearMultiplier, 'Higher tyrePreservation lowers wearMultiplier');

const pWorn = runSteps((inputs) => {
  for (const inp of inputs) {
    inp.carPerf = neutralCarProfile();
    inp.puWearPct = 30;
  }
});
const w0 = pWorn.getCar(0);
check(w0.speedMultiplier < n0.speedMultiplier, 'PU condition < 45% derates speedMultiplier');
check(w0.puTemp > n0.puTemp, 'PU condition < 45% raises PU temperature target');

// ===== Summary =====
console.log('\n===== PHASE 2 SMOKE TEST SUMMARY =====');
console.log(`Failures: ${failures}`);
if (failures > 0) process.exit(1);
console.log('PHASE 2 ALL CHECKS PASSED');
