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
export type ConfidenceEvent = keyof typeof changes;

export interface ConfidenceRunner {
  id: number;
  position: number;
  gapSeconds: number;
  inPit: boolean;
  dnf: boolean;
}

export class LiveConfidence {
  public score: number;
  private dirtySeconds = 0;
  private caution = 0;
  private passCooldown = 0;
  private wasInPit = false;
  private battlingId = -1;
  private rivalId = -1;
  private rivalLap = 0;
  private rivalStopped = false;

  constructor(score: number) {
    this.score = pct(score);
  }

  reset(score: number) {
    this.score = pct(score);
    this.dirtySeconds = 0;
    this.caution = 0;
    this.passCooldown = 0;
    this.wasInPit = false;
    this.battlingId = -1;
    this.rivalId = -1;
    this.rivalLap = 0;
    this.rivalStopped = false;
  }

  event(kind: ConfidenceEvent) {
    if (kind === 'PASS') {
      if (this.caution > 0 || this.passCooldown > 0) return;
      this.passCooldown = 5;
    }
    if (kind === 'NEAR_MISS' && this.caution > 0) return;
    if (kind === 'NEAR_MISS' || kind === 'CONTACT' || kind === 'LOCKUP' || kind === 'WIDE') this.caution = 5;
    this.score = pct(this.score + changes[kind]);
  }

  tick(dt: number, car: ConfidenceRunner, field: ConfidenceRunner[], lap: number, green: boolean, dirtyAirPct: number, offTrack = false) {
    if (dt <= 0 || car.dnf) return;
    this.caution = Math.max(0, this.caution - dt);
    this.passCooldown = Math.max(0, this.passCooldown - dt);
    this.dirtySeconds = green && !car.inPit && dirtyAirPct >= 3 ? this.dirtySeconds + dt : 0;
    if (this.dirtySeconds >= 15) {
      this.event('DIRTY_AIR');
      this.dirtySeconds -= 15;
    }

    // Track a real on-track duel across two consecutive timing samples (0 GC allocations).
    let ahead: ConfidenceRunner | undefined;
    if (car.position > 1) {
      const targetPos = car.position - 1;
      for (let j = 0; j < field.length; j++) {
        if (field[j].position === targetPos) {
          ahead = field[j];
          break;
        }
      }
    }
    const previous = this.battlingId >= 0 ? field[this.battlingId] : undefined;
    const clean = green && !car.inPit && !offTrack;
    if (clean && previous && !previous.inPit && !previous.dnf && previous.position > car.position) {
      this.event('PASS');
    }
    this.battlingId = clean && ahead && !ahead.inPit && !ahead.dnf &&
      Math.abs(car.gapSeconds - ahead.gapSeconds) < 1 ? ahead.id : -1;

    // Only compare against the car directly ahead before our stop, after both rejoin.
    if (car.inPit && !this.wasInPit) {
      if (green && ahead && !ahead.inPit && !ahead.dnf && car.gapSeconds - ahead.gapSeconds <= 5) {
        this.rivalId = ahead.id;
        this.rivalLap = lap;
        this.rivalStopped = false;
      } else {
        this.rivalId = -1;
        this.rivalStopped = false;
      }
    }
    this.wasInPit = car.inPit;
    if (this.rivalId < 0) return;
    const other = field[this.rivalId];
    if (!green || !other || other.dnf || lap > this.rivalLap + 4) {
      this.rivalId = -1;
      this.rivalStopped = false;
    } else if (other.inPit && lap > this.rivalLap) {
      this.rivalStopped = true;
    } else if (other.inPit) {
      this.rivalId = -1;
      this.rivalStopped = false;
    } else if (this.rivalStopped && !other.inPit && !car.inPit) {
      if (car.position < other.position) this.event('UNDERCUT');
      this.rivalId = -1;
      this.rivalStopped = false;
    }
  }
}
