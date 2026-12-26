import { computeGearAndRpm, type ErsMode, type SpeedMultiplier } from '../types';

export type FlagAlertKind = 'SC' | 'VSC' | 'RED' | 'CALLOUT' | 'GREEN';

export interface AudioMixerSettings {
  engineVol: number;
  sfxVol: number;
  voiceVol: number;
}

export const AUDIO_MIXER_STORAGE_KEY = 'f1m_audio_mixer_v1';
export const DEFAULT_AUDIO_MIXER: Readonly<AudioMixerSettings> = {
  engineVol: 80,
  sfxVol: 85,
  voiceVol: 90,
};

function clampInt(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function sanitizeMixer(input: Partial<AudioMixerSettings> | null | undefined, base: AudioMixerSettings): AudioMixerSettings {
  return {
    engineVol: clampInt(input?.engineVol, base.engineVol),
    sfxVol: clampInt(input?.sfxVol, base.sfxVol),
    voiceVol: clampInt(input?.voiceVol, base.voiceVol),
  };
}

export function loadAudioMixer(): AudioMixerSettings {
  const fallback: AudioMixerSettings = { ...DEFAULT_AUDIO_MIXER };
  try {
    const raw = window.localStorage.getItem(AUDIO_MIXER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AudioMixerSettings> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return sanitizeMixer(parsed, fallback);
  } catch {
    return fallback;
  }
}

export function saveAudioMixer(mixer: AudioMixerSettings): void {
  try {
    const clean = sanitizeMixer(mixer, DEFAULT_AUDIO_MIXER);
    window.localStorage.setItem(AUDIO_MIXER_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
}

export interface F1AudioDebugState {
  enabled: boolean;
  ctxState: string;
  activeOneShots: number;
  mixer: AudioMixerSettings;
  speedMult: SpeedMultiplier;
}

export interface F1AudioController {
  isEnabled: () => boolean;
  setEnabled: (on: boolean) => void;
  silenceEngine: () => void;
  toggle: () => boolean;
  playRadioBeep: (urgent?: boolean) => void;
  radioContext: () => AudioContext | null;
  voiceGainNode: () => GainNode | null;
  getVoiceVolume: () => number;
  getMixer: () => AudioMixerSettings;
  setMixer: (partial: Partial<AudioMixerSettings>) => AudioMixerSettings;
  setPageHidden: (hidden: boolean) => void;
  playStartLightBeep: (index: number) => void;
  playLightsOutTone: () => void;
  playPitWheelGun: (slowStop?: boolean) => void;
  updateSurfaceSfx: (onKerb: boolean | number, lockupIntensity: number, waterDepthMm: number) => void;
  playFlagAlert: (kind: FlagAlertKind) => void;
  playCrowdCheer: () => void;
  getDebugState: () => F1AudioDebugState;
  update: (
    speedKmh: number,
    accelMs2: number,
    ersMode: ErsMode,
    inPreStart: boolean,
    speedMult: SpeedMultiplier,
    inPaddock: boolean,
  ) => void;
  dispose: () => void;
}

function makeDistortionCurve(amount: number) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function buildWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function buildPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Paul Kellet refined pink noise filter
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = sample;
    sumSq += sample * sample;
  }
  const rms = Math.sqrt(sumSq / len) || 1;
  const scale = 0.35 / rms;
  for (let i = 0; i < len; i++) {
    data[i] = Math.max(-0.98, Math.min(0.98, data[i] * scale));
  }
  return buf;
}

const MAX_ONE_SHOTS = 14;

/**
 * Procedural Web Audio 2026 1.6L V6 Turbo-Hybrid Synthesizer + Race & Pitwall SFX Suite.
 * 100% Web Audio API procedural synthesis, zero external audio assets, 3-channel mixer.
 */
export function createF1Audio(): F1AudioController {
  let ctx: AudioContext | null = null;
  let enabled = false;
  let mixer: AudioMixerSettings = loadAudioMixer();
  let pageHidden = typeof document !== 'undefined' ? document.hidden : false;

  // Master limiter + 3 channel buses
  let limiterNode: DynamicsCompressorNode | null = null;
  let engineBusGain: GainNode | null = null;
  let sfxBusGain: GainNode | null = null;
  let voiceBusGain: GainNode | null = null;

  // Engine graph
  let masterGain: GainNode | null = null;
  let engineGain: GainNode | null = null;
  let filterNode: BiquadFilterNode | null = null;
  let oscMain: OscillatorNode | null = null;
  let oscHarm: OscillatorNode | null = null;
  let oscSub: OscillatorNode | null = null;
  let oscTurbo: OscillatorNode | null = null;
  let turboGain: GainNode | null = null;

  // Pre-baked reusable noise buffers
  let crackleBuffer: AudioBuffer | null = null;
  let whiteNoiseBuffer: AudioBuffer | null = null;
  let pinkNoiseBuffer: AudioBuffer | null = null;

  // Persistent continuous surface & weather nodes (zero GC per frame)
  let kerbSrc: AudioBufferSourceNode | null = null;
  let kerbBpFilter: BiquadFilterNode | null = null;
  let kerbOsc: OscillatorNode | null = null;
  let kerbSubGain: GainNode | null = null;
  let kerbGain: GainNode | null = null;

  let screechSrc: AudioBufferSourceNode | null = null;
  let screechBpFilter: BiquadFilterNode | null = null;
  let screechOsc: OscillatorNode | null = null;
  let screechToneGain: GainNode | null = null;
  let screechGain: GainNode | null = null;

  let rainSrc: AudioBufferSourceNode | null = null;
  let rainHpFilter: BiquadFilterNode | null = null;
  let rainLpFilter: BiquadFilterNode | null = null;
  let rainGain: GainNode | null = null;

  // Engine & SFX runtime state (scalars only)
  let prevGear = 0;
  let blipOffsetRpm = 0;
  let blipTimer = 0;
  let cutTimer = 0;
  let lastUpdateMs = performance.now();
  let surfaceLastMs = performance.now();
  let thunderCooldownSec = 14 + Math.random() * 16;

  let lastSpeedMult: SpeedMultiplier = 1;
  let lastInPaddock = false;
  let lastSpeedKmh = 0;

  let activeOneShots = 0;
  let lastCheerMs = -10000;
  const lastFlagAlertMs: Record<FlagAlertKind, number> = {
    SC: -1000,
    VSC: -1000,
    RED: -1000,
    CALLOUT: -1000,
    GREEN: -1000,
  };

  function applyBusVolumes(immediate = false) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const eng = mixer.engineVol / 100;
    const sfx = mixer.sfxVol / 100;
    const voc = mixer.voiceVol / 100;
    if (engineBusGain) {
      if (immediate) engineBusGain.gain.setValueAtTime(eng, t);
      else engineBusGain.gain.setTargetAtTime(eng, t, 0.02);
    }
    if (sfxBusGain) {
      if (immediate) sfxBusGain.gain.setValueAtTime(sfx, t);
      else sfxBusGain.gain.setTargetAtTime(sfx, t, 0.02);
    }
    if (voiceBusGain) {
      if (immediate) voiceBusGain.gain.setValueAtTime(voc, t);
      else voiceBusGain.gain.setTargetAtTime(voc, t, 0.02);
    }
  }

  function trackOneShot(src: AudioScheduledSourceNode, nodesToDisconnect: AudioNode[]) {
    activeOneShots++;
    src.onended = () => {
      activeOneShots = Math.max(0, activeOneShots - 1);
      for (let i = 0; i < nodesToDisconnect.length; i++) {
        try {
          nodesToDisconnect[i].disconnect();
        } catch {
          // Node may already be disconnected during dispose.
        }
      }
    };
  }

  function initGraph() {
    if (ctx || pageHidden) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      ctx = new AudioCtx();

      // Master safety limiter prevents clipping across simultaneous engine + SFX + voice
      limiterNode = ctx.createDynamicsCompressor();
      limiterNode.threshold.value = -3;
      limiterNode.knee.value = 6;
      limiterNode.ratio.value = 8;
      limiterNode.attack.value = 0.003;
      limiterNode.release.value = 0.08;
      limiterNode.connect(ctx.destination);

      // 3-channel mixer buses
      engineBusGain = ctx.createGain();
      sfxBusGain = ctx.createGain();
      voiceBusGain = ctx.createGain();
      engineBusGain.connect(limiterNode);
      sfxBusGain.connect(limiterNode);
      voiceBusGain.connect(limiterNode);
      applyBusVolumes(true);

      // Engine sub-master
      masterGain = ctx.createGain();
      masterGain.gain.value = 0;
      masterGain.connect(engineBusGain);

      engineGain = ctx.createGain();
      engineGain.gain.value = 1;

      filterNode = ctx.createBiquadFilter();
      filterNode.type = 'lowpass';
      filterNode.frequency.value = 900;
      filterNode.Q.value = 2.4;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(18);
      shaper.oversample = '2x';

      engineGain.connect(shaper);
      shaper.connect(filterNode);
      filterNode.connect(masterGain);

      // Primary V6 firing frequency (RPM / 20 -> 225..630 Hz)
      oscMain = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      const gMain = ctx.createGain();
      gMain.gain.value = 0.42;
      oscMain.connect(gMain).connect(engineGain);

      // Exhaust 2nd harmonic
      oscHarm = ctx.createOscillator();
      oscHarm.type = 'triangle';
      const gHarm = ctx.createGain();
      gHarm.gain.value = 0.28;
      oscHarm.connect(gHarm).connect(engineGain);

      // Sub-octave V6 rumble
      oscSub = ctx.createOscillator();
      oscSub.type = 'sine';
      const gSub = ctx.createGain();
      gSub.gain.value = 0.35;
      oscSub.connect(gSub).connect(engineGain);

      // Turbo & MGU-K electric whine
      oscTurbo = ctx.createOscillator();
      oscTurbo.type = 'sine';
      turboGain = ctx.createGain();
      turboGain.gain.value = 0.04;
      oscTurbo.connect(turboGain).connect(masterGain);

      oscMain.start();
      oscHarm.start();
      oscSub.start();
      oscTurbo.start();

      // Precompute reusable noise buffers once
      const bufLen = Math.floor(ctx.sampleRate * 0.075);
      crackleBuffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = crackleBuffer.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
      }
      whiteNoiseBuffer = buildWhiteNoiseBuffer(ctx, 2.0);
      pinkNoiseBuffer = buildPinkNoiseBuffer(ctx, 3.0);

      // Persistent Kerb Rumble loop
      kerbGain = ctx.createGain();
      kerbGain.gain.value = 0;
      kerbGain.connect(sfxBusGain);

      kerbBpFilter = ctx.createBiquadFilter();
      kerbBpFilter.type = 'bandpass';
      kerbBpFilter.frequency.value = 115;
      kerbBpFilter.Q.value = 3.0;
      kerbBpFilter.connect(kerbGain);

      kerbSrc = ctx.createBufferSource();
      kerbSrc.buffer = whiteNoiseBuffer;
      kerbSrc.loop = true;
      kerbSrc.connect(kerbBpFilter);
      kerbSrc.start();

      kerbOsc = ctx.createOscillator();
      kerbOsc.type = 'sawtooth';
      kerbOsc.frequency.value = 34;
      kerbSubGain = ctx.createGain();
      kerbSubGain.gain.value = 0.32;
      kerbOsc.connect(kerbSubGain).connect(kerbGain);
      kerbOsc.start();

      // Persistent Tyre Lockup / Spin Screech loop
      screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      screechGain.connect(sfxBusGain);

      screechBpFilter = ctx.createBiquadFilter();
      screechBpFilter.type = 'bandpass';
      screechBpFilter.frequency.value = 1650;
      screechBpFilter.Q.value = 7.5;
      screechBpFilter.connect(screechGain);

      screechSrc = ctx.createBufferSource();
      screechSrc.buffer = whiteNoiseBuffer;
      screechSrc.loop = true;
      screechSrc.connect(screechBpFilter);
      screechSrc.start();

      screechOsc = ctx.createOscillator();
      screechOsc.type = 'triangle';
      screechOsc.frequency.value = 1720;
      screechToneGain = ctx.createGain();
      screechToneGain.gain.value = 0.18;
      screechOsc.connect(screechToneGain).connect(screechGain);
      screechOsc.start();

      // Persistent Rain / Spray Ambience loop
      rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainGain.connect(sfxBusGain);

      rainHpFilter = ctx.createBiquadFilter();
      rainHpFilter.type = 'highpass';
      rainHpFilter.frequency.value = 320;

      rainLpFilter = ctx.createBiquadFilter();
      rainLpFilter.type = 'lowpass';
      rainLpFilter.frequency.value = 2400;

      rainSrc = ctx.createBufferSource();
      rainSrc.buffer = pinkNoiseBuffer;
      rainSrc.loop = true;
      rainSrc.connect(rainHpFilter);
      rainHpFilter.connect(rainLpFilter);
      rainLpFilter.connect(rainGain);
      rainSrc.start();
    } catch {
      ctx = null;
    }
  }

  function ensureActiveSfxContext(): AudioContext | null {
    if (!enabled || pageHidden || mixer.sfxVol <= 0) return null;
    initGraph();
    if (!ctx || !sfxBusGain) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policy may temporarily block resume until a gesture.
      });
    }
    return ctx;
  }

  function triggerDownshiftBark() {
    if (!ctx || !masterGain || !crackleBuffer || activeOneShots >= MAX_ONE_SHOTS) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = crackleBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
    src.connect(bp).connect(g).connect(masterGain);
    trackOneShot(src, [src, bp, g]);
    src.start(t0);
    src.stop(t0 + 0.078);
  }

  function triggerDistantThunder(audioCtx: AudioContext) {
    if (!sfxBusGain || !pinkNoiseBuffer || activeOneShots >= MAX_ONE_SHOTS) return;
    const t0 = audioCtx.currentTime;
    const src = audioCtx.createBufferSource();
    src.buffer = pinkNoiseBuffer;
    src.loop = true;
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(110, t0);
    lp.frequency.exponentialRampToValueAtTime(62, t0 + 2.5);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.15, t0 + 0.35);
    g.gain.exponentialRampToValueAtTime(0.04, t0 + 1.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.6);
    src.connect(lp).connect(g).connect(sfxBusGain);
    trackOneShot(src, [src, lp, g]);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + 2.65);
  }

  function scheduleTone(
    audioCtx: AudioContext,
    dest: AudioNode,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number | null,
    startAt: number,
    durationSec: number,
    peakGain: number,
    attackSec = 0.008,
    releaseSec = 0.035,
  ) {
    if (activeOneShots >= MAX_ONE_SHOTS) return;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startAt);
    if (freqEnd !== null && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startAt + durationSec);
    }
    const endAt = startAt + durationSec;
    const holdEnd = Math.max(startAt + attackSec, endAt - releaseSec);
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(peakGain, startAt + attackSec);
    g.gain.setValueAtTime(peakGain, holdEnd);
    g.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.connect(g).connect(dest);
    trackOneShot(osc, [osc, g]);
    osc.start(startAt);
    osc.stop(endAt + 0.015);
  }

  function scheduleWheelGunBurst(
    audioCtx: AudioContext,
    dest: AudioNode,
    startAt: number,
    durSec: number,
    baseHz: number,
    endHz: number,
    gainScale: number,
  ) {
    if (!whiteNoiseBuffer || activeOneShots >= MAX_ONE_SHOTS - 1) return;
    const endAt = startAt + durSec;

    // Pneumatic motor zip
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseHz, startAt);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), endAt);
    const oscBp = audioCtx.createBiquadFilter();
    oscBp.type = 'bandpass';
    oscBp.frequency.setValueAtTime(baseHz * 2.2, startAt);
    oscBp.Q.value = 1.8;
    const og = audioCtx.createGain();
    og.gain.setValueAtTime(0.0001, startAt);
    og.gain.linearRampToValueAtTime(0.11 * gainScale, startAt + 0.012);
    og.gain.setValueAtTime(0.095 * gainScale, Math.max(startAt + 0.02, endAt - 0.03));
    og.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.connect(oscBp).connect(og).connect(dest);
    trackOneShot(osc, [osc, oscBp, og]);
    osc.start(startAt);
    osc.stop(endAt + 0.015);

    // High-pressure air exhaust hiss
    const noise = audioCtx.createBufferSource();
    noise.buffer = whiteNoiseBuffer;
    const nbp = audioCtx.createBiquadFilter();
    nbp.type = 'bandpass';
    nbp.frequency.setValueAtTime(2400, startAt);
    nbp.Q.value = 2.5;
    const ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0.0001, startAt);
    ng.gain.linearRampToValueAtTime(0.08 * gainScale, startAt + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.0001, endAt);
    noise.connect(nbp).connect(ng).connect(dest);
    trackOneShot(noise, [noise, nbp, ng]);
    noise.start(startAt, Math.random() * 0.8);
    noise.stop(endAt + 0.015);
  }

  function silenceEngine() {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (masterGain) masterGain.gain.setTargetAtTime(0, t, 0.04);
    if (kerbGain) kerbGain.gain.setTargetAtTime(0, t, 0.04);
    if (screechGain) screechGain.gain.setTargetAtTime(0, t, 0.04);
    if (rainGain) rainGain.gain.setTargetAtTime(0, t, 0.06);
  }

  function setPageHidden(hidden: boolean) {
    pageHidden = hidden;
    if (hidden) {
      silenceEngine();
      if (ctx && ctx.state === 'running') {
        void ctx.suspend().catch(() => {
          // Ignore suspend errors during page teardown.
        });
      }
    } else if (enabled && ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policy may wait for next gesture.
      });
    }
  }

  const onVisibilityChange = () => {
    setPageHidden(document.hidden);
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function setEnabled(on: boolean) {
    enabled = on;
    if (on) {
      if (!pageHidden) {
        initGraph();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
      }
    } else {
      silenceEngine();
    }
  }

  function setMixer(partial: Partial<AudioMixerSettings>): AudioMixerSettings {
    mixer = sanitizeMixer(partial, mixer);
    saveAudioMixer(mixer);
    applyBusVolumes(false);
    if (mixer.engineVol <= 0 && masterGain && ctx) {
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    }
    if (mixer.sfxVol <= 0 && ctx) {
      const t = ctx.currentTime;
      if (kerbGain) kerbGain.gain.setTargetAtTime(0, t, 0.02);
      if (screechGain) screechGain.gain.setTargetAtTime(0, t, 0.02);
      if (rainGain) rainGain.gain.setTargetAtTime(0, t, 0.02);
    }
    return { ...mixer };
  }

  return {
    isEnabled: () => enabled,
    setEnabled,
    silenceEngine,
    toggle() {
      setEnabled(!enabled);
      return enabled;
    },
    radioContext: () => (enabled && !pageHidden ? ctx : null),
    voiceGainNode: () => (enabled && !pageHidden ? voiceBusGain : null),
    getVoiceVolume: () => mixer.voiceVol / 100,
    getMixer: () => ({ ...mixer }),
    setMixer,
    setPageHidden,
    getDebugState: () => ({
      enabled,
      ctxState: ctx ? ctx.state : 'none',
      activeOneShots,
      mixer: { ...mixer },
      speedMult: lastSpeedMult,
    }),

    playRadioBeep(urgent = false) {
      const audioCtx = ensureActiveSfxContext();
      if (!audioCtx || !sfxBusGain || activeOneShots >= MAX_ONE_SHOTS) return;
      const t0 = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(urgent ? 1480 : 1240, t0);
      osc.frequency.setValueAtTime(urgent ? 1980 : 1660, t0 + 0.048);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.085, t0 + 0.01);
      g.gain.setValueAtTime(0.085, t0 + 0.088);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.125);
      osc.connect(g).connect(sfxBusGain);
      trackOneShot(osc, [osc, g]);
      osc.start(t0);
      osc.stop(t0 + 0.13);
    },

    playStartLightBeep(index: number) {
      const audioCtx = ensureActiveSfxContext();
      if (!audioCtx || !sfxBusGain) return;
      const idx = Math.max(1, Math.min(5, Math.round(index)));
      const freq = 440 + (idx - 1) * 4;
      scheduleTone(audioCtx, sfxBusGain, 'sine', freq, freq, audioCtx.currentTime, 0.13, 0.18, 0.006, 0.03);
    },

    playLightsOutTone() {
      const audioCtx = ensureActiveSfxContext();
      if (!audioCtx || !sfxBusGain) return;
      const t0 = audioCtx.currentTime;
      scheduleTone(audioCtx, sfxBusGain, 'sine', 880, 880, t0, 0.35, 0.18, 0.006, 0.09);
      scheduleTone(audioCtx, sfxBusGain, 'sine', 1320, 1320, t0, 0.3, 0.055, 0.008, 0.08);
    },

    playPitWheelGun(slowStop = false) {
      if (lastSpeedMult >= 15) return;
      const audioCtx = ensureActiveSfxContext();
      if (!audioCtx || !sfxBusGain) return;
      const t0 = audioCtx.currentTime;
      const scale = lastSpeedMult >= 8 ? 0.55 : 1.0;
      if (!slowStop) {
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.04, 0.17, 195, 290, scale);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.22, 0.18, 205, 305, scale);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.46, 0.18, 215, 315, scale);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.66, 0.20, 225, 330, scale);
      } else {
        // 3 clean tyres, then realistic cross-threaded wheel-gun jam & final tightening zip
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.04, 0.17, 195, 290, scale);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.22, 0.18, 205, 305, scale);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.45, 0.18, 215, 315, scale);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 0.78, 0.15, 135, 122, scale * 0.9);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 1.34, 0.16, 140, 126, scale * 0.95);
        scheduleWheelGunBurst(audioCtx, sfxBusGain, t0 + 1.82, 0.28, 165, 340, scale);
      }
    },

    updateSurfaceSfx(onKerb, lockupIntensity, waterDepthMm) {
      const now = performance.now();
      const dt = Math.min(0.15, Math.max(0, (now - surfaceLastMs) / 1000));
      surfaceLastMs = now;

      if (!ctx || !kerbGain || !screechGain || !rainGain || !kerbOsc || !screechBpFilter || !rainLpFilter) {
        return;
      }
      const t = ctx.currentTime;
      if (!enabled || pageHidden || lastSpeedMult === 0 || mixer.sfxVol <= 0) {
        kerbGain.gain.setTargetAtTime(0, t, 0.04);
        screechGain.gain.setTargetAtTime(0, t, 0.04);
        rainGain.gain.setTargetAtTime(0, t, 0.08);
        return;
      }

      const rainNorm = Math.max(0, Math.min(1, (waterDepthMm - 0.12) / 3.8));
      const rainSpeedScale =
        lastSpeedMult >= 30 ? 0.10 : lastSpeedMult >= 15 ? 0.22 : lastSpeedMult >= 8 ? 0.50 : 1.0;
      const rainPaddockScale = lastInPaddock ? 0.25 : 1.0;

      rainLpFilter.frequency.setTargetAtTime(1600 + rainNorm * 2800, t, 0.15);
      rainGain.gain.setTargetAtTime(rainNorm * 0.10 * rainSpeedScale * rainPaddockScale, t, 0.12);

      // Suppress repetitive kerb/screech SFX at high fast-forward or in paddock
      if (lastSpeedMult >= 15 || lastInPaddock) {
        kerbGain.gain.setTargetAtTime(0, t, 0.04);
        screechGain.gain.setTargetAtTime(0, t, 0.04);
        return;
      }

      const speedFactor = Math.max(0, Math.min(1, (lastSpeedKmh - 45) / 220));
      const kerbAmt = typeof onKerb === 'boolean' ? (onKerb ? 1 : 0) : Math.max(0, Math.min(1, onKerb));
      const kerbScale = lastSpeedMult >= 8 ? 0.45 : 1.0;
      kerbOsc.frequency.setTargetAtTime(28 + speedFactor * 18, t, 0.04);
      kerbGain.gain.setTargetAtTime(kerbAmt * speedFactor * 0.14 * kerbScale, t, 0.025);

      const screech = Math.max(0, Math.min(1, Number.isFinite(lockupIntensity) ? lockupIntensity : 0));
      const screechScale = lastSpeedMult >= 8 ? 0.40 : 1.0;
      screechBpFilter.frequency.setTargetAtTime(1380 + screech * 670, t, 0.03);
      screechGain.gain.setTargetAtTime(screech * 0.15 * screechScale, t, 0.025);

      // Rare distant soft thunder during heavy storm at normal speeds
      if (waterDepthMm >= 3.2 && lastSpeedMult <= 4) {
        thunderCooldownSec -= dt;
        if (thunderCooldownSec <= 0) {
          thunderCooldownSec = 16 + Math.random() * 20;
          triggerDistantThunder(ctx);
        }
      }
    },

    playFlagAlert(kind: FlagAlertKind) {
      const now = performance.now();
      if (now - lastFlagAlertMs[kind] < 250) return;
      const audioCtx = ensureActiveSfxContext();
      if (!audioCtx || !sfxBusGain) return;
      lastFlagAlertMs[kind] = now;
      const t0 = audioCtx.currentTime;
      const gScale = lastSpeedMult >= 15 ? 0.55 : 1.0;

      if (kind === 'SC') {
        scheduleTone(audioCtx, sfxBusGain, 'sine', 660, 660, t0, 0.11, 0.11 * gScale, 0.008, 0.03);
        scheduleTone(audioCtx, sfxBusGain, 'sine', 880, 880, t0 + 0.13, 0.16, 0.12 * gScale, 0.008, 0.04);
      } else if (kind === 'VSC') {
        scheduleTone(audioCtx, sfxBusGain, 'triangle', 740, 740, t0, 0.09, 0.10 * gScale, 0.006, 0.025);
        scheduleTone(audioCtx, sfxBusGain, 'triangle', 740, 740, t0 + 0.13, 0.11, 0.10 * gScale, 0.006, 0.03);
      } else if (kind === 'RED') {
        scheduleTone(audioCtx, sfxBusGain, 'triangle', 988, 988, t0, 0.10, 0.12 * gScale, 0.006, 0.025);
        scheduleTone(audioCtx, sfxBusGain, 'triangle', 784, 784, t0 + 0.12, 0.10, 0.12 * gScale, 0.006, 0.025);
        scheduleTone(audioCtx, sfxBusGain, 'triangle', 587, 587, t0 + 0.24, 0.19, 0.13 * gScale, 0.008, 0.05);
      } else if (kind === 'CALLOUT') {
        scheduleTone(audioCtx, sfxBusGain, 'sine', 1046, 1046, t0, 0.08, 0.08 * gScale, 0.006, 0.025);
        scheduleTone(audioCtx, sfxBusGain, 'sine', 1318, 1318, t0 + 0.085, 0.13, 0.085 * gScale, 0.006, 0.04);
      } else {
        scheduleTone(audioCtx, sfxBusGain, 'sine', 587, 587, t0, 0.09, 0.09 * gScale, 0.006, 0.025);
        scheduleTone(audioCtx, sfxBusGain, 'sine', 880, 880, t0 + 0.095, 0.15, 0.11 * gScale, 0.006, 0.045);
      }
    },

    playCrowdCheer() {
      const now = performance.now();
      if (now - lastCheerMs < 3500) return;
      const audioCtx = ensureActiveSfxContext();
      if (!audioCtx || !sfxBusGain || !pinkNoiseBuffer || activeOneShots >= MAX_ONE_SHOTS - 2) return;
      lastCheerMs = now;

      const t0 = audioCtx.currentTime;
      const dur = 3.2;

      const src = audioCtx.createBufferSource();
      src.buffer = pinkNoiseBuffer;
      src.loop = true;

      const f1 = audioCtx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(520, t0);
      f1.frequency.linearRampToValueAtTime(640, t0 + 1.1);
      f1.frequency.linearRampToValueAtTime(480, t0 + dur);
      f1.Q.value = 1.4;

      const f2 = audioCtx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1450, t0);
      f2.frequency.linearRampToValueAtTime(1750, t0 + 0.9);
      f2.frequency.linearRampToValueAtTime(1280, t0 + dur);
      f2.Q.value = 1.8;

      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.55);
      g.gain.setValueAtTime(0.145, t0 + 1.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(f1);
      src.connect(f2);
      f1.connect(g);
      f2.connect(g);
      g.connect(sfxBusGain);
      trackOneShot(src, [src, f1, f2, g]);
      src.start(t0, Math.random() * 1.2);
      src.stop(t0 + dur + 0.05);

      // Subtle celebratory shimmer
      scheduleTone(audioCtx, sfxBusGain, 'sine', 523.25, 523.25, t0 + 0.08, 1.4, 0.02, 0.25, 0.5);
      scheduleTone(audioCtx, sfxBusGain, 'sine', 783.99, 783.99, t0 + 0.14, 1.5, 0.018, 0.25, 0.55);
    },

    update(speedKmh, accelMs2, ersMode, inPreStart, speedMult, inPaddock) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastUpdateMs) / 1000);
      lastUpdateMs = now;

      lastSpeedMult = speedMult;
      lastInPaddock = inPaddock;
      lastSpeedKmh = speedKmh;

      if (
        !enabled ||
        pageHidden ||
        !ctx ||
        !masterGain ||
        !oscMain ||
        !oscHarm ||
        !oscSub ||
        !oscTurbo ||
        !turboGain ||
        !filterNode ||
        !engineGain
      ) {
        return;
      }

      if (speedMult === 0 || mixer.engineVol <= 0) {
        masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        return;
      }

      const { gear, rpm } = computeGearAndRpm(speedKmh, inPreStart);

      // Detect Upshift vs Downshift
      if (prevGear > 0 && gear > prevGear) {
        cutTimer = 0.045; // seamless-shift 45ms ignition cut dip
      } else if (prevGear > 0 && gear < prevGear) {
        blipTimer = 0.075;
        blipOffsetRpm = 1450; // ECU downshift throttle blip!
        if (!inPaddock && speedMult <= 4 && mixer.engineVol > 0) triggerDownshiftBark();
      }
      prevGear = gear;

      if (cutTimer > 0) cutTimer = Math.max(0, cutTimer - dt);
      if (blipTimer > 0) {
        blipTimer = Math.max(0, blipTimer - dt);
        blipOffsetRpm *= Math.exp(-dt * 18);
      } else {
        blipOffsetRpm = 0;
      }

      const preStartPulse = inPreStart ? Math.sin(now * 0.022) * 350 : 0;
      const effRpm = Math.min(13400, rpm + blipOffsetRpm + preStartPulse);
      const v6Freq = effRpm / 20;

      const t = ctx.currentTime;
      oscMain.frequency.setTargetAtTime(v6Freq, t, 0.02);
      oscHarm.frequency.setTargetAtTime(v6Freq * 2.0, t, 0.02);
      oscSub.frequency.setTargetAtTime(v6Freq * 0.5, t, 0.02);

      // Turbo + 350kW MGU-K electric whine
      const ersWhine = ersMode === 'MOM' || ersMode === 'ATTACK' ? 1.25 : ersMode === 'HARVEST' ? 0.85 : 1.0;
      oscTurbo.frequency.setTargetAtTime((1650 + (effRpm / 13000) * 2400) * ersWhine, t, 0.03);
      turboGain.gain.setTargetAtTime(ersMode === 'HARVEST' ? 0.055 : 0.032, t, 0.05);

      // Throttle / braking lowpass resonance
      const onThrottle = accelMs2 > -0.5 || speedKmh > 200;
      const cutoff = (onThrottle ? 1400 : 750) + (effRpm / 13000) * 1900;
      filterNode.frequency.setTargetAtTime(cutoff, t, 0.03);

      // Seamless upshift ignition-cut dip
      engineGain.gain.setTargetAtTime(cutTimer > 0 ? 0.42 : 1.0, t, 0.008);

      // Volume attenuation for high speed-up or Pitwall room
      const baseVol = inPaddock ? 0.055 : speedMult >= 15 ? 0.055 : 0.16;
      masterGain.gain.setTargetAtTime(baseVol, t, 0.06);
    },

    dispose() {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (ctx) {
        try {
          oscMain?.stop();
          oscHarm?.stop();
          oscSub?.stop();
          oscTurbo?.stop();
          kerbSrc?.stop();
          kerbOsc?.stop();
          screechSrc?.stop();
          screechOsc?.stop();
          rainSrc?.stop();
        } catch {
          // Ignore already-stopped nodes.
        }
        void ctx.close();
        ctx = null;
      }
      limiterNode = null;
      engineBusGain = null;
      sfxBusGain = null;
      voiceBusGain = null;
      masterGain = null;
      engineGain = null;
      filterNode = null;
      oscMain = null;
      oscHarm = null;
      oscSub = null;
      oscTurbo = null;
      turboGain = null;
      crackleBuffer = null;
      whiteNoiseBuffer = null;
      pinkNoiseBuffer = null;
      kerbSrc = null;
      kerbBpFilter = null;
      kerbOsc = null;
      kerbSubGain = null;
      kerbGain = null;
      screechSrc = null;
      screechBpFilter = null;
      screechOsc = null;
      screechToneGain = null;
      screechGain = null;
      rainSrc = null;
      rainHpFilter = null;
      rainLpFilter = null;
      rainGain = null;
      activeOneShots = 0;
    },
  };
}
