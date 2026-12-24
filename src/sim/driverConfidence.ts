const pct = (v: number) => Math.max(0, Math.min(100, v));

export interface ConfidenceInputs {
  familiarity: number;
  setupMatch: number;
  seasonMorale: number;
  incident: boolean;
  correlationIssue: boolean;
  qualifyingPosition: number;
  targetPosition: number;
}

export function preparationConfidence(p: ConfidenceInputs) {
  const result = p.qualifyingPosition > 0 ? p.targetPosition - p.qualifyingPosition : 0;
  const trust = 100 - (p.incident ? 40 : 0) - (p.correlationIssue ? 35 : 0);
  const mental = pct(.6 * pct(p.seasonMorale) + .4 * trust + Math.max(-20, Math.min(20, result * 3)));
  return Math.round(.35 * pct(p.familiarity) + .35 * pct(p.setupMatch) + .30 * mental);
}

export function confidenceEffects(score = 60) {
  const high = score >= 80 ? (pct(score) - 80) / 20 : 0;
  const low = Math.max(0, (40 - pct(score)) / 40);
  return {
    gainSec: score >= 80 ? .20 + .25 * high : -.55 * low,
    attack: score >= 80 ? 1.1 + .2 * high : 1 - .45 * low,
    mistake: score >= 80 ? .8 - .3 * high : 1 + .8 * low,
  };
}

// Concentrate the nominal lap gain on entry. A braking zone carries about 20% of lap time.
export function confidenceSpeed(score: number, lapSec: number, braking: boolean) {
  const gain = confidenceEffects(score).gainSec;
  return 1 / (1 - gain * (braking ? 4 : .25) / Math.max(40, lapSec));
}

const changes = { PASS: 3, PURPLE: 2, UNDERCUT: 5, NEAR_MISS: -4, DIRTY_AIR: -2,
  SLOW_STOP: -5, LOCKUP: -6, WIDE: -3, CONTACT: -9 };
type Event = keyof typeof changes;

interface Runner {
  id: number;
  position: number;
  gapSeconds: number;
  inPit: boolean;
  dnf: boolean;
}

export class LiveConfidence {
  private dirtySeconds = 0;
  private caution = 0;
  private passCooldown = 0;
  private wasInPit = false;
  private battling?: number;
  private rival?: { id: number; lap: number; stopped: boolean };

  constructor(public score: number) {}

  event(kind: Event) {
    if (kind === 'PASS') {
      if (this.caution > 0 || this.passCooldown > 0) return;
      this.passCooldown = 5;
    }
    if (kind === 'NEAR_MISS' && this.caution > 0) return;
    if (kind === 'NEAR_MISS' || kind === 'CONTACT' || kind === 'LOCKUP' || kind === 'WIDE') this.caution = 5;
    this.score = pct(this.score + changes[kind]);
  }

  tick(dt: number, car: Runner, field: Runner[], lap: number, green: boolean, dirtyAirPct: number, offTrack = false) {
    if (dt <= 0 || car.dnf) return;
    this.caution = Math.max(0, this.caution - dt);
    this.passCooldown = Math.max(0, this.passCooldown - dt);
    this.dirtySeconds = green && !car.inPit && dirtyAirPct >= 3 ? this.dirtySeconds + dt : 0;
    if (this.dirtySeconds >= 15) {
      this.event('DIRTY_AIR');
      this.dirtySeconds -= 15;
    }

    // Track a real on-track duel across two consecutive timing samples.
    const ahead = field.find(d => d.position === car.position - 1);
    const previous = this.battling === undefined ? undefined : field[this.battling];
    const clean = green && !car.inPit && !offTrack;
    if (clean && previous && !previous.inPit && !previous.dnf && previous.position > car.position) {
      this.event('PASS');
    }
    this.battling = clean && ahead && !ahead.inPit && !ahead.dnf &&
      Math.abs(car.gapSeconds - ahead.gapSeconds) < 1 ? ahead.id : undefined;

    // Only compare against the car directly ahead before our stop, after both rejoin.
    if (car.inPit && !this.wasInPit) {
      this.rival = green && ahead && !ahead.inPit && !ahead.dnf && car.gapSeconds - ahead.gapSeconds <= 5
        ? { id: ahead.id, lap, stopped: false } : undefined;
    }
    this.wasInPit = car.inPit;
    if (!this.rival) return;
    const other = field[this.rival.id];
    if (!green || !other || other.dnf || lap > this.rival.lap + 4) this.rival = undefined;
    else if (other.inPit && lap > this.rival.lap) this.rival.stopped = true;
    else if (other.inPit) this.rival = undefined;
    else if (this.rival.stopped && !other.inPit && !car.inPit) {
      if (car.position < other.position) this.event('UNDERCUT');
      this.rival = undefined;
    }
  }
}
