import { ACTIVE_REGULATIONS } from '../config/regulations';
import type { RaceFlag, StewardDecision } from '../types';

export interface RaceDirectorCallbacks {
  onNotice: (decision: StewardDecision) => void;
  onPenaltyApplied: (carId: number, penaltySec: number, decision: StewardDecision) => void;
  onWarningsUpdated: (carId: number, warnings: number) => void;
}

interface PendingInvestigation {
  decisionId: number;
  phase: 'NOTED' | 'INVESTIGATING';
  timerSec: number;
  carId: number;
  code: string;
  teamShort: string;
  lap: number;
  kind: 'TRACK_LIMIT' | 'COLLISION';
  article: string;
  // Track limit fields
  forcedOff?: boolean;
  evasive?: boolean;
  // Collision fields
  victimCode?: string | null;
  severity?: 'MINOR' | 'MODERATE' | 'SEVERE';
  relSpeedKmh?: number;
  waterDepthMm?: number;
  offenderDnf?: boolean;
}

/**
 * Simulated FIA Race Director & Panel of Stewards (2026 Section B Issue 09).
 * Uses a 2-stage review pipeline (Stage 1: NOTED -> Stage 2: UNDER INVESTIGATION -> VERDICT)
 * before issuing warnings, time penalties, or No Further Action (Racing Incident).
 */
export function createRaceDirector(carCount: number, callbacks: RaceDirectorCallbacks) {
  let nextId = 1;
  const decisions: StewardDecision[] = [];
  const pending: PendingInvestigation[] = [];
  const trackWarnings = new Int32Array(carCount);
  const postPenaltyBreaches = new Int32Array(carCount);
  const trackCooldown = new Float32Array(carCount);
  const collisionCooldown = new Float32Array(carCount);

  function pushDecision(dec: StewardDecision) {
    decisions.unshift(dec);
    if (decisions.length > 64) decisions.length = 64;
  }

  function findDecision(id: number): StewardDecision | undefined {
    return decisions.find((d) => d.id === id);
  }

  function resolveTrackLimit(inv: PendingInvestigation, dec: StewardDecision) {
    const c = inv.carId;
    if (inv.forcedOff || inv.evasive) {
      dec.stage = 'NFA';
      dec.status = 'NFA';
      dec.offence = 'TRACK LIMITS';
      dec.reason = inv.evasive
        ? 'Evasive action off track to avoid hazard — No Further Action'
        : 'Forced wide by rival alongside — No Further Action';
      callbacks.onNotice({ ...dec });
      return;
    }

    const maxW = ACTIVE_REGULATIONS.penalties.trackLimitMaxWarnings;
    const penSec = ACTIVE_REGULATIONS.penalties.trackLimitPenaltySec;
    trackWarnings[c] += 1;
    const w = trackWarnings[c];
    callbacks.onWarningsUpdated(c, w);

    if (w < maxW) {
      dec.stage = 'WARNING';
      dec.status = 'INFO';
      dec.offence = 'TRACK LIMITS';
      dec.reason = `Unforced off-track breach (${w}/${maxW}) — lap time deleted`;
      callbacks.onNotice({ ...dec });
    } else if (w === maxW) {
      dec.stage = 'WARNING';
      dec.status = 'INFO';
      dec.offence = 'BLACK & WHITE FLAG';
      dec.reason = `3rd unforced track limits strike (${w}/${maxW}) — final warning`;
      callbacks.onNotice({ ...dec });
    } else {
      postPenaltyBreaches[c] += 1;
      const bp = postPenaltyBreaches[c];
      // Strike 4 gives +5s immediately; subsequent +5s every 2 further unforced breaches (strikes 6, 8...)
      if (bp === 1 || bp % 2 === 1) {
        dec.stage = 'PENALTY';
        dec.penaltySec = penSec;
        dec.status = 'UNSERVED';
        dec.offence = 'TRACK LIMITS';
        dec.reason = `Repeated unforced track limits (${w} strikes) — +${penSec}s Time Penalty`;
        callbacks.onPenaltyApplied(c, penSec, { ...dec });
        callbacks.onNotice({ ...dec });
      } else {
        dec.stage = 'WARNING';
        dec.status = 'INFO';
        dec.offence = 'TRACK LIMITS';
        dec.reason = `Strike ${w} noted — next breach triggers +${penSec}s penalty`;
        callbacks.onNotice({ ...dec });
      }
    }
  }

  function resolveCollision(inv: PendingInvestigation, dec: StewardDecision) {
    const victim = inv.victimCode ?? 'rival';
    const rel = inv.relSpeedKmh ?? 20;
    const sev = inv.severity ?? 'MINOR';
    const wet = (inv.waterDepthMm ?? 0) > 1.2;

    if (inv.offenderDnf) {
      dec.stage = 'NFA';
      dec.status = 'NFA';
      dec.reason = `Contact with ${victim} — ${inv.code} retired from incident (No Further Action)`;
      callbacks.onNotice({ ...dec });
      return;
    }

    // Lap 1 Turn 1-4 Racing Incident leniency unless severe wreck
    if (inv.lap <= 1 && sev !== 'SEVERE' && Math.random() < 0.78) {
      dec.stage = 'NFA';
      dec.status = 'NFA';
      dec.reason = `Lap 1 incident with ${victim} — Racing Incident (No Further Action)`;
      callbacks.onNotice({ ...dec });
      return;
    }

    // Wet aquaplaning slide leniency
    if (wet && sev !== 'SEVERE' && Math.random() < 0.58) {
      dec.stage = 'NFA';
      dec.status = 'NFA';
      dec.reason = `Wet-track loss of control with ${victim} — Racing Incident (NFA)`;
      callbacks.onNotice({ ...dec });
      return;
    }

    // Side-by-side minor wheel brush -> predominantly Racing Incident (FIA 2025/2026 Driving Standards)
    if (sev === 'MINOR') {
      const fault = rel >= 34 ? Math.random() < 0.24 : Math.random() < 0.08;
      if (!fault) {
        dec.stage = 'NFA';
        dec.status = 'NFA';
        dec.reason = `Side-by-side wheel brush with ${victim} (${Math.round(rel)} km/h delta) — Racing Incident`;
        callbacks.onNotice({ ...dec });
        return;
      }
      const pen = ACTIVE_REGULATIONS.penalties.collisionPenaltySec;
      dec.stage = 'PENALTY';
      dec.penaltySec = pen;
      dec.status = 'UNSERVED';
      dec.reason = `Avoidable contact with ${victim} (${Math.round(rel)} km/h delta) — +${pen}s Penalty`;
      callbacks.onPenaltyApplied(inv.carId, pen, { ...dec });
      callbacks.onNotice({ ...dec });
      return;
    }

    // Moderate contact: distinguish wheel-to-wheel apex racing incident vs clearly avoidable hit
    if (sev === 'MODERATE' && rel < 56 && Math.random() < 0.48) {
      dec.stage = 'NFA';
      dec.status = 'NFA';
      dec.reason = `Mid-corner contact with ${victim} (${Math.round(rel)} km/h delta) — Racing Incident (NFA)`;
      callbacks.onNotice({ ...dec });
      return;
    }

    // Moderate (avoidable) or Severe collision: issue FIA time penalty
    const pen = sev === 'SEVERE' ? 10 : ACTIVE_REGULATIONS.penalties.collisionPenaltySec;
    dec.stage = 'PENALTY';
    dec.penaltySec = pen;
    dec.status = 'UNSERVED';
    dec.reason = `Causing collision with ${victim} (${Math.round(rel)} km/h delta) — +${pen}s Penalty`;
    callbacks.onPenaltyApplied(inv.carId, pen, { ...dec });
    callbacks.onNotice({ ...dec });
  }

  return {
    reset() {
      nextId = 1;
      decisions.length = 0;
      pending.length = 0;
      trackWarnings.fill(0);
      postPenaltyBreaches.fill(0);
      trackCooldown.fill(0);
      collisionCooldown.fill(0);
    },

    tick(simDt: number) {
      if (simDt <= 0) return;
      for (let i = 0; i < carCount; i++) {
        if (trackCooldown[i] > 0) trackCooldown[i] = Math.max(0, trackCooldown[i] - simDt);
        if (collisionCooldown[i] > 0) collisionCooldown[i] = Math.max(0, collisionCooldown[i] - simDt);
      }

      for (let i = pending.length - 1; i >= 0; i--) {
        const inv = pending[i];
        inv.timerSec -= simDt;
        if (inv.timerSec > 0) continue;

        const dec = findDecision(inv.decisionId);
        if (!dec) {
          pending.splice(i, 1);
          continue;
        }

        if (inv.phase === 'NOTED') {
          // Stage 2: Stewards confirm escalation to formal Investigation (or quick NFA if forced/evasive)
          if (inv.kind === 'TRACK_LIMIT' && (inv.forcedOff || inv.evasive)) {
            resolveTrackLimit(inv, dec);
            pending.splice(i, 1);
          } else {
            inv.phase = 'INVESTIGATING';
            inv.timerSec = inv.kind === 'TRACK_LIMIT' ? 2.1 : 3.6;
            dec.stage = 'INVESTIGATING';
            dec.reason =
              inv.kind === 'TRACK_LIMIT'
                ? 'Stewards reviewing telemetry & track boundary cameras…'
                : `Stewards reviewing collision telemetry with ${inv.victimCode ?? 'rival'}…`;
            callbacks.onNotice({ ...dec });
          }
        } else {
          // Final Verdict
          if (inv.kind === 'TRACK_LIMIT') resolveTrackLimit(inv, dec);
          else resolveCollision(inv, dec);
          pending.splice(i, 1);
        }
      }
    },

    reportTrackLimit(params: {
      carId: number;
      code: string;
      teamShort: string;
      lap: number;
      forcedOff: boolean;
      evasive: boolean;
      flag: RaceFlag;
    }) {
      const { carId, code, teamShort, lap, forcedOff, evasive, flag } = params;
      if (flag !== 'GREEN' || trackCooldown[carId] > 0) return;
      trackCooldown[carId] = 35;

      const id = nextId++;
      const dec: StewardDecision = {
        id,
        lap,
        carId,
        code,
        teamShort,
        article: 'Art. B1.8.6',
        offence: 'TRACK LIMITS',
        stage: 'NOTED',
        penaltySec: 0,
        reason: forcedOff
          ? 'Off track alongside rival — checking forced-wide claim'
          : evasive
            ? 'Off track near hazard — checking evasive action'
            : 'Possible track limit breach — Race Director checking line',
        status: 'PENDING',
      };
      pushDecision(dec);
      callbacks.onNotice({ ...dec });

      pending.push({
        decisionId: id,
        phase: 'NOTED',
        timerSec: forcedOff || evasive ? 1.4 : 1.5,
        carId,
        code,
        teamShort,
        lap,
        kind: 'TRACK_LIMIT',
        article: 'Art. B1.8.6',
        forcedOff,
        evasive,
      });
    },

    reportCollision(params: {
      offenderId: number;
      offenderCode: string;
      offenderTeam: string;
      victimCode: string | null;
      lap: number;
      severity: 'MINOR' | 'MODERATE' | 'SEVERE';
      kind: 'DRIVER' | 'WALL';
      relSpeedKmh: number;
      waterDepthMm: number;
      offenderDnf: boolean;
    }) {
      const {
        offenderId,
        offenderCode,
        offenderTeam,
        victimCode,
        lap,
        severity,
        kind,
        relSpeedKmh,
        waterDepthMm,
        offenderDnf,
      } = params;

      if (kind === 'WALL') {
        const dec: StewardDecision = {
          id: nextId++,
          lap,
          carId: offenderId,
          code: offenderCode,
          teamShort: offenderTeam,
          article: 'Art. B5.13',
          offence: 'BARRIER IMPACT',
          stage: 'NFA',
          penaltySec: 0,
          reason: `Solo barrier impact (${Math.round(relSpeedKmh)} km/h) — no rival involved`,
          status: 'INFO',
        };
        pushDecision(dec);
        return;
      }

      if (collisionCooldown[offenderId] > 0 && severity !== 'SEVERE') return;
      collisionCooldown[offenderId] = 45;

      const id = nextId++;
      const dec: StewardDecision = {
        id,
        lap,
        carId: offenderId,
        code: offenderCode,
        teamShort: offenderTeam,
        article: 'Art. B1.9.5a',
        offence: 'CAUSING A COLLISION',
        stage: 'NOTED',
        penaltySec: 0,
        reason: `Incident with ${victimCode ?? 'rival'} noted by Race Control`,
        status: 'PENDING',
      };
      pushDecision(dec);
      callbacks.onNotice({ ...dec });

      pending.push({
        decisionId: id,
        phase: 'NOTED',
        timerSec: 2.2,
        carId: offenderId,
        code: offenderCode,
        teamShort: offenderTeam,
        lap,
        kind: 'COLLISION',
        article: 'Art. B1.9.5a',
        victimCode,
        severity,
        relSpeedKmh,
        waterDepthMm,
        offenderDnf,
      });
    },

    recordMandatoryTyreViolation(carId: number, code: string, teamShort: string, lap: number) {
      const dec: StewardDecision = {
        id: nextId++,
        lap,
        carId,
        code,
        teamShort,
        article: 'Art. B6.3.6',
        offence: 'MANDATORY TYRES',
        stage: 'DSQ',
        penaltySec: 0,
        reason: 'Failed to run 2 different dry slick compounds in dry race — Disqualified',
        status: 'UNSERVED',
      };
      pushDecision(dec);
      callbacks.onNotice({ ...dec });
    },

    markPenaltiesServed(carId: number, lap: number) {
      for (const d of decisions) {
        if (d.carId === carId && d.status === 'UNSERVED' && d.stage === 'PENALTY') {
          d.status = 'SERVED';
          if (!d.reason.includes('Served')) {
            d.reason = `${d.reason} · Served at L${lap} pit stop`;
          }
        }
      }
    },

    getDecisions(carId?: number): StewardDecision[] {
      if (carId === undefined) return decisions;
      return decisions.filter((d) => d.carId === carId);
    },

    getWarnings(carId: number): number {
      return trackWarnings[carId] ?? 0;
    },

    getUnservedCount(carId: number): number {
      let n = 0;
      for (const d of decisions) {
        if (d.carId === carId && (d.status === 'UNSERVED' || d.status === 'PENDING')) n++;
      }
      return n;
    },
  };
}
