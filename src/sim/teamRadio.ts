import {
  computeEmotionMood,
  type DriverEmotionMood,
  type DriverState,
  type RaceFlag,
  type TyreCompound,
  type WeatherCondition,
} from '../types';

export type RadioCommandKind =
  | 'OVERTAKE_HIGH'
  | 'OVERTAKE_LOW'
  | 'PACE_PUSH'
  | 'PACE_CONSERVE'
  | 'DEFEND_ON'
  | 'DEFEND_OFF'
  | 'HOLD_ON'
  | 'BOX_CALL';

export type RadioSpontaneousKind =
  | 'TYRE_CLIFF'
  | 'WRONG_TYRE_WET'
  | 'WRONG_TYRE_HEAVY_WET'
  | 'WRONG_TYRE_DRY'
  | 'WING_DAMAGE'
  | 'STUCK_DIRTY_AIR'
  | 'OVERTAKE_DONE'
  | 'RAIN_INCOMING'
  | 'SC_DEPLOYED'
  | 'VSC_DEPLOYED'
  | 'PIT_SLOW_STOP'
  | 'FINISH_RESULT';

export interface RadioContext {
  circuitShortName?: string;
  flag?: RaceFlag;
  inGarage?: boolean;
  preStart?: boolean;
  carAheadCode?: string | null;
  lap?: number;
  totalLaps?: number;
  waterDepthMm?: number;
  speedMult?: number;
  simTimeSec?: number;
  isSprint?: boolean;
  hasFreePitWindow?: boolean;
  pitRecommendedCompound?: TyreCompound;
}

export interface RadioSpontaneousExtra {
  weather?: WeatherCondition;
  lapsToRain?: number | null;
  pos?: number;
  circuit?: string;
  pitSec?: number;
  tyreChangeSec?: number;
  isDnf?: boolean;
  isSprint?: boolean;
}

export interface RadioQueueEntry {
  ex: RadioExchange;
  key: string;
  queued: number;
  queuedSimSec: number;
  maxSimAgeSec: number;
  valid: () => boolean;
}

export function pruneRadioQueue<T extends RadioQueueEntry>(
  queue: T[],
  nowMs: number,
  simTimeSec: number,
  maxWallAgeMs = 12000,
): T[] {
  let write = 0;
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const wallOk = nowMs - item.queued < maxWallAgeMs;
    const simOk = !Number.isFinite(item.maxSimAgeSec) || simTimeSec - item.queuedSimSec <= item.maxSimAgeSec;
    if (wallOk && simOk && item.valid()) {
      queue[write++] = item;
    }
  }
  queue.length = write;
  return queue;
}

export function shouldRearmRainWarning(
  alreadyWarned: boolean,
  waterDepthMm: number,
  lapsToRain: number | null,
): boolean {
  if (alreadyWarned && waterDepthMm < 0.15 && (lapsToRain === null || lapsToRain > 4)) {
    return false;
  }
  return alreadyWarned;
}

export function resolveRadioMaxSimAgeSec(
  tag: string,
  speedMultiplier: number,
  override?: number,
): number {
  if (override !== undefined) return override;
  const isFinishTag =
    tag === 'DNF' ||
    tag.includes('WIN') ||
    tag.includes('PODIUM') ||
    tag.includes('POINTS') ||
    tag.includes('FINISH');
  if (isFinishTag) return Infinity;
  return speedMultiplier >= 15 ? 90 : 120;
}

export interface RadioExchange {
  engineerName: string;
  engineerLine: string | null; // null when driver initiates the radio call
  driverId: number;
  driverCode: string;
  driverSurname: string;
  driverNumber: number;
  teamName: string;
  driverColor: string;
  driverMood: DriverEmotionMood;
  driverLine: string;
  tag: string;
  urgent: boolean;
}

export interface SwapOrderOutcome {
  accepted: boolean;
  reluctant: boolean;
  emotionDelta: number;
  exchange: RadioExchange;
}

const ENGINEER_BY_DRIVER: Record<string, string> = {
  VER: 'GP · RACE ENG',
  NOR: 'WILL · RACE ENG',
};

const SURNAME_BY_CODE: Record<string, string> = {
  VER: 'VERSTAPPEN',
  NOR: 'NORRIS',
  LEC: 'LECLERC',
  HAM: 'HAMILTON',
  PIA: 'PIASTRI',
  RUS: 'RUSSELL',
  ALO: 'ALONSO',
  SAI: 'SAINZ',
};

export interface ActiveEngineerInfo {
  callsign: string;
  commSkill: number; // 0..1
  affinity: number; // 0..100
}

/** Dynamic career-driven radio voice map (empty by default → v0.3.6 fallback behaviour). */
let activeEngineers: Record<string, ActiveEngineerInfo> = {};
/** Dynamic surname map (null by default → legacy SURNAME_BY_CODE fallback). */
let driverSurnames: Record<string, string> | null = null;
/** Dynamic full team name map keyed by teamShort. */
let teamFullNames: Record<string, string> = {};

export function setActiveEngineers(engByCode: Record<string, ActiveEngineerInfo>) {
  activeEngineers = { ...engByCode };
}

export function setDriverSurnames(map: Record<string, string>) {
  driverSurnames = { ...map };
}

export function setTeamNames(map: Record<string, string>) {
  teamFullNames = { ...map };
}

export function getRadioTeamName(teamShort: string): string {
  return teamFullNames[teamShort] ?? teamShort;
}

export function getRadioDriverSurname(code: string): string {
  return driverSurnames?.[code] ?? SURNAME_BY_CODE[code] ?? code;
}

export function getRadioEngineerCallsign(code: string): string {
  return activeEngineers[code]?.callsign ?? ENGINEER_BY_DRIVER[code] ?? 'RACE ENG';
}

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

const isNeutralizedFlag = (flag?: RaceFlag) =>
  flag === 'SC' ||
  flag === 'SC_IN' ||
  flag === 'VSC' ||
  flag === 'VSC_ENDING' ||
  flag === 'RED' ||
  flag === 'RED_RETURN';

const isRedFlag = (flag?: RaceFlag) => flag === 'RED' || flag === 'RED_RETURN';

const isVscFlag = (flag?: RaceFlag) => flag === 'VSC' || flag === 'VSC_ENDING';

const isKeyRaceEvent = (kind: RadioSpontaneousKind) =>
  kind === 'SC_DEPLOYED' ||
  kind === 'VSC_DEPLOYED' ||
  kind === 'PIT_SLOW_STOP' ||
  kind === 'FINISH_RESULT';

export function adjustDriverEmotion(d: DriverState, delta: number) {
  let applied = delta;
  const info = activeEngineers[d.code];
  if (info && delta !== 0) {
    if (delta < 0) {
      const damp = Math.max(0.25, Math.min(1, 1 - info.commSkill * 0.35 - (info.affinity / 100) * 0.25));
      applied = delta * damp;
    } else {
      applied = delta * (1 + info.commSkill * 0.1);
    }
  }
  d.emotion.stability = Math.max(0, Math.min(100, d.emotion.stability + applied));
  d.emotion.mood = computeEmotionMood(d.emotion.stability);
}

/**
 * Natural, Personality-Driven Two-Way F1 Team Radio & Emotion System.
 *
 * Strictly rate-limited per driver for commands (so clicking VER then NOR always
 * responds cleanly with the exact driver you commanded!) and globally rate-limited
 * for spontaneous driver calls so radio feels authentic and never spammy.
 */
export function createTeamRadioSystem(options?: { nowMs?: () => number }) {
  const getNow = options?.nowMs ?? (() => performance.now());
  let lastGlobalSpontaneousMs = -Infinity;
  let lastGlobalSpontaneousSimSec = -Infinity;
  const lastCommandByDriverMs = new Map<number, number>();
  const lastIssueMs = new Map<string, number>();
  const lastIssueSimSec = new Map<string, number>();

  function getEng(code: string) {
    return getRadioEngineerCallsign(code);
  }

  function getSurname(code: string) {
    return getRadioDriverSurname(code);
  }

  function getTeam(teamShort: string) {
    return getRadioTeamName(teamShort);
  }

  function reset() {
    lastGlobalSpontaneousMs = -Infinity;
    lastGlobalSpontaneousSimSec = -Infinity;
    lastCommandByDriverMs.clear();
    lastIssueMs.clear();
    lastIssueSimSec.clear();
  }

  /** Direct 2-way response when the Team Principal changes a tactic or calls Box. */
  function handleCommand(d: DriverState, kind: RadioCommandKind, ctx?: RadioContext): RadioExchange | null {
    // Suppress irrelevant radio BEFORE touching cooldowns or emotion.
    if (d.dnf || ctx?.preStart || ctx?.flag === 'PRE_START' || ctx?.inGarage || ctx?.flag === 'CHEQUERED') {
      return null;
    }

    const now = getNow();
    // Per-driver cooldown (2.8s) so switching between VER and NOR ALWAYS plays the exact driver you clicked!
    if (now - (lastCommandByDriverMs.get(d.id) ?? -Infinity) < 2800) return null;
    lastCommandByDriverMs.set(d.id, now);
    lastGlobalSpontaneousMs = now;
    if (ctx?.simTimeSec !== undefined) lastGlobalSpontaneousSimSec = ctx.simTimeSec;

    const eng = getEng(d.code);
    const { temperament, commSkill, isStar } = d.character;
    const mood = d.emotion.mood;
    const angry = mood === 'FURIOUS' || mood === 'FRUSTRATED';
    const highComm = commSkill >= 0.78;
    const isLeader = d.position === 1;
    const aheadLabel = ctx?.carAheadCode ? ctx.carAheadCode : 'the car ahead';
    const neutralized = isNeutralizedFlag(ctx?.flag);
    const red = isRedFlag(ctx?.flag);
    const vsc = isVscFlag(ctx?.flag);
    const yellow = ctx?.flag === 'YELLOW';

    let engineerLine = '';
    let driverLine = '';
    let tag = 'TEAM RADIO';
    let urgent = false;

    switch (kind) {
      case 'OVERTAKE_HIGH':
        if (neutralized) {
          tag = red ? 'RED FLAG' : vsc ? 'VSC DELTA' : 'SAFETY CAR';
          const statusLabel = red ? 'red flag' : vsc ? 'VSC' : 'Safety Car';
          engineerLine = `${d.code}, hold station under ${statusLabel} — attack mode is queued for the green flag.`;
          driverLine = red
            ? 'Copy, keeping calm until we get back out.'
            : 'Copy, holding delta and keeping tyre temperature for the restart.';
        } else if (yellow) {
          tag = 'YELLOW FLAG';
          engineerLine = `${d.code}, yellow flags out — no overtaking until green, then attack mode is yours.`;
          driverLine = 'Copy, backing off for the yellows and ready when it clears.';
        } else if (isLeader) {
          tag = 'PULL AWAY';
          engineerLine = `${d.code}, you're leading in P1 — clear air ahead, build the gap.`;
          if (highComm) {
            driverLine = pick([
              'Copy, managing the pace cleanly and stretching the lead.',
              'Understood, focusing on clean exits to build a margin.',
            ]);
          } else {
            driverLine = pick([
              'Copy! Head down in P1, pulling away now.',
              'Got it mate, let’s build a comfortable gap!',
            ]);
          }
        } else {
          tag = 'ATTACK ORDER';
          engineerLine = `${d.code}, you're free to push — go get ${aheadLabel}.`;
          if (angry && temperament === 'FIERY') {
            driverLine = pick([
              'About time! Been stuck behind him forever, watch this!',
              'Finally! Give me full battery, I’m sending it!',
            ]);
            urgent = true;
          } else if (highComm) {
            driverLine = pick([
              'Copy, battery is ready. Setting up the exit into the next braking zone.',
              'Understood mate, I’ll do it cleanly on the next straight.',
            ]);
          } else {
            driverLine = pick([
              'Ok mate, I’ll do it! Going for the gap now.',
              'Copy that, elbows out — let’s pass him!',
            ]);
          }
        }
        break;

      case 'OVERTAKE_LOW':
        if (neutralized) {
          tag = red ? 'RED FLAG' : vsc ? 'VSC DELTA' : 'SAFETY CAR';
          engineerLine = `${d.code}, stay calm and hold your delta — no risks under ${red ? 'red flag' : vsc ? 'VSC' : 'Safety Car'}.`;
          driverLine = 'Copy, staying tidy and watching the dash.';
        } else if (isLeader) {
          tag = 'MANAGE LEAD';
          engineerLine = `${d.code}, stay clean from P1 — manage the gap and look after the car.`;
          driverLine = highComm
            ? 'Understood, hitting my marks and keeping the lead tidy.'
            : 'Copy, bringing it along smoothly out front.';
        } else {
          tag = 'PATIENT PACE';
          engineerLine = `${d.code}, stay clean and avoid risks — play the long game.`;
          if (angry && (temperament === 'FIERY' || isStar)) {
            driverLine = pick([
              'Are you serious?! I’m faster than him, don’t slow me down!',
              'Ugh, fine... but we are throwing away lap time here!',
            ]);
            urgent = true;
            adjustDriverEmotion(d, -4);
          } else {
            driverLine = pick([
              'Copy, keeping it tidy out of the dirty air.',
              'Understood, protecting the front wing and tyres.',
            ]);
          }
        }
        break;

      case 'PACE_PUSH':
        if (neutralized) {
          tag = red ? 'RED FLAG' : vsc ? 'VSC DELTA' : 'SAFETY CAR';
          engineerLine = `${d.code}, stay to the delta under ${red ? 'red flag' : vsc ? 'VSC' : 'Safety Car'} — push mode is armed for the restart.`;
          driverLine = red
            ? 'Copy, waiting on the restart call.'
            : 'Understood, warming brakes and tyres for green.';
        } else if (isLeader) {
          tag = 'PUSH MODE';
          engineerLine = `${d.code}, push now from P1 — extend the lead and pull away.`;
          if (d.tyreLife < 32) {
            driverLine = highComm
              ? 'Copy, pushing in clear air, though rears are starting to overheat on exit.'
              : 'Mate, these tyres are already sliding! I’ll try to extend the gap!';
            urgent = d.tyreLife < 26;
          } else {
            driverLine = pick([
              'Copy! Car feels mega out front, pulling away now.',
              'Understood, stretching the lead this stint.',
            ]);
          }
        } else {
          tag = 'PUSH MODE';
          engineerLine = `${d.code}, push now — target gap is open.`;
          if (d.tyreLife < 32) {
            driverLine = highComm
              ? 'Copy, pushing now, though rears are starting to overheat on exit.'
              : 'Mate, these tyres are already sliding! I’ll try, don’t expect miracles!';
            urgent = d.tyreLife < 26;
          } else if (mood === 'PUMPED' || mood === 'FOCUSED') {
            driverLine = pick([
              'Copy! Car feels mega, putting the hammer down.',
              'Understood, pushing hard this stint.',
            ]);
          } else {
            driverLine = 'Roger that, picking up the pace now.';
          }
        }
        break;

      case 'PACE_CONSERVE':
        tag = 'TYRE SAVE';
        engineerLine = `${d.code}, lift and coast slightly — look after the rear tyres.`;
        if (neutralized) {
          driverLine = 'Copy, saving tyres and fuel while keeping temperature under the neutralised pace.';
        } else if (angry && temperament === 'FIERY') {
          driverLine = 'Yeah yeah, I’m managing them! Just tell me when we’re actually racing.';
          urgent = true;
        } else if (highComm) {
          driverLine = 'Copy, managing rear carcass temp through the traction zones.';
        } else {
          driverLine = 'Ok mate, cooling the tyres down a bit.';
        }
        break;

      case 'DEFEND_ON':
        tag = 'DEFEND';
        if (neutralized) {
          engineerLine = `${d.code}, keep your mirrors covered for the restart — no fighting under ${red ? 'red flag' : vsc ? 'VSC' : 'Safety Car'}.`;
          driverLine = 'Copy, holding position now and ready to defend at green.';
        } else {
          engineerLine = `${d.code}, defend your position — cover the inside line.`;
          driverLine =
            angry || isStar
              ? 'Copy, nobody is getting past me cleanly today.'
              : 'Understood, placing the car smart into the braking zones.';
        }
        break;

      case 'DEFEND_OFF':
        tag = 'NO DEFEND';
        if (neutralized) {
          engineerLine = `${d.code}, reset to standard plan once we go green — stay smooth behind the pack.`;
          driverLine = 'Copy, focusing on our own pace after the restart.';
        } else {
          engineerLine = `${d.code}, don't fight him hard — preserve our race time.`;
          driverLine =
            isStar && angry
              ? 'I hate giving up track position... fine, focus on our strategy.'
              : 'Copy, not losing time battling him.';
        }
        break;

      case 'HOLD_ON':
        tag = 'HOLD POS';
        if (neutralized) {
          engineerLine = `${d.code}, hold station under ${red ? 'red flag' : vsc ? 'VSC' : 'Safety Car'} — keep it tidy.`;
          driverLine = 'Copy, holding station cleanly.';
        } else {
          engineerLine = `${d.code}, hold position behind your teammate — bring both cars home.`;
          if (isStar && (angry || d.character.ego > 0.85)) {
            driverLine = 'Tell him to pick up the pace then! I’m right on his gearbox!';
            urgent = true;
            adjustDriverEmotion(d, -5);
          } else {
            driverLine = 'Copy, holding station cleanly behind him.';
          }
        }
        break;

      case 'BOX_CALL':
        tag = 'BOX BOX';
        if (neutralized && !red) {
          engineerLine = `${d.code}, box this lap under ${vsc ? 'VSC' : 'Safety Car'} — box, box for ${d.pendingPitCompound}.`;
        } else {
          engineerLine = `${d.code}, box this lap — box, box for ${d.pendingPitCompound}.`;
        }
        if (d.tyreLife < 30 || d.damage.frontWing < 65) {
          driverLine = pick([
            'Thank god! These tyres are completely gone — boxing now.',
            'Copy, boxing this lap. Ready for fresh rubber!',
          ]);
          adjustDriverEmotion(d, 5);
        } else if (angry) {
          driverLine = 'Bit early, hope you know what you’re doing with traffic! Boxing.';
        } else {
          driverLine = `Copy ${eng.split(' ')[0]}, pitting this lap for ${d.pendingPitCompound}.`;
        }
        break;
    }

    return {
      engineerName: eng,
      engineerLine,
      driverId: d.id,
      driverCode: d.code,
      driverSurname: getSurname(d.code),
      driverNumber: d.number,
      teamName: getTeam(d.teamShort),
      driverColor: d.teamColor,
      driverMood: d.emotion.mood,
      driverLine,
      tag,
      urgent,
    };
  }

  /**
   * Spontaneous event-driven radio (driver complains about worn tyres/slipping/damage
   * and demands an early pit stop, or celebrates a huge overtake / reacts to key race events).
   * Strictly throttled with both wall-clock and sim-time cooldowns!
   */
  function maybeEmitSpontaneous(
    d: DriverState,
    kind: RadioSpontaneousKind,
    extra?: RadioSpontaneousExtra,
    ctx?: RadioContext,
  ): RadioExchange | null {
    // Context suppression FIRST (before checking/updating ANY cooldown or emotion).
    if (kind === 'FINISH_RESULT') {
      if (ctx?.preStart || ctx?.flag === 'PRE_START' || ctx?.inGarage) return null;
    } else {
      if (d.dnf || ctx?.preStart || ctx?.flag === 'PRE_START' || ctx?.inGarage || ctx?.flag === 'CHEQUERED') {
        return null;
      }
      if (isNeutralizedFlag(ctx?.flag) && (kind === 'STUCK_DIRTY_AIR' || kind === 'OVERTAKE_DONE')) {
        return null;
      }
      if (
        isRedFlag(ctx?.flag) &&
        (kind === 'TYRE_CLIFF' ||
          kind === 'WRONG_TYRE_WET' ||
          kind === 'WRONG_TYRE_HEAVY_WET' ||
          kind === 'WRONG_TYRE_DRY' ||
          kind === 'WING_DAMAGE' ||
          kind === 'RAIN_INCOMING')
      ) {
        return null;
      }
      if (kind === 'STUCK_DIRTY_AIR' && d.position <= 1) return null;
    }

    const now = getNow();
    const speedMult = ctx?.speedMult ?? 1;
    const hasSim = ctx?.simTimeSec !== undefined;
    const simSec = ctx?.simTimeSec ?? 0;
    const keyEvent = isKeyRaceEvent(kind);
    const issueKey = kind === 'SC_DEPLOYED' || kind === 'VSC_DEPLOYED' ? `RACE:${kind}` : `${d.id}:${kind}`;

    if (keyEvent) {
      // Key race events bypass the 26s global spontaneous cooldown so they are never swallowed.
      const minWall = kind === 'FINISH_RESULT' ? 60000 : kind === 'PIT_SLOW_STOP' ? 15000 : 20000;
      const minSim =
        kind === 'FINISH_RESULT'
          ? 60
          : kind === 'PIT_SLOW_STOP'
            ? speedMult >= 15
              ? 60
              : 20
            : speedMult >= 15
              ? 90
              : 30;
      if (now - (lastIssueMs.get(issueKey) ?? -Infinity) < minWall) return null;
      if (hasSim && simSec - (lastIssueSimSec.get(issueKey) ?? -Infinity) < minSim) return null;
    } else {
      // Global calm silence window: at least 26 seconds wall-clock between spontaneous radio calls!
      if (now - lastGlobalSpontaneousMs < 26000) return null;
      if (hasSim) {
        const minGlobalSim = speedMult >= 30 ? 300 : speedMult >= 15 ? 160 : 20;
        if (simSec - lastGlobalSpontaneousSimSec < minGlobalSim) return null;
      }
      const minPerIssueWall = kind === 'OVERTAKE_DONE' ? 42000 : 55000;
      if (now - (lastIssueMs.get(issueKey) ?? -Infinity) < minPerIssueWall) return null;
      if (hasSim) {
        const minPerIssueSim =
          speedMult >= 30
            ? kind === 'OVERTAKE_DONE' || kind === 'STUCK_DIRTY_AIR'
              ? 420
              : 240
            : speedMult >= 15
              ? kind === 'OVERTAKE_DONE' || kind === 'STUCK_DIRTY_AIR'
                ? 240
                : 150
              : kind === 'OVERTAKE_DONE'
                ? 35
                : 45;
        if (simSec - (lastIssueSimSec.get(issueKey) ?? -Infinity) < minPerIssueSim) return null;
      }
    }

    // Commit cooldown timestamps ONLY after passing every guard.
    lastIssueMs.set(issueKey, now);
    if (hasSim) lastIssueSimSec.set(issueKey, simSec);
    if (kind !== 'FINISH_RESULT') {
      lastGlobalSpontaneousMs = now;
      if (hasSim) lastGlobalSpontaneousSimSec = simSec;
    }

    const eng = getEng(d.code);
    const { temperament, commSkill } = d.character;
    const mood = d.emotion.mood;
    const angry = mood === 'FURIOUS' || mood === 'FRUSTRATED';
    const highComm = commSkill >= 0.78;
    const circuitName = ctx?.circuitShortName || extra?.circuit || 'the circuit';
    const baseMeta = {
      driverId: d.id,
      driverCode: d.code,
      driverSurname: getSurname(d.code),
      driverNumber: d.number,
      teamName: getTeam(d.teamShort),
      driverColor: d.teamColor,
    };

    if (kind === 'TYRE_CLIFF') {
      adjustDriverEmotion(d, -5);
      const driverLine =
        angry || temperament === 'FIERY'
          ? pick([
              'Mate, these tyres are DEAD! I’m sliding every corner — box me early NOW!',
              'Zero rear grip out of the slow corners! We need to pit BEFORE we lose places!',
            ])
          : highComm
            ? `Rear ${d.tyre}s are dropping off sharply (${Math.round(d.tyreLife)}%), lots of wheelspin on exit. Recommend pitting early.`
            : `Tyres are getting really slippery mate, losing traction everywhere. Can we box soon?`;
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: null,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'PIT REQUEST',
        urgent: true,
      };
    }

    if (kind === 'WRONG_TYRE_WET') {
      adjustDriverEmotion(d, -7);
      const needFullWet = (ctx?.waterDepthMm ?? 0) >= 2.2;
      const driverLine = needFullWet
        ? temperament === 'FIERY' || angry
          ? 'It’s undriveable on slicks! Rivers everywhere — BOX FOR FULL WETS NOW!'
          : 'Way too much standing water for slicks — we need to go straight to Full Wets!'
        : temperament === 'FIERY' || angry
          ? 'It’s way too wet for slicks! I’m aquaplaning everywhere — BOX FOR INTERS!'
          : 'Standing water is building up fast through Sector 2 — we need Intermediates now!';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: null,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'WET CROSSOVER',
        urgent: true,
      };
    }

    if (kind === 'WRONG_TYRE_HEAVY_WET') {
      adjustDriverEmotion(d, -6);
      const driverLine =
        temperament === 'FIERY' || angry
          ? 'Intermediates can’t clear this water! I’m aquaplaning on the straights — FULL WETS NOW!'
          : 'Too much standing water for Inters, losing the rear on the straights. Recommend Full Wets.';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: null,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'HEAVY RAIN',
        urgent: true,
      };
    }

    if (kind === 'WRONG_TYRE_DRY') {
      adjustDriverEmotion(d, -5);
      const wetLabel = d.tyre === 'WET' ? 'Full Wets' : 'Inters';
      const rec = ctx?.pitRecommendedCompound;
      const dryTarget =
        rec === 'SOFT' || rec === 'MEDIUM' || rec === 'HARD' ? `${rec}s` : 'slicks';
      const driverLine =
        temperament === 'FIERY' || angry
          ? `Track is dry and these ${wetLabel} are melting! Box me for ${dryTarget} NOW!`
          : `Surface is drying fast, overheating the ${wetLabel} on exit. Let’s switch to ${dryTarget}.`;
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: null,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'DRY CROSSOVER',
        urgent: true,
      };
    }

    if (kind === 'WING_DAMAGE') {
      adjustDriverEmotion(d, -6);
      const driverLine = highComm
        ? `Heavy understeer in fast corners, front wing is at ${Math.round(d.damage.frontWing)}%. We should change the nose.`
        : 'Front end won’t turn at all! Wing is damaged — can we pit and fix it?!';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: null,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'CAR DAMAGE',
        urgent: true,
      };
    }

    if (kind === 'STUCK_DIRTY_AIR') {
      adjustDriverEmotion(d, -4);
      const driverLine =
        angry || temperament === 'FIERY'
          ? 'My front tyres are cooking in this dirty air! Either let me push or undercut him!'
          : 'Losing front downforce in his wake — might be worth looking at the undercut.';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: null,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'DIRTY AIR',
        urgent: false,
      };
    }

    if (kind === 'RAIN_INCOMING') {
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: `Radar shows rain hitting ${circuitName} in ~${extra?.lapsToRain ?? 2} lap(s).`,
        driverMood: d.emotion.mood,
        driverLine: highComm
          ? 'Copy, keeping an eye on grip in the braking zones — keep Intermediates ready.'
          : 'Got it mate, let me know when the crossover hits!',
        tag: 'WEATHER',
        urgent: true,
      };
    }

    if (kind === 'SC_DEPLOYED') {
      const rec = ctx?.pitRecommendedCompound;
      const engineerLine = ctx?.hasFreePitWindow
        ? `Safety Car deployed! We have a free pit window${rec ? ` for ${rec}` : ''} — confirm if we box.`
        : `Safety Car deployed, ${d.code}. Stay positive to the delta and keep tyres warm.`;
      const driverLine = ctx?.hasFreePitWindow
        ? 'Copy! Tell me now if we’re pitting under the Safety Car.'
        : 'Understood, holding the pack delta and managing temps.';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'SAFETY CAR',
        urgent: true,
      };
    }

    if (kind === 'VSC_DEPLOYED') {
      const rec = ctx?.pitRecommendedCompound;
      const engineerLine = ctx?.hasFreePitWindow
        ? `Virtual Safety Car! Cheap pit stop window open${rec ? ` for ${rec}` : ''} — call it if you want in.`
        : `VSC deployed, ${d.code}. Stick to the delta and watch the dash.`;
      const driverLine = ctx?.hasFreePitWindow
        ? 'Copy, ready to dive in if you make the call!'
        : 'Copy, staying right on the VSC delta.';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'VSC DEPLOYED',
        urgent: true,
      };
    }

    if (kind === 'PIT_SLOW_STOP') {
      // Emotion penalty is already applied by onPitComplete in main.ts — do not double-deduct here.
      const stopSec = (extra?.tyreChangeSec ?? extra?.pitSec ?? 4.2).toFixed(1);
      const engineerLine = `Sorry ${d.code}, slow stop — ${stopSec}s, wheel-gun delay on the swap. Push on the out-lap.`;
      const driverLine =
        angry || temperament === 'FIERY'
          ? 'Unbelievable! We just threw away track position in the pits!'
          : highComm
            ? 'Copy, these things happen. Heads down and I’ll recover what I can.'
            : 'Ah, tough one mate — I’ll push to make it back on track.';
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine,
        driverMood: d.emotion.mood,
        driverLine,
        tag: 'SLOW STOP',
        urgent: true,
      };
    }

    if (kind === 'FINISH_RESULT') {
      const pos = extra?.pos ?? d.position;
      const isSprint = Boolean(extra?.isSprint ?? ctx?.isSprint);
      if (extra?.isDnf || d.dnf) {
        return {
          ...baseMeta,
          engineerName: eng,
          engineerLine: `${d.code}, are you okay? Stop safely — we have to retire the car.`,
          driverMood: d.emotion.mood,
          driverLine: 'Yeah, I’m okay… gutting way to end it. Sorry everyone.',
          tag: 'DNF',
          urgent: true,
        };
      }
      if (pos === 1) {
        return {
          ...baseMeta,
          engineerName: eng,
          engineerLine: `Chequered flag, ${d.code}! P1 at ${circuitName} — what a drive, mega job!`,
          driverMood: d.emotion.mood,
          driverLine: pick([
            `YES!! We won ${circuitName}! Thank you so much team, unbelievable car!`,
            `GET IN! P1 — mega strategy everyone, what a result!`,
          ]),
          tag: isSprint ? 'SPRINT WIN!' : 'RACE WINNER!',
          urgent: true,
        };
      }
      if (pos <= 3) {
        return {
          ...baseMeta,
          engineerName: eng,
          engineerLine: `Chequered flag, P${pos} at ${circuitName}! On the podium — brilliant job.`,
          driverMood: d.emotion.mood,
          driverLine: `YES! P${pos} podium! Great work on the pit wall today, thank you team.`,
          tag: `P${pos} PODIUM`,
          urgent: true,
        };
      }
      if (pos <= (isSprint ? 8 : 10)) {
        return {
          ...baseMeta,
          engineerName: eng,
          engineerLine: `Chequered flag, P${pos} at ${circuitName}. Solid points in the bag.`,
          driverMood: d.emotion.mood,
          driverLine: `Copy, P${pos} — good points today, we’ll build on this.`,
          tag: `P${pos} POINTS`,
          urgent: false,
        };
      }
      return {
        ...baseMeta,
        engineerName: eng,
        engineerLine: `Chequered flag, P${pos} at ${circuitName}. Tough one today — we’ll regroup.`,
        driverMood: d.emotion.mood,
        driverLine: `Copy. Lots to analyse after that one, thanks to the crew.`,
        tag: `P${pos} FINISH`,
        urgent: false,
      };
    }

    // OVERTAKE_DONE (only fires rarely for big moves, never every single lap!)
    adjustDriverEmotion(d, 6);
    const driverLine =
      mood === 'PUMPED' || temperament === 'FIERY'
        ? pick([
            `YES! Up to P${extra?.pos ?? d.position}! That move was mega!`,
            `Boom! P${extra?.pos ?? d.position} — clean pass, head down now!`,
          ])
        : `Nice and clean, up to P${extra?.pos ?? d.position}. Focusing forward.`;
    return {
      ...baseMeta,
      engineerName: eng,
      engineerLine: null,
      driverMood: d.emotion.mood,
      driverLine,
      tag: `P${extra?.pos ?? d.position} ▲`,
      urgent: false,
    };
  }

  /**
   * Evaluates a Team Principal's Driver Swap order between two teammates.
   * High-ego star drivers (e.g. 4x WDC Verstappen) will naturally REFUSE if they feel
   * faster or are fighting for P1, but WILL reluctantly yield if their tyres/pace are clearly worse!
   */
  function evaluateDriverSwapOrder(
    lead: DriverState,
    trailer: DriverState,
    lap: number,
    totalLaps: number,
    ctx?: RadioContext,
  ): SwapOrderOutcome {
    const now = getNow();
    lastGlobalSpontaneousMs = now;
    if (ctx?.simTimeSec !== undefined) lastGlobalSpontaneousSimSec = ctx.simTimeSec;
    lastCommandByDriverMs.set(lead.id, now);
    lastCommandByDriverMs.set(trailer.id, now);

    const eng = getEng(lead.code);
    const leadMeta = {
      driverId: lead.id,
      driverCode: lead.code,
      driverSurname: getSurname(lead.code),
      driverNumber: lead.number,
      teamName: getTeam(lead.teamShort),
      driverColor: lead.teamColor,
    };
    const cmpdSpeed: Record<string, number> = { SOFT: 2, MEDIUM: 1, HARD: 0, INTER: 1, WET: 0 };
    const tyreLifeEdge = (trailer.tyreLife - lead.tyreLife) / 40;
    const cmpdEdge = (cmpdSpeed[trailer.tyre] - cmpdSpeed[lead.tyre]) * 0.14;
    const damageEdge = lead.damage.frontWing < 75 ? 0.45 : 0;
    const leadClearlySlower = tyreLifeEdge + cmpdEdge + damageEdge > 0.28 || lead.tyreLife < 32;

    const egoResist = lead.character.ego * 0.56 + (lead.character.isStar ? 0.24 : 0);
    const tempBonus =
      lead.character.temperament === 'TEAM_PLAYER'
        ? 0.3
        : lead.character.temperament === 'CALCULATED'
          ? 0.14
          : lead.character.temperament === 'ICEMAN'
            ? 0.08
            : -0.14;
    const moodMod =
      lead.emotion.mood === 'FURIOUS'
        ? -0.42
        : lead.emotion.mood === 'FRUSTRATED'
          ? -0.22
          : lead.emotion.mood === 'PUMPED' || lead.emotion.mood === 'FOCUSED'
            ? 0.12
            : 0.04;
    const stakesResist = lead.position === 1 ? -0.32 : lead.position <= 3 && totalLaps - lap < 12 ? -0.18 : 0.06;

    const complianceScore =
      0.48 + tyreLifeEdge * 0.55 + cmpdEdge + damageEdge + tempBonus + moodMod + stakesResist - egoResist;

    const engineerLine = `${getSurname(lead.code)}, ${getSurname(trailer.code)} is on a faster strategy behind — swap positions this lap.`;

    if (complianceScore < 0.08) {
      adjustDriverEmotion(lead, -12);
      const driverLine = lead.character.isStar
        ? pick([
            `NO! Don't ask me that again! I told you already, I’m not moving over for ${trailer.code}!`,
            `Forget it! I’m faster on track and fighting for P${lead.position} — I’m staying ahead!`,
          ])
        : `Negative! I have the pace here, I’m not giving up P${lead.position} right now!`;
      return {
        accepted: false,
        reluctant: false,
        emotionDelta: -12,
        exchange: {
          ...leadMeta,
          engineerName: eng,
          engineerLine,
          driverMood: lead.emotion.mood,
          driverLine,
          tag: 'SWAP REFUSED',
          urgent: true,
        },
      };
    }

    const reluctant = complianceScore < 0.36 || (lead.character.isStar && !leadClearlySlower);
    const emoDelta = reluctant ? -7 : leadClearlySlower ? -1 : -3;
    adjustDriverEmotion(lead, emoDelta);
    adjustDriverEmotion(trailer, 6);

    const driverLine = reluctant
      ? leadClearlySlower
        ? `Fine... my tyres are gone anyway. Letting ${trailer.code} through on exit, don't hold me up later!`
        : `Alright, I’ll let ${trailer.code} past on the straight — ONLY if he pulls away cleanly!`
      : `Copy ${eng.split(' ')[0]}, letting ${trailer.code} through on the next straight. Team first.`;

    return {
      accepted: true,
      reluctant,
      emotionDelta: emoDelta,
      exchange: {
        ...leadMeta,
        engineerName: eng,
        engineerLine,
        driverMood: lead.emotion.mood,
        driverLine,
        tag: reluctant ? 'RELUCTANT SWAP' : 'SWAP CONFIRMED',
        urgent: reluctant,
      },
    };
  }

  return {
    reset,
    handleCommand,
    maybeEmitSpontaneous,
    evaluateDriverSwapOrder,
  };
}
