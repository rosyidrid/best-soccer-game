// The sound engine: every effect is synthesised here with the Web Audio API, so the game ships no
// audio files. A crowd bed of filtered noise swells near goal and roars when the ball goes in;
// whistle, kicks, post and crossbar dings and the goal horn are short envelopes over oscillators.
export function createAudio() {
  let context = null;
  let master = null;
  let crowdGain = null;
  let crowdFilter = null;
  let noiseBuffer = null;
  let goalBoost = 0;
  let enabled = true;

  function makeNoise() {
    const length = Math.floor(context.sampleRate * 2);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  /** Open the audio graph; browsers allow this only after a user gesture. */
  function start() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      context = new Ctx();
    } catch {
      return;
    }
    master = context.createGain();
    master.gain.value = 0.7;
    master.connect(context.destination);

    noiseBuffer = makeNoise();
    const crowdSource = context.createBufferSource();
    crowdSource.buffer = noiseBuffer;
    crowdSource.loop = true;
    crowdFilter = context.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 520;
    crowdFilter.Q.value = 0.55;
    crowdGain = context.createGain();
    crowdGain.gain.value = 0.03;
    crowdSource.connect(crowdFilter).connect(crowdGain).connect(master);
    crowdSource.start();
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function toMaster(node) {
    if (master !== null) node.connect(master);
  }

  function tone(type, frequency, startTime, duration, peak, endFrequency = null) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    if (endFrequency !== null) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), startTime + duration);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain);
    toMaster(gain);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  }

  function noiseBurst(startTime, duration, peak, frequency, type = 'bandpass') {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, frequency * 0.4), startTime + duration);
    filter.Q.value = 0.9;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    source.connect(filter).connect(gain);
    toMaster(gain);
    source.start(startTime, 0, duration + 0.05);
  }

  const live = () => enabled && context !== null && context.state === 'running';
  const now = () => context.currentTime;

  return {
    start,
    get started() {
      return context !== null;
    },
    setEnabled(value) {
      enabled = value;
      if (master !== null && context !== null) master.gain.setTargetAtTime(value ? 0.7 : 0, now(), 0.05);
    },

    /** Referee whistle: a piercing double tone with a little air. */
    whistle(long = false) {
      if (!live()) return;
      const t = now();
      const duration = long ? 0.9 : 0.34;
      tone('sine', 2180, t, duration, 0.16, 1980);
      tone('sine', 2760, t, duration, 0.1, 2500);
      tone('triangle', 1450, t, duration * 0.8, 0.05, 1300);
      noiseBurst(t, 0.09, 0.05, 3200, 'highpass');
    },

    /** Boot on the ball: a low thud with a leathery tick. */
    kick(power = 1) {
      if (!live()) return;
      const t = now();
      const level = 0.18 + Math.min(1, power) * 0.22;
      tone('sine', 150, t, 0.13, level, 55);
      noiseBurst(t, 0.055, level * 0.7, 900);
    },

    pass(power = 1) {
      if (!live()) return;
      const t = now();
      const level = 0.1 + Math.min(1, power) * 0.12;
      tone('sine', 210, t, 0.08, level, 90);
      noiseBurst(t, 0.035, level * 0.6, 1200);
    },

    bounce() {
      if (!live()) return;
      const t = now();
      tone('sine', 240, t, 0.06, 0.06, 120);
    },

    /** Ball against a post: a bright metallic ding. */
    post() {
      if (!live()) return;
      const t = now();
      tone('triangle', 660, t, 0.5, 0.16, 620);
      tone('sine', 1320, t, 0.36, 0.09, 1250);
      tone('triangle', 1980, t, 0.22, 0.05, 1900);
      noiseBurst(t, 0.03, 0.12, 2800, 'highpass');
    },

    crossbar() {
      if (!live()) return;
      const t = now();
      tone('triangle', 420, t, 0.6, 0.18, 380);
      tone('sine', 840, t, 0.4, 0.08, 800);
      tone('triangle', 1260, t, 0.25, 0.05, 1200);
    },

    tackle() {
      if (!live()) return;
      const t = now();
      noiseBurst(t, 0.16, 0.16, 420, 'lowpass');
      tone('sine', 95, t, 0.14, 0.12, 60);
    },

    save() {
      if (!live()) return;
      const t = now();
      noiseBurst(t, 0.12, 0.14, 700);
      tone('triangle', 330, t, 0.18, 0.08, 260);
    },

    /** Goal: a horn chord over a crowd surge. */
    goal() {
      if (!live()) return;
      const t = now();
      goalBoost = Math.min(1, goalBoost + 0.9);
      [196, 247, 294, 392].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(frequency, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.075 - index * 0.008, t + 0.04);
        gain.gain.setValueAtTime(0.075 - index * 0.008, t + 0.5);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
        oscillator.connect(gain);
        toMaster(gain);
        oscillator.start(t);
        oscillator.stop(t + 1.7);
      });
      noiseBurst(t + 0.05, 1.8, 0.22, 900, 'lowpass');
      tone('sine', 98, t, 1.4, 0.16, 70);
    },

    cheer() {
      if (!live()) return;
      goalBoost = Math.min(0.7, goalBoost + 0.35);
      noiseBurst(now(), 1.0, 0.12, 1100, 'lowpass');
    },

    ui() {
      if (!live()) return;
      const t = now();
      tone('sine', 880, t, 0.07, 0.05, 990);
    },

    /** Called every frame: the crowd breathes with the action, and a goal makes it roar. */
    update(dt, excitement) {
      if (!live()) return;
      goalBoost = Math.max(0, goalBoost - dt * 0.55);
      const target = 0.018 + excitement * 0.075 + goalBoost * 0.16;
      crowdGain.gain.setTargetAtTime(target, now(), 0.18);
      crowdFilter.frequency.setTargetAtTime(420 + excitement * 520 + goalBoost * 300, now(), 0.3);
    },
  };
}