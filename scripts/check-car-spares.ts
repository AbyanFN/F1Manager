/* TASK-07 verification: production capacity, spare stock cap, garage spares vs fitted, spare consumption, fallback + Parc Fermé pit-lane start, Low Spare alerts. */
import { createDefaultCareerState, type CareerStateV2 } from '../src/sim/careerState';
import {
  LOW_SPARE_STOCK_THRESHOLD,
  applyPostRaceCarDamage,
  consumeSparePart,
  getFittedUnits,
  getGarageSpares,
  getLowSpareAlerts,
  getMaxSpareStockPerPart,
  getProductionQueueUsage,
  getProductionSlots,
  getQueuedUnits,
  getSpareStockHeadroom,
  getTotalUnitsOwned,
  orderManufacture,
  resetPendingGridPenalty,
} from '../src/sim/carDevelopment';

let failures = 0;
function check(cond: boolean, label: string) {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failures++;
    console.error(`FAIL  ${label}`);
  }
}

const FW_ID = 'bp_FRONT_WING_2026_v1';
const s0: CareerStateV2 = createDefaultCareerState('2026-04-01');

// ===== 1. Capacity helpers (Design Centre / Factory level) =====
console.log('\n[1] Capacity helpers');
s0.facilities.designCentre.lvl = 1;
check(getMaxSpareStockPerPart(s0) === 4, `spare cap lvl1 = 4 (got ${getMaxSpareStockPerPart(s0)})`);
check(getProductionSlots(s0) === 2, `factory slots lvl1 = 2 (got ${getProductionSlots(s0)})`);
s0.facilities.designCentre.lvl = 3;
check(getMaxSpareStockPerPart(s0) === 5, `spare cap lvl3 = 5 (got ${getMaxSpareStockPerPart(s0)})`);
check(getProductionSlots(s0) === 4, `factory slots lvl3 = 4 (got ${getProductionSlots(s0)})`);
s0.facilities.designCentre.lvl = 5;
check(getMaxSpareStockPerPart(s0) === 6, `spare cap lvl5 = 6 (got ${getMaxSpareStockPerPart(s0)})`);
check(getProductionSlots(s0) === 6, `factory slots lvl5 = 6 (got ${getProductionSlots(s0)})`);
s0.facilities.designCentre.lvl = 3;

// ===== 2. Fitted vs garage spares =====
console.log('\n[2] Fitted vs garage spares');
const initialStock = getGarageSpares(s0, FW_ID);
check(initialStock === 3, `baseline spare garasi FW = 3 (got ${initialStock})`);
check(getFittedUnits(s0, FW_ID) === 2, `baseline fitted FW di Car #1 & #2 = 2 (got ${getFittedUnits(s0, FW_ID)})`);
check(getTotalUnitsOwned(s0, FW_ID) === 5, `total unit dimiliki FW = 5 (got ${getTotalUnitsOwned(s0, FW_ID)})`);

// ===== 3. Batas kapasitas gudang spare per part =====
console.log('\n[3] Spare stock cap');
const cap = getMaxSpareStockPerPart(s0); // 5 (lvl 3)
const available = cap - initialStock;
check(getSpareStockHeadroom(s0, FW_ID) === available, 'headroom awal sesuai stok');
const overOrder = orderManufacture(s0, FW_ID, cap, 'NORMAL');
check(!overOrder.ok && /Gudang penuh/.test(overOrder.message), `order melebihi cap ditolak (${overOrder.message})`);
const fitOrder = orderManufacture(s0, FW_ID, available, 'NORMAL');
check(fitOrder.ok, `order tepat sisa ruang diterima (${fitOrder.message})`);
check(getQueuedUnits(s0, FW_ID) === available, 'jumlah unit dalam antrean sesuai pesanan');
check(getSpareStockHeadroom(s0, FW_ID) === 0, 'headroom = 0 setelah antrean penuh');
const blocked = orderManufacture(s0, FW_ID, 1, 'EMERGENCY');
check(!blocked.ok, `EMERGENCY tetap tunduk pada batas gudang (${blocked.message})`);

// ===== 4. Slot pabrik untuk produksi simultan =====
console.log('\n[4] Factory slots');
const s1 = createDefaultCareerState('2026-04-01');
const slots = getProductionSlots(s1);
check(slots === 6, 'tim bawaan punya 6 slot produksi');
const parts = s1.partBlueprints.map(bp => bp.id);
let started = 0;
for (const id of parts.slice(0, slots)) {
  const r = orderManufacture(s1, id, 1, 'NORMAL');
  if (r.ok) started++;
}
check(started === slots, `semua ${slots} slot pabrik bisa dipakai (started ${started})`);
const usage = getProductionQueueUsage(s1);
check(usage.busy === slots && usage.free === 0, `slot penuh ${usage.busy}/${usage.slots}`);
const slotBlocked = orderManufacture(s1, 'bp_CHASSIS_2026_v1', 1, 'RUSH');
check(!slotBlocked.ok && /Slot pabrik penuh/.test(slotBlocked.message), `order saat slot penuh ditolak (${slotBlocked.message})`);
const emergencyOk = orderManufacture(s1, 'bp_CHASSIS_2026_v1', 1, 'EMERGENCY');
check(emergencyOk.ok, `EMERGENCY melewati antrean/slot (${emergencyOk.message})`);

// ===== 5. Konsumsi spare real-time (front wing repair) =====
console.log('\n[5] Konsumsi spare');
const s2 = createDefaultCareerState('2026-04-01');
s2.warehouseStock[FW_ID] = 2; // One replacement per car before stock runs out.
const c1 = consumeSparePart(s2, 0, 'FRONT_WING', { afterQualifying: true });
check(c1.ok && !c1.fallback && !c1.parcFermeBreach, `konsumsi spare FW Car #1 (${c1.message})`);
check(getGarageSpares(s2, FW_ID) === 1, `sisa spare FW = 1 (got ${getGarageSpares(s2, FW_ID)})`);
const c2 = consumeSparePart(s2, 1, 'FRONT_WING', { afterQualifying: true });
check(c2.ok && getGarageSpares(s2, FW_ID) === 0, `konsumsi spare FW Car #2 -> 0 (${c2.message})`);
check(s2.inbox.some((m) => /LOW SPARE/.test(m.subject)), 'email LOW SPARE terkirim saat spare <= 1');
const c3 = consumeSparePart(s2, 0, 'FRONT_WING', { afterQualifying: true });
check(!c3.ok && c3.consumedBlueprintId === null, `tanpa spare & tanpa fallback -> butuh EMERGENCY (${c3.message})`);
check(s2.inbox.some((m) => /NO SPARE AVAILABLE/.test(m.subject)), 'email NO SPARE AVAILABLE terkirim');

// ===== 6. Fallback Spec lama + Parc Ferme Pit-Lane Start =====
console.log('\n[6] Fallback + Parc Ferme');
const s3 = createDefaultCareerState('2026-04-01');
s3.partBlueprints.push({
  id: 'bp_FRONT_WING_2026_v2',
  partType: 'FRONT_WING',
  specVersion: 2,
  season: 2026,
  perfRating: 60,
  createdAtIso: '2026-03-20',
});
s3.fittedSpecs.car1.FRONT_WING = 'bp_FRONT_WING_2026_v2';
s3.warehouseStock['bp_FRONT_WING_2026_v2'] = 0;
s3.warehouseStock[FW_ID] = 1;
const fb = consumeSparePart(s3, 0, 'FRONT_WING', { afterQualifying: true });
check(fb.ok && fb.fallback && fb.parcFermeBreach, `fallback ke Spec lama + breach Parc Ferme (${fb.message})`);
check(s3.fittedSpecs.car1.FRONT_WING === FW_ID, 'Spec lama otomatis terpasang di Car #1');
check(s3.warehouseStock[FW_ID] === 0, 'stok Spec lama berkurang 1');
check(s3.pendingPitLaneStart.car1 === true && s3.pendingPitLaneStart.car2 === false, 'flag pit-lane start hanya Car #1');
check(s3.inbox.some((m) => /PARC FERM/.test(m.subject)), 'email FIA Parc Ferme breach terkirim');
const fbNoStock = consumeSparePart(s3, 0, 'FRONT_WING', { afterQualifying: false });
check(!fbNoStock.ok, 'tanpa stok tersisa -> butuh emergency');
resetPendingGridPenalty(s3);
check(s3.pendingPitLaneStart.car1 === false, 'resetPendingGridPenalty membersihkan flag pit-lane start');

// ===== 7. Crash / DNF tetap mengonsumsi spare garasi =====
console.log('\n[7] Post-race damage');
const s4 = createDefaultCareerState('2026-04-01');
s4.warehouseStock[FW_ID] = 3;
const dmg = applyPostRaceCarDamage(s4, [
  { frontWing: 20, floor: 100, sidepods: 100, rearWing: 100, suspension: 100, powerUnit: 100, dnf: false },
  { frontWing: 100, floor: 100, sidepods: 100, rearWing: 100, suspension: 100, powerUnit: 100, dnf: true },
]);
check(dmg.destroyed.length > 0, `part rusak/hancur terdeteksi (${dmg.destroyed.length})`);
check(getGarageSpares(s4, FW_ID) === 1, `2 unit spare FW terpakai (Car #1 rusak + Car #2 DNF) -> sisa 1 (got ${getGarageSpares(s4, FW_ID)})`);

// ===== 8. Low Spare Warning =====
console.log('\n[8] Low Spare Warning');
const s5 = createDefaultCareerState('2026-04-01');
check(
  getLowSpareAlerts(s5).length === 0,
  'stok awal tidak memicu Low Spare Warning',
);
s5.warehouseStock[FW_ID] = 0;
const alerts = getLowSpareAlerts(s5).filter((a) => a.partType === 'FRONT_WING');
check(alerts.length === 1 && alerts[0].spares === 0, `Low Spare Warning FW muncul saat spare 0 (got ${alerts.length})`);
const prod = orderManufacture(s5, FW_ID, 2, 'NORMAL');
check(prod.ok, `order 2 unit FW diterima (${prod.message})`);
check(
  getLowSpareAlerts(s5).every((a) => a.partType !== 'FRONT_WING'),
  'alert FW hilang setelah 2 unit masuk antrean produksi',
);
check(LOW_SPARE_STOCK_THRESHOLD === 1, 'ambang Low Spare = 1 unit spare');

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
if (failures > 0) process.exit(1);
