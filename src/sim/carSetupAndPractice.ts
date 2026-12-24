import type { DriverDbEntry } from '../data/driversDatabase';
import type { WeekendSessionId } from '../types';
import type { CarRunPhase, DriverSetupState } from './weekend';
import type { CarPhysicsInput, CarPhysicsSnapshot } from './f1Physics';

export const fuelLaps = { LOW: 15, MEDIUM: 30, HEAVY: 55 };
export const programs = ['BALANCED', 'QUALIFYING_TRIM', 'RACE_STINT_TRIM'] as const;
const axes = ['frontWing', 'rearWing', 'antiRoll', 'camber', 'toe'] as const;
const names = ['Front Wing', 'Rear Wing', 'Anti-Roll', 'Camber', 'Toe'];
const balance = ['Oversteer', 'Cornering', 'Traction', 'Braking', 'Straight'];
const complaints = [
  ['Entry understeer', 'Entry oversteer'], ['Belakang tidak stabil', 'Sulit rotasi'],
  ['Respons lambat', 'Traksi keluar lemah'], ['Grip pengereman kurang', 'Rem kurang stabil'],
  ['Mobil mengambang', 'Drag terlalu tinggi'],
];
const offsets = {
  POINTY_OVERSTEER: [11, -6, -5, 3, 4],
  STABLE_UNDERSTEER: [-9, 9, 6, -4, -3],
  TRAIL_BRAKER: [5, 4, -8, 9, 6],
  NEUTRAL: [0, 0, 0, 0, 0],
};
const limit = (x: number) => Math.max(0, Math.min(100, x));
interface Profile {
  style: DriverDbEntry['drivingStyle'];
  aero: number;
  cooling: number;
  weight: number;
  comm: number;
  feedback: number;
  adaptability: number;
  simulator: number;
}

class PracticeCar {
  profile: Profile = { style: 'NEUTRAL', aero: 60, cooling: 50, weight: 776,
    comm: .6, feedback: 65, adaptability: .6, simulator: 1 };
  fuel: keyof typeof fuelLaps = 'MEDIUM';
  focus: typeof programs[number] = 'BALANCED';
  laps = 0;
  familiarity = 0;
  qualiData = 0;
  raceData = 0;
  peakSpeed = 0;
  bestLow = Infinity;
  heavyBrake = 0;
  heavyWear = 0;
  private lastT = 0;
  private running = false;
  private clean = false;
  private elapsed = 0;
  private startLife = 0;
  private maxBrake = 0;
  private maxSpeed = 0;
  private raceSeconds = 0;

  constructor(readonly state: DriverSetupState, readonly reference: number,
    readonly session: () => WeekendSessionId, readonly phase: () => CarRunPhase,
    readonly rookie: () => boolean) {}

  reset() {
    this.laps = this.familiarity = this.qualiData = this.raceData = 0;
    this.peakSpeed = this.heavyBrake = this.heavyWear = 0;
    this.bestLow = Infinity;
    this.focus = 'BALANCED';
    this.fuel = 'MEDIUM';
    this.beginSession();
  }

  beginSession() {
    this.running = this.clean = false;
    this.raceSeconds = 0;
  }

  configure(p: Profile) {
    this.profile = p;
    const mass = (p.weight - 768) / 4;
    const base = [28 + p.aero * .5, 22 + p.aero * .55, 62 - p.aero * .2 - mass,
      40 + p.cooling * .14 + mass, 32 + p.aero * .18];
    axes.forEach((k, i) => this.state.optimal[k] = Math.round(limit(base[i] + offsets[p.style][i])));
    if (this.laps) this.evaluate();
  }

  get windows() {
    const p = this.profile;
    const radius = Math.max(2, Math.round(27 / (1 + this.laps * (.05 + p.comm * .13 + p.feedback * .0013))));
    return axes.map((key, i) => {
      const target = this.state.optimal[key];
      const value = this.state.setup[key];
      const centre = Math.round(target / radius) * radius;
      const low = limit(centre - radius), high = limit(centre + radius);
      const delta = Math.round((low + high) / 2 - value);
      const step = Math.abs(delta);
      const hint = !this.laps ? 'Butuh lap FP bersih' : step <= 2 ? 'Balance OK' :
        complaints[i][delta > 0 ? 0 : 1] + ' → ' + names[i] + (delta > 0 ? ' +' : ' −') +
        Math.max(1, step - 2) + '–' + Math.min(step + 2, delta > 0 ? 100 - value : value);
      return { key, value, low, high, hint, name: names[i], label: balance[i] };
    });
  }

  evaluate() {
    const st = this.state;
    st.acclimatizationPct = Math.round(this.familiarity);
    if (!this.laps) return;
    const error = axes.reduce((sum, k) => sum + Math.abs(st.setup[k] - st.optimal[k]), 0);
    st.confidencePct = Math.round(Math.max(0, 100 - error * .52));
    this.windows.forEach((w, i) => st.feedback[i] = w.hint);
    st.hasTestedRun = true;
  }

  get practice() { return this.session().startsWith('FP'); }
  get editable() { return this.practice && this.phase() === 'GARAGE'; }
  get qualiGain() {
    return /^Q[123]$/.test(this.session()) && this.qualiData > 0 ?
      .15 + .13 * Math.min(1, this.qualiData / 10) : 0;
  }
  get saving() { return this.raceData ? .06 + .06 * Math.min(1, this.raceData / 12) : 0; }

  private finishLap(life: number) {
    this.laps++;
    this.familiarity = limit(this.familiarity + 2 + this.profile.adaptability * 2 + this.profile.simulator * .5);
    if (this.focus === 'QUALIFYING_TRIM') this.qualiData += this.fuel === 'LOW' ? 1 : .5;
    if (this.focus === 'RACE_STINT_TRIM') this.raceData += this.fuel === 'HEAVY' ? 1 : .5;
    if (this.fuel === 'LOW') {
      this.peakSpeed = Math.max(this.peakSpeed, this.maxSpeed);
      this.bestLow = Math.min(this.bestLow, this.elapsed);
    }
    if (this.fuel === 'HEAVY') {
      this.heavyBrake = Math.max(this.heavyBrake, this.maxBrake);
      this.heavyWear = Math.max(0, this.startLife - life);
    }
    this.evaluate();
  }

  prepare(input: CarPhysicsInput, s: CarPhysicsSnapshot, dt: number) {
    if (!this.practice) return;
    const phase = this.phase();
    if (phase === 'GARAGE' || input.dnf) {
      this.running = this.clean = false;
      return;
    }
    if (!this.running) {
      this.running = true;
      s.fuelKg = fuelLaps[this.fuel] * 1.82;
      this.lastT = input.t;
    }
    // A lap must start and finish at the line. Never credit a simulated fallback time.
    const green = !input.inPit && input.flag === 'GREEN' && !this.rookie() && s.fuelKg > 0;
    this.clean &&= green;
    this.elapsed += dt;
    this.maxSpeed = Math.max(this.maxSpeed, input.speedKmh);
    this.maxBrake = Math.max(this.maxBrake, s.brakeTemp);
    if (this.lastT > .8 && input.t < .2) {
      if (this.clean && this.elapsed > this.reference * .5) this.finishLap(input.tyreLife);
      this.clean = green && phase !== 'INLAP';
      this.startLife = input.tyreLife;
      this.elapsed = this.maxBrake = this.maxSpeed = 0;
    }
    this.lastT = input.t;
  }

  apply(s: CarPhysicsSnapshot, dt: number) {
    if (this.practice && this.running) {
      const load = Math.min(1, s.fuelKg / 100);
      s.wearMultiplier *= 1 + load * .09;
      s.brakeTemp += dt * load * 2;
      s.speedMultiplier *= 1 + (0.55 - load) * .012;
    }
    const race = this.session() === 'RACE';
    if (race) {
      this.raceSeconds += dt;
      s.wearMultiplier *= 1 - this.saving;
      s.carcassTemp += (90 - s.carcassTemp) * Math.min(1, dt * this.saving * .4);
    }
    const slowStart = race ? Math.max(0, 1 - this.raceSeconds / (3 * this.reference)) *
      (1 - this.familiarity / 100) * .6 : 0;
    s.speedMultiplier *= this.reference / (this.reference + slowStart - this.qualiGain);
  }
}

// One live weekend shared by the garage and physics. AI cars retain their own setup logic.
let active: PracticeCar[] = [];
export function getPracticeCar(i: number): PracticeCar | undefined { return active[i]; }
export function bindPracticeWeekend(states: DriverSetupState[], reference: number,
  session: () => WeekendSessionId, phase: (i: number) => CarRunPhase, rookie: (i: number) => boolean) {
  active = states.slice(0, 2).map((s, i) => new PracticeCar(s, reference, session, () => phase(i), () => rookie(i)));
  return active;
}
