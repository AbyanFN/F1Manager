import {
  computeEmotionMood,
  type DriverEmotionMood,
  type DriverState,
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
  | 'WING_DAMAGE'
  | 'STUCK_DIRTY_AIR'
  | 'OVERTAKE_DONE'
  | 'RAIN_INCOMING';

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

export function setActiveEngineers(engByCode: Record<string, ActiveEngineerInfo>) {
  activeEngineers = { ...engByCode };
}

export function setDriverSurnames(map: Record<string, string>) {
  driverSurnames = { ...map };
}

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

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
export function createTeamRadioSystem() {
  let lastGlobalSpontaneousMs = 0;
  const lastCommandByDriverMs = new Map<number, number>();
  const lastIssueMs = new Map<string, number>();

  function getEng(code: string) {
    return activeEngineers[code]?.callsign ?? ENGINEER_BY_DRIVER[code] ?? 'RACE ENG';
  }

  function getSurname(code: string) {
    return driverSurnames?.[code] ?? SURNAME_BY_CODE[code] ?? code;
  }

  function reset() {
    lastGlobalSpontaneousMs = 0;
    lastCommandByDriverMs.clear();
    lastIssueMs.clear();
  }

  /** Direct 2-way response when the Team Principal changes a tactic or calls Box. */
  function handleCommand(d: DriverState, kind: RadioCommandKind): RadioExchange | null {
    const now = performance.now();
    // Per-driver cooldown (2.8s) so switching between VER and NOR ALWAYS plays the exact driver you clicked!
    if (now - (lastCommandByDriverMs.get(d.id) ?? 0) < 2800) return null;
    lastCommandByDriverMs.set(d.id, now);
    lastGlobalSpontaneousMs = now;

    const eng = getEng(d.code);
    const { temperament, commSkill, isStar } = d.character;
    const mood = d.emotion.mood;
    const angry = mood === 'FURIOUS' || mood === 'FRUSTRATED';
    const highComm = commSkill >= 0.78;

    let engineerLine = '';
    let driverLine = '';
    let tag = 'TEAM RADIO';
    let urgent = false;

    switch (kind) {
      case 'OVERTAKE_HIGH':
        tag = 'ATTACK ORDER';
        engineerLine = `${d.code}, you're free to push — go get the car ahead.`;
        if (angry && temperament === 'FIERY') {
          driverLine = pick([
            'About time! Been stuck behind him forever, watch this!',
            'Finally! Give me full battery, I’m sending it!',
          ]);
          urgent = true;
        } else if (highComm) {
          driverLine = pick([
            'Copy, battery is ready. Setting up the exit into Turn 1.',
            'Understood mate, I’ll do it cleanly on the next straight.',
          ]);
        } else {
          driverLine = pick([
            'Ok mate, I’ll do it! Going for the gap now.',
            'Copy that, elbows out — let’s pass him!',
          ]);
        }
        break;

      case 'OVERTAKE_LOW':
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
        break;

      case 'PACE_PUSH':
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
        break;

      case 'PACE_CONSERVE':
        tag = 'TYRE SAVE';
        engineerLine = `${d.code}, lift and coast slightly — look after the rear tyres.`;
        if (angry && temperament === 'FIERY') {
          driverLine = 'Yeah yeah, I’m managing them! Just tell me when we’re actually racing.';
          urgent = true;
        } else if (highComm) {
          driverLine = 'Copy, managing rear carcass temp through Turn 10 and Turn 13.';
        } else {
          driverLine = 'Ok mate, cooling the tyres down a bit.';
        }
        break;

      case 'DEFEND_ON':
        tag = 'DEFEND';
        engineerLine = `${d.code}, defend your position — cover the inside line.`;
        driverLine =
          angry || isStar
            ? 'Copy, nobody is getting past me cleanly today.'
            : 'Understood, placing the car smart into the braking zones.';
        break;

      case 'DEFEND_OFF':
        tag = 'NO DEFEND';
        engineerLine = `${d.code}, don't fight him hard — preserve our race time.`;
        driverLine =
          isStar && angry
            ? 'I hate giving up track position... fine, focus on our strategy.'
            : 'Copy, not losing time battling him.';
        break;

      case 'HOLD_ON':
        tag = 'HOLD POS';
        engineerLine = `${d.code}, hold position behind your teammate — bring both cars home.`;
        if (isStar && (angry || d.character.ego > 0.85)) {
          driverLine = 'Tell him to pick up the pace then! I’m right on his gearbox!';
          urgent = true;
          adjustDriverEmotion(d, -5);
        } else {
          driverLine = 'Copy, holding station cleanly behind him.';
        }
        break;

      case 'BOX_CALL':
        tag = 'BOX BOX';
        engineerLine = `${d.code}, box this lap — box, box for ${d.pendingPitCompound}.`;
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
      teamName: d.teamShort === 'APX' ? 'APEX GP' : d.teamShort,
      driverColor: d.teamColor,
      driverMood: d.emotion.mood,
      driverLine,
      tag,
      urgent,
    };
  }

  /**
   * Spontaneous event-driven radio (driver complains about worn tyres/slipping/damage
   * and demands an early pit stop, or celebrates a huge overtake). Strictly throttled!
   */
  function maybeEmitSpontaneous(
    d: DriverState,
    kind: RadioSpontaneousKind,
    extra?: { weather?: WeatherCondition; lapsToRain?: number | null; pos?: number },
  ): RadioExchange | null {
    const now = performance.now();
    // Global calm silence window: at least 26 seconds between spontaneous radio calls!
    if (now - lastGlobalSpontaneousMs < 26000) return null;
    const key = `${d.id}:${kind}`;
    const minPerIssue = kind === 'OVERTAKE_DONE' ? 42000 : 55000;
    if (now - (lastIssueMs.get(key) ?? 0) < minPerIssue) return null;

    lastGlobalSpontaneousMs = now;
    lastIssueMs.set(key, now);

    const eng = getEng(d.code);
    const { temperament, commSkill } = d.character;
    const mood = d.emotion.mood;
    const angry = mood === 'FURIOUS' || mood === 'FRUSTRATED';
    const highComm = commSkill >= 0.78;
    const baseMeta = {
      driverId: d.id,
      driverCode: d.code,
      driverSurname: getSurname(d.code),
      driverNumber: d.number,
      teamName: d.teamShort === 'APX' ? 'APEX GP' : d.teamShort,
      driverColor: d.teamColor,
    };

    if (kind === 'TYRE_CLIFF') {
      adjustDriverEmotion(d, -5);
      const driverLine =
        angry || temperament === 'FIERY'
          ? pick([
              'Mate, these tyres are DEAD! I’m sliding every corner — box me early NOW!',
              'Zero rear grip out of Turn 10! We need to pit BEFORE we lose places!',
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
      const driverLine =
        temperament === 'FIERY' || angry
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
        engineerLine: `Radar shows rain hitting Sakhir in ~${extra?.lapsToRain ?? 2} lap(s).`,
        driverMood: d.emotion.mood,
        driverLine: highComm
          ? 'Copy, keeping an eye on Turn 1 grip — keep Intermediates ready.'
          : 'Got it mate, let me know when the crossover hits!',
        tag: 'WEATHER',
        urgent: true,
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
  ): SwapOrderOutcome {
    const now = performance.now();
    lastGlobalSpontaneousMs = now;
    lastCommandByDriverMs.set(lead.id, now);
    lastCommandByDriverMs.set(trailer.id, now);

    const eng = getEng(lead.code);
    const leadMeta = {
      driverId: lead.id,
      driverCode: lead.code,
      driverSurname: getSurname(lead.code),
      driverNumber: lead.number,
      teamName: lead.teamShort === 'APX' ? 'APEX GP' : lead.teamShort,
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
