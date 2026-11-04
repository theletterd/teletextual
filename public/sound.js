// TV sound effects through one AudioContext: the test card's 1 kHz tone and
// the hiss of an empty channel. Browsers only let audio start from a key
// press or tap, so nothing sounds until the first one; a tone already wanted
// by then (a link straight to the test card) starts at that moment.

const LEVEL = { tone: 0.05, hiss: 0.03 };

let ctx = null;
let gain = null;
let source = null;
let playing = null;
let muted = false;
let master = null;  // everything goes through here, for the volume buttons
let volume = 0.8;

// The master volume node, made on first use.
function out() {
  if (!master) {
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  return master;
}

export function setVolume(level) {
  volume = level;
  if (master) master.gain.value = level;
}

function unlock() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  if (playing && !source) start();
}

// Capturing, so audio is ready before any handler for the same press runs.
for (const gesture of ['keydown', 'click', 'touchend']) {
  document.addEventListener(gesture, unlock, { capture: true, passive: true });
}

function make(kind) {
  if (kind === 'tone') {
    const osc = ctx.createOscillator();
    osc.frequency.value = 1000;
    return osc;
  }
  // Two seconds of white noise, looped.
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  return noise;
}

// kind: 'tone', 'hiss' or null for silence.
export function play(kind) {
  if (kind === playing) return;
  source?.stop();
  source = null;
  playing = kind;
  if (kind && ctx) start();
}

function start() {
  if (!gain) {
    gain = ctx.createGain();
    gain.connect(out());
  }
  gain.gain.value = muted ? 0 : LEVEL[playing];
  source = make(playing);
  source.connect(gain);
  source.start();
}

export function setMuted(on) {
  muted = on;
  if (gain && playing) gain.gain.value = on ? 0 : LEVEL[playing];
}

// One-shot sounds for interludes. They need audio already unlocked by a key
// press, and stay quiet when muted.
function note(freq, at, length, level, type = 'sine', flat = false) {
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = ctx.currentTime + at;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(level, t + 0.01);
  if (flat) {
    env.gain.setValueAtTime(level, t + length - 0.01);
    env.gain.linearRampToValueAtTime(0, t + length);
  } else {
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  }
  osc.connect(env).connect(out());
  osc.start(t);
  osc.stop(t + length + 0.05);
}

// A rising four-note arpeggio for the start of an ident.
export function chime() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, i * 0.12, 0.9, 0.05, 'triangle'));
}

// Time pips: short ones counting down, a long one on the hour.
export function pip(long = false) {
  note(1000, 0, long ? 0.5 : 0.1, 0.05, 'sine', true);
}

// Filtered noise bursts: a balloon's pop, a wet splat, a set's power thump.
let noiseBuffer = null;
function burst(length, type, from, to, level, at = 0) {
  if (!ctx || muted) return;
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  const t = ctx.currentTime + at;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + length);
  const env = ctx.createGain();
  env.gain.setValueAtTime(level, t);
  env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  src.connect(filter).connect(env).connect(out());
  src.start(t);
  src.stop(t + length + 0.05);
}

export function splat() {
  burst(0.04, 'highpass', 3500, 2500, 0.05);           // the balloon pops
  burst(0.32, 'lowpass', 2600, 220, 0.09, 0.01);      // paint hits
}

// The thump of a set coming on: a low knock with some mid-range body so
// small laptop and phone speakers, which can't play deep bass, still carry it.
export function thump() {
  burst(0.22, 'lowpass', 900, 70, 0.45);
  note(90, 0, 0.3, 0.3);
  note(180, 0, 0.18, 0.12);
}
