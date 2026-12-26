import clipIndex from './radio/voices.json';

// Each entry is a complete mono MP3. Keep the compressed bank in memory
// and decode only the current line, using the context unlocked by the beep.
const clips: Record<string, number[]> = clipIndex;
type LocalLine = {
  text: string;
  engineer: boolean;
  source?: AudioBufferSourceNode;
};

export interface RadioVoiceMixerHooks {
  getVoiceGain?: () => GainNode | null;
  getVoiceVolume?: () => number;
}

export function createRadioVoice(
  radioContext: () => AudioContext | null,
  mixerHooks?: RadioVoiceMixerHooks,
) {
  let bank: ArrayBuffer | undefined;
  let bankPromise: Promise<void> | undefined;
  let local: LocalLine | undefined;
  const url = new URL('./radio/voices.bin', import.meta.url);
  function preload() {
    if (bank || bankPromise) return;
    bankPromise = fetch(url)
      .then(response => (response.ok ? response.arrayBuffer() : undefined))
      .then(data => { bank = data; })
      .catch(() => { /* SpeechSynthesis remains available without the bank. */ })
      .finally(() => { bankPromise = undefined; });
  }
  const synth = window.speechSynthesis;
  let voices: SpeechSynthesisVoice[] = [];
  let maleVoices: SpeechSynthesisVoice[] = [];
  let current: SpeechSynthesisUtterance | undefined;
  let currentEngineer = false;
  let retry: { text: string; engineer: boolean } | undefined;
  // Chrome's desktop site mode on Android reports X11 Linux. Keep native
  // pause on mouse-first desktops, but restart the line on touch-first Linux.
  const restartOnResume = /Android/i.test(navigator.userAgent)
    || (/Linux/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0
      && window.matchMedia('(pointer: coarse)').matches);
  let paused = false;
  let elapsed = 0;

  function refresh() {
    try {
      // Android can report locales like en_AU instead of en-AU.
      voices = synth?.getVoices().filter(v => v.localService && /^en([-_]|$)/i.test(v.lang)) ?? [];
    } catch {
      voices = [];
    }
    // Web Speech has no gender field. Some local engines expose named voices,
    // while Android often supplies only locale labels such as en_AU.
    maleVoices = voices.filter(v => /\b(?:male|David|Mark|George|James|Daniel|Alex|Fred|Aaron|Oliver)\b/i.test(v.name));
  }
  synth?.addEventListener('voiceschanged', refresh);
  refresh();

  function release(cancel: boolean) {
    current = undefined;
    if (cancel) synth.cancel();
    if (paused) synth.resume();
    paused = false;
  }

  function stop() {
    retry = undefined;
    const source = local?.source;
    local = undefined;
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    if (current) release(true);
  }

  function getVoiceVol(): number {
    const raw = mixerHooks?.getVoiceVolume ? mixerHooks.getVoiceVolume() : 1;
    return Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 1));
  }

  function syncVolume() {
    if (getVoiceVol() <= 0.001 && current) {
      release(true);
    }
  }

  function speak(text: string, engineer: boolean) {
    stop();
    if (getVoiceVol() <= 0.001) return;
    preload();
    const range = clips[(engineer ? 'engineer:' : 'driver:') + text];
    const ctx = radioContext();
    if (!bank || !range || !ctx || ctx.state === 'closed') {
      speakFallback(text, engineer);
      return;
    }
    const line: LocalLine = { text, engineer };
    local = line;
    const [start, length] = range;
    const bytes = bank.slice(start, start + length);
    void ctx.decodeAudioData(bytes).then(buffer => {
      // A newer message, pause or mute invalidates an in-flight decode.
      if (local !== line) return;
      if (getVoiceVol() <= 0.001) {
        local = undefined;
        return;
      }
      if (ctx.state !== 'running') throw new Error('Radio audio suspended');
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(mixerHooks?.getVoiceGain?.() ?? ctx.destination);
      source.onended = () => {
        source.disconnect();
        if (local === line) local = undefined;
      };
      // The MP3s already have ~96 ms of lead-in. Align speech with the
      // end of the 125 ms radio beep without another full beep of silence.
      source.start(ctx.currentTime + 0.03);
      line.source = source;
    }).catch(() => {
      if (local !== line) return;
      local = undefined;
      speakFallback(text, engineer);
    });
  }

  function speakFallback(text: string, engineer: boolean) {
    const vol = getVoiceVol();
    if (vol <= 0.001) return;
    if (!voices.length) refresh();
    const locale = engineer ? 'en-AU' : 'en-US';
    const voice = maleVoices[engineer ? 0 : 1] ?? maleVoices[0]
      ?? voices.find(v => v.lang.replace('_', '-') === locale)
      ?? voices[engineer ? 0 : voices.length - 1];
    if (!voice || !text.trim()) return;
    try {
      const line = new SpeechSynthesisUtterance(text);
      line.voice = voice;
      line.lang = voice.lang.replace(/_/g, '-');
      line.pitch = maleVoices.length ? (engineer ? 0.92 : 1.04) : (engineer ? 0.68 : 0.78);
      line.rate = engineer ? 1 : 1.09;
      line.volume = Math.max(0, Math.min(1, 0.85 * vol));
      line.onend = line.onerror = () => {
        if (current === line) release(false);
      };
      elapsed = 0;
      current = line;
      currentEngineer = engineer;
      synth.speak(line);
    } catch {
      stop();
    }
  }

  function tick(hold: boolean, dt: number) {
    if (local) {
      if (hold) {
        const { text, engineer } = local;
        stop();
        retry = { text, engineer };
      }
      return true;
    }
    // Android may stop audio on pause without ever sending an end event.
    // Keep the same speaker on screen and replay just this line on resume.
    if (retry) {
      if (hold) return true;
      speak(retry.text, retry.engineer);
      return !!local || !!current;
    }
    if (!current) return false;
    if (hold && restartOnResume) {
      retry = { text: current.text, engineer: currentEngineer };
      release(true);
      return true;
    }
    if (hold !== paused) {
      paused = hold;
      if (hold) synth.pause();
      else synth.resume();
    }
    // Recover from a backend that silently drops a request without an error event.
    if (!hold) elapsed += dt;
    if (elapsed > 2500 && !synth.speaking) stop();
    return !!current;
  }
  return { speak, tick, stop, refresh, preload, syncVolume };
}
