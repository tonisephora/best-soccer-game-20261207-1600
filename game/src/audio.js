// Synthesized sound effects (WebAudio, no audio files): a kick thump, a
// bounce tick, the referee's whistle, a goal cheer and applause. Everything
// is generated, so the game loads nothing over the network. The audio
// context is created on the first user gesture; every call is guarded, so
// a browser without audio simply plays silent.

export function createAudio() {
  let context = null;
  let master = null;
  let enabled = true;

  function unlock() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      context = null;
    }
  }

  function tone(freqStart, freqEnd, seconds, kind, loudness, when = 0) {
    if (!enabled || context === null || master === null) return;
    try {
      const t0 = context.currentTime + when;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = kind;
      osc.frequency.setValueAtTime(freqStart, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + seconds);
      gain.gain.setValueAtTime(loudness, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.02);
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  function noise(seconds, loudness, lowpass, when = 0) {
    if (!enabled || context === null || master === null) return;
    try {
      const t0 = context.currentTime + when;
      const length = Math.max(1, Math.floor(context.sampleRate * seconds));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      const gain = context.createGain();
      gain.gain.setValueAtTime(loudness, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(t0);
      source.stop(t0 + seconds + 0.02);
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  return {
    unlock,
    get enabled() {
      return enabled;
    },
    setEnabled(value) {
      enabled = value;
    },
    /** A struck ball: a low thump plus a short burst of noise. */
    kick() {
      tone(170, 55, 0.12, 'sine', 0.6);
      noise(0.06, 0.25, 900);
    },
    /** The ball tapping a post or a wall. */
    tick() {
      tone(320, 240, 0.05, 'triangle', 0.18);
    },
    /** The referee's whistle: two blasts for a goal, one for full time. */
    whistle(blasts) {
      for (let i = 0; i < blasts; i += 1) {
        tone(2350, 2350, 0.28, 'square', 0.12, i * 0.38);
        tone(2480, 2480, 0.28, 'square', 0.06, i * 0.38);
      }
    },
    /** A goal: a rising little fanfare, then the crowd. */
    goal() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((freq, i) => tone(freq, freq, 0.22, 'triangle', 0.28, i * 0.09));
      noise(1.4, 0.22, 2400, 0.3);
      noise(1.1, 0.14, 1200, 0.35);
    },
    /** A soft click for starting and restarting. */
    click() {
      tone(880, 880, 0.06, 'sine', 0.2);
    },
  };
}
