// audio.js — all sound effects are synthesized with WebAudio; the game ships
// no audio files. A kick thump, a referee whistle, a goal cheer and a UI
// click, built from oscillators and filtered noise. The AudioContext is
// created lazily on the first user gesture, as browsers require.
export function createAudio() {
  return { ctx: null, enabled: true };
}

/** Get (or create) the context, resuming it if the browser suspended it. */
function contextFor(audio) {
  if (!audio.ctx) {
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      audio.ctx = new Ctor();
    } catch {
      audio.ctx = null;
    }
  }
  if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
  return audio.ctx;
}

/** A gain envelope that attacks fast and decays exponentially. */
function envelope(ctx, peak, dur, when) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
  gain.connect(ctx.destination);
  return gain;
}

/** One oscillator note, optionally sliding down/up in pitch. */
function note(audio, { freq, dur, type, vol, when = 0, slide = null }) {
  const ctx = contextFor(audio);
  if (!ctx || !audio.enabled) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide !== null) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  osc.connect(envelope(ctx, vol, dur, t0));
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** A burst of filtered noise that fades out — thumps, kicks, crowd. */
function hiss(audio, { dur, vol, when = 0, cutoff = 1200 }) {
  const ctx = contextFor(audio);
  if (!ctx || !audio.enabled) return;
  const t0 = ctx.currentTime + when;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  src.connect(filter);
  filter.connect(envelope(ctx, vol, dur, t0));
  src.start(t0);
}

/** Play a named effect: 'kick' | 'goal' | 'whistle' | 'click' | 'save'. */
export function playSound(audio, name) {
  if (!audio.enabled) return;
  if (name === 'kick') {
    note(audio, { freq: 150, dur: 0.12, type: 'sine', vol: 0.5, slide: 55 });
    hiss(audio, { dur: 0.06, vol: 0.25, cutoff: 900 });
  } else if (name === 'goal') {
    // Cheer: crowd noise plus a little ascending fanfare.
    hiss(audio, { dur: 1.6, vol: 0.4, cutoff: 2400 });
    note(audio, { freq: 523, dur: 0.16, type: 'triangle', vol: 0.28, when: 0 });
    note(audio, { freq: 659, dur: 0.16, type: 'triangle', vol: 0.28, when: 0.12 });
    note(audio, { freq: 784, dur: 0.34, type: 'triangle', vol: 0.32, when: 0.24 });
  } else if (name === 'whistle') {
    note(audio, { freq: 2350, dur: 0.28, type: 'square', vol: 0.12, when: 0 });
    note(audio, { freq: 2350, dur: 0.28, type: 'square', vol: 0.12, when: 0.34 });
    note(audio, { freq: 2350, dur: 0.55, type: 'square', vol: 0.14, when: 0.68 });
  } else if (name === 'click') {
    note(audio, { freq: 880, dur: 0.07, type: 'triangle', vol: 0.2, slide: 660 });
  } else if (name === 'save') {
    note(audio, { freq: 300, dur: 0.1, type: 'sine', vol: 0.35, slide: 120 });
  }
}
