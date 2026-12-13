// All sound is synthesised with WebAudio: short oscillator blips, no audio files, nothing
// loaded over the network. The context starts on the first user gesture, as browsers require.

export function createAudio() {
  let context = null;
  let muted = false;
  let master = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
    } catch {
      context = null;
    }
    return context;
  }

  function unlock() {
    const ctx = ensure();
    if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function blip(freq, at, dur, type, vol, slideTo) {
    if (muted) return;
    const ctx = ensure();
    if (ctx === null || master === null) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  const SOUNDS = {
    coin() {
      blip(880, 0, 0.09, 'sine', 0.5);
      blip(1318, 0.07, 0.12, 'sine', 0.4);
    },
    key() {
      blip(523, 0, 0.1, 'triangle', 0.5);
      blip(659, 0.09, 0.1, 'triangle', 0.5);
      blip(784, 0.18, 0.18, 'triangle', 0.5);
    },
    unlock() {
      blip(392, 0, 0.14, 'triangle', 0.5);
      blip(523, 0.12, 0.14, 'triangle', 0.5);
      blip(659, 0.24, 0.22, 'triangle', 0.5);
      blip(1046, 0.36, 0.3, 'sine', 0.35);
    },
    spike() {
      blip(220, 0, 0.18, 'sawtooth', 0.4, 90);
    },
    wisp() {
      blip(330, 0, 0.25, 'sawtooth', 0.35, 110);
    },
    level() {
      blip(523, 0, 0.12, 'triangle', 0.5);
      blip(659, 0.1, 0.12, 'triangle', 0.5);
      blip(784, 0.2, 0.12, 'triangle', 0.5);
      blip(1046, 0.3, 0.3, 'triangle', 0.5);
    },
    win() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((freq, i) => blip(freq, i * 0.13, 0.22, 'triangle', 0.5));
    },
    step() {
      blip(140, 0, 0.04, 'sine', 0.12);
    },
  };

  return {
    unlock,
    play(name) {
      if (SOUNDS[name]) SOUNDS[name]();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
