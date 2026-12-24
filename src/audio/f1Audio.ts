import { computeGearAndRpm, type ErsMode, type SpeedMultiplier } from '../types';

export interface F1AudioController {
  isEnabled: () => boolean;
  setEnabled: (on: boolean) => void;
  silenceEngine: () => void;
  toggle: () => boolean;
  playRadioBeep: (urgent?: boolean) => void;
  radioContext: () => AudioContext | null;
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

/**
 * Procedural Web Audio 2026 1.6L V6 Turbo-Hybrid Synthesizer.
 * Models combustion firing frequency (RPM/20), 2nd harmonic exhaust bite,
 * turbo/MGU-K high-pitched whine, seamless upshift cuts, and downshift throttle blips.
 */
export function createF1Audio(): F1AudioController {
  let ctx: AudioContext | null = null;
  let enabled = false;
  let masterGain: GainNode | null = null;
  let engineGain: GainNode | null = null;
  let filterNode: BiquadFilterNode | null = null;
  let oscMain: OscillatorNode | null = null;
  let oscHarm: OscillatorNode | null = null;
  let oscSub: OscillatorNode | null = null;
  let oscTurbo: OscillatorNode | null = null;
  let turboGain: GainNode | null = null;
  let crackleBuffer: AudioBuffer | null = null;

  let prevGear = 0;
  let blipOffsetRpm = 0;
  let blipTimer = 0;
  let cutTimer = 0;
  let lastUpdateMs = performance.now();

  function initGraph() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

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

    // Precompute short white noise buffer for downshift exhaust crackles
    const bufLen = Math.floor(ctx.sampleRate * 0.075);
    crackleBuffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = crackleBuffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
    }
  }

  function triggerDownshiftBark() {
    if (!ctx || !masterGain || !crackleBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = crackleBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.07);
    src.connect(bp).connect(g).connect(masterGain);
    src.start();
  }

  function silenceEngine() {
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    }
  }

  function setEnabled(on: boolean) {
    enabled = on;
    if (on) {
      initGraph();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    } else silenceEngine();
  }

  return {
    isEnabled: () => enabled,
    setEnabled,
    silenceEngine,
    toggle() {
      setEnabled(!enabled);
      return enabled;
    },
    radioContext: () => enabled ? ctx : null,
    playRadioBeep(urgent = false) {
      if (!enabled) return;
      initGraph();
      if (!ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(urgent ? 1480 : 1240, t0);
      osc.frequency.setValueAtTime(urgent ? 1980 : 1660, t0 + 0.048);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.085, t0 + 0.01);
      g.gain.setValueAtTime(0.085, t0 + 0.088);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.125);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.13);
    },
    update(speedKmh, accelMs2, ersMode, inPreStart, speedMult, inPaddock) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastUpdateMs) / 1000);
      lastUpdateMs = now;

      if (!enabled || !ctx || !masterGain || !oscMain || !oscHarm || !oscSub || !oscTurbo || !turboGain || !filterNode || !engineGain) {
        return;
      }

      if (speedMult === 0) {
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
        if (!inPaddock && speedMult <= 4) triggerDownshiftBark();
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
      if (ctx) {
        void ctx.close();
        ctx = null;
      }
    },
  };
}
