import type { DriverDbEntry } from '../data/driversDatabase';
import type { WeekendSessionId } from '../types';
import type { CarRunPhase, DriverSetupState } from './weekend';
import type { CarPhysicsInput, CarPhysicsSnapshot } from './f1Physics';

export const fuelLaps = { LOW: 15, MEDIUM: 30, HEAVY: 55 };
export const programs = ['BALANCED', 'QUALIFYING_TRIM', 'RACE_STINT_TRIM'] as const;
const axes = ['frontWing', 'rearWing', 'antiRoll', 'camber', 'toe'] as const;
const names = ['Sayap depan', 'Sayap belakang', 'Anti-roll', 'Camber', 'Toe'];
export const FEEDBACK_LAPS = [6, 10, 15] as const;
const balance = ['Oversteer', 'Cornering', 'Traction', 'Braking', 'Straight'];
const complaints = [
  ['Mobil melebar saat masuk tikungan', 'Mobil terlalu cepat berputar'], ['Belakang kurang stabil', 'Mobil sulit berbelok'],
  ['Respons kemudi lambat', 'Traksi keluar tikungan lemah'], ['Grip saat mengerem kurang', 'Kurang stabil saat mengerem'],
  ['Mobil terasa mengambang', 'Hambatan di trek lurus terlalu tinggi'],
];
/** What each driving style cares about, added to the first (general) feedback. */
const taste = {
  POINTY_OVERSTEER: 'Saya butuh bagian depan yang tajam.',
  STABLE_UNDERSTEER: 'Saya butuh bagian belakang yang tenang.',
  TRAIL_BRAKER: 'Saya mengerem sampai ke dalam tikungan.',
  NEUTRAL: 'Saya butuh mobil yang seimbang.',
};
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
  private tunedAt = 0;
  /** Axes the player moved by hand. AUTO and Sim leave them alone for the whole weekend. */
  private manual = new Set<string>();
  /** Axes in the order the driver reported them, fixed when the feedback is given. */
  private reported: number[] = [];
  private fresh = false;
  private sessionStart = new Map<string, number>();
  lastChange = '';
  /** 0..18, from the race engineer. Same rule for every car. */
  engineerBoost = 0;

  constructor(readonly state: DriverSetupState, readonly reference: number,
    readonly session: () => WeekendSessionId, readonly phase: () => CarRunPhase,
    readonly rookie: () => boolean) {}

  reset() {
    this.laps = this.familiarity = this.qualiData = this.raceData = 0;
    this.peakSpeed = this.heavyBrake = this.heavyWear = 0;
    this.bestLow = Infinity;
    this.focus = 'BALANCED';
    this.fuel = 'MEDIUM';
    this.tunedAt = 0;
    this.manual.clear();
    this.reported = [];
    this.beginSession();
  }

  beginSession() {
    this.running = this.clean = this.fresh = false;
    this.raceSeconds = 0;
    this.sessionStart.clear();
    this.lastChange = '';
  }

  /** Back in the garage: the next run starts with an out lap and the chosen fuel load. */
  endRun() { this.running = this.clean = false; }
  configure(p: Profile) {
    this.profile = p;
    const mass = (p.weight - 768) / 4;
    const base = [28 + p.aero * .5, 22 + p.aero * .55, 62 - p.aero * .2 - mass,
      40 + p.cooling * .14 + mass, 32 + p.aero * .18];
    axes.forEach((k, i) => this.state.optimal[k] = Math.round(limit(base[i] + offsets[p.style][i])));
    if (this.laps) this.evaluate();
  }

  get feedbackLevel() { return FEEDBACK_LAPS.filter(n => this.laps >= n).length; }
  get nextFeedback() { return FEEDBACK_LAPS.find(n => this.laps < n); }
  get runLaps() { return this.nextFeedback ? this.nextFeedback - this.laps : 4; }
  get progress() {
    return this.nextFeedback ? `${this.laps}/${this.nextFeedback} lap bersih · ${this.laps < 6 ? 'Menunggu masukan' : 'Menuju evaluasi berikutnya'}`
      : `${this.laps} lap bersih · Evaluasi lengkap`;
  }

  /** How exact the driver and the race engineer are together, 0..1. */
  private get precision() { return limit((this.profile.comm * .6 + this.profile.feedback / 250) * 100) / 100; }

  /** The driver names more parts with every threshold; a part once named stays on the list. */
  private report() {
    const talk = this.profile.comm;
    const count = [0, talk < .4 ? 1 : 2, talk < .4 ? 3 : 4, 5][this.feedbackLevel];
    const rest = axes.map((key, i) => ({ i, error: Math.abs(this.state.optimal[key] - this.state.setup[key]) }))
      .filter(x => !this.reported.includes(x.i)).sort((a, b) => b.error - a.error);
    while (this.reported.length < count) this.reported.push(rest.shift()!.i);
    this.fresh = true;
  }

  /** True once after a lap that earned new feedback. */
  takeReport() {
    const was = this.fresh;
    this.fresh = false;
    return was;
  }

  isManual(key: string) { return this.manual.has(key); }

  get windows() {
    const level = this.feedbackLevel;
    const vague = 1 - this.precision;
    const radius = level < 3 ? Math.round(4 + vague * 4) : 1;
    return axes.map((key, i) => {
      const value = this.state.setup[key];
      const rank = this.reported.indexOf(i);
      const known = level > 0 && rank >= 0;
      // A driver who explains poorly misses the number slightly. More laps after 15 remove that error.
      const miss = ((this.state.optimal[key] * 7 + i * 13) % 11 - 5) / 5;
      const blur = level < 3 ? radius * .6 : 3 * Math.max(0, 1 - (this.laps - 15) / 12);
      const target = Math.round(limit(this.state.optimal[key] + miss * vague * blur));
      const low = known && level > 1 ? limit(target - radius) : 0;
      const high = known && level > 1 ? limit(target + radius) : 100;
      const delta = target - value;
      const ok = known && (level === 1 ? Math.abs(delta) <= 4 : value >= low && value <= high);
      const direction = delta > 0 ? 'Naikkan' : 'Turunkan';
      const far = Math.abs(delta) > 11;
      const amount = level === 1 ? far ? ' cukup banyak' : ' sedikit' : level === 2 ? ` ke ${low}–${high}` : ` ${Math.abs(delta)} ke ${target}`;
      const hint = !known ? (level ? 'Perlu data lagi' : 'Menunggu 6 lap') : ok ? 'Sudah pas' : direction + amount;
      const message = !known ? '' : ok ? `${names[i]} sudah pas.` :
        `${complaints[i][delta > 0 ? 0 : 1]}. ${direction} ${names[i].toLowerCase()}${amount}.`;
      const next = level === 1 ? limit(value + Math.sign(delta) * (far ? 12 : 5)) : target;
      return { key, value, low, high, hint, name: names[i], label: balance[i], known, ok, message, rank, next };
    });
  }

  /** Everything still open, most important first. */
  get notes() {
    return this.windows.filter(w => w.known && !w.ok).sort((a, b) => a.rank - b.rank).map(w => w.message);
  }

  get feedback() {
    if (!this.feedbackLevel) return this.progress;
    const first = this.notes[0] ?? 'Mobil sudah seimbang. Pertahankan setup ini.';
    if (this.feedbackLevel > 1) return first;
    return `${this.profile.comm < .4 ? 'Saya belum yakin, tapi rasanya begini. ' : ''}${first} ${taste[this.profile.style]}`;
  }

  setParam(key: typeof axes[number], value: number) {
    this.state.setup[key] = limit(Math.round(value));
    this.manual.add(key);
    this.evaluate();
  }

  private tune(keepManual: boolean) {
    for (const w of this.windows) {
      if (!w.known || w.ok || (keepManual && this.manual.has(w.key))) continue;
      if (!this.sessionStart.has(w.key)) this.sessionStart.set(w.key, w.value);
      this.state.setup[w.key] = Math.round(w.next);
    }
    const changes = axes.map((key, i) => [names[i], this.sessionStart.get(key), this.state.setup[key]] as const)
      .filter(([, from, to]) => from !== undefined && from !== to);
    this.lastChange = changes.map(([name, from, to]) => `${name} ${from}→${to}`).join(' · ');
    this.evaluate();
  }

  /** AUTO and Sim: same feedback the player reads. Never touches a slider the player moved. */
  tuneFromFeedback() {
    if (!this.practice || !this.feedbackLevel || this.laps <= this.tunedAt) return;
    this.tunedAt = this.laps;
    this.tune(true);
  }

  /** The player asked for it, so this also replaces their own values and hands the axes back to AUTO. */
  applyFeedback() {
    if (!this.feedbackLevel) return;
    for (const w of this.windows) if (w.known) this.manual.delete(w.key);
    this.tune(false);
  }
  evaluate() {
    const st = this.state;
    st.acclimatizationPct = Math.round(this.familiarity * 10) / 10;
    if (!this.laps) return;
    const error = axes.reduce((sum, k) => sum + Math.abs(st.setup[k] - st.optimal[k]), 0);
    st.confidencePct = Math.round(Math.max(0, 100 - error * .52 * (1 - this.engineerBoost / 100)));
    this.windows.forEach((w, i) => st.feedback[i] = w.hint);
    st.hasTestedRun = true;
  }

  get practice() { return this.session().startsWith('FP'); }
  get editable() { return this.practice && this.phase() === 'GARAGE'; }
  /** Low-fuel data helps qualifying, heavy-fuel data helps the race. BALANCED collects some of both. */
  get qualiGain() {
    return /^S?Q[123]$/.test(this.session()) ? .28 * Math.min(1, this.qualiData / 10) : 0;
  }
  get saving() { return .12 * Math.min(1, this.raceData / 12); }

  private finishLap(life: number) {
    const level = this.feedbackLevel;
    this.laps++;
    this.familiarity = limit(this.familiarity + (2 + this.profile.adaptability * 2 + this.profile.simulator * .5) * (1 + this.engineerBoost / 100));
    if (this.focus === 'BALANCED') {
      this.qualiData += .4;
      this.raceData += .4;
    }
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
    if (this.feedbackLevel > level) this.report();
    this.evaluate();
  }

  /** The caller times the lap at the painted line. Returns true when the lap counted. */
  crossTimingLine(life: number, valid: boolean) {
    const counts = valid && this.practice && !this.rookie() && (!this.running || this.clean);
    if (counts) this.finishLap(life);
    this.clean = this.running && !this.rookie();
    this.startLife = life;
    this.elapsed = this.maxBrake = this.maxSpeed = 0;
    return counts;
  }

  /** Whole laps without physics (quick weekend simulation), with a setup change after each feedback. */
  creditLaps(count: number, auto: boolean) {
    if (!this.practice || this.rookie()) return;
    for (let i = 0; i < count; i++) {
      this.finishLap(this.startLife);
      if (auto && this.fresh) this.tuneFromFeedback();
    }
    this.fresh = false;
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
    if (!input.sceneTiming && this.lastT > .8 && input.t < .2) {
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

// One live weekend shared by the garage and physics. Every car learns its setup by the same rules.
let active: PracticeCar[] = [];
export function getPracticeCar(i: number): PracticeCar | undefined { return active[i]; }
export function bindPracticeWeekend(states: DriverSetupState[], reference: number,
  session: () => WeekendSessionId, phase: (i: number) => CarRunPhase, rookie: (i: number) => boolean) {
  active = states.map((s, i) => new PracticeCar(s, reference, session, () => phase(i), () => rookie(i)));
  return active;
}
