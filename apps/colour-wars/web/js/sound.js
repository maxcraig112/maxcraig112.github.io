/**
 * Game sounds, synthesised with the Web Audio API (no audio files).
 *   place():      a new tile lands (it starts with 3 dots, so it plays level 3)
 *   level(dots):  a dot was added; 1, 2, 3 dots climb an arpeggio (4 is a burst)
 *   pop(combo):   a burst wave: a chord that climbs one scale step and gains a voice with each further wave in a turn
 *   victory():    you won
 *   defeat():     you lost
 *   tick():       the last seconds of your turn
 * Browsers only allow audio after the user has interacted, so unlock() runs on the first click or key press.
 * The mute setting is remembered in this browser.
 */
const MUTE_KEY = "colour-wars-muted";

let context = null;
let master = null;
let muted = loadMuted();

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Creates or resumes the audio context; call from inside a user gesture. */
export function unlock() {
  try {
    if (!context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    }
    if (context.state === "suspended") context.resume();
  } catch {
    context = null; // no audio on this device
  }
}

export function isMuted() {
  return muted;
}

export function toggleMuted() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // storage unavailable: the setting lasts for this visit
  }
  return muted;
}

function ready() {
  return !muted && context && context.state === "running";
}

/** One enveloped oscillator note, optionally sliding to another pitch. */
function note(freq, { type = "sine", start = 0, duration = 0.12, volume = 0.3, slideTo = null, attack = 0.005 } = {}) {
  const t0 = context.currentTime + start;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

/** A short filtered noise burst: the "air" of a pop. */
function noise(freq, { duration = 0.08, volume = 0.18 } = {}) {
  const t0 = context.currentTime;
  const length = Math.ceil(context.sampleRate * duration);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = 1.2;
  const gain = context.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(master);
  source.start(t0);
}

// Pitches come from C major: levels 1-2-3 climb an arpeggio (C, E, G), and each pop is a chord built in the scale.
const C5 = 523.25;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MAX_POP_DEGREE = 7; // after an octave of climbing the chords stay put (but keep getting fuller)
const MAX_VOICES = 7;

/** The frequency of a C major scale degree counted from C5 (0 = C5, 2 = E5, 7 = C6, -7 = C4). */
function degree(d) {
  const octave = Math.floor(d / 7);
  return C5 * 2 ** ((12 * octave + MAJOR[((d % 7) + 7) % 7]) / 12);
}

/** A plucked voice: a quick attack and a short ringing decay, slightly detuned for warmth. */
function pluck(freq, { start = 0, duration = 0.32, volume = 0.2 } = {}) {
  note(freq, { type: "triangle", start, duration, volume, attack: 0.004 });
  note(freq * 1.003, { type: "sine", start, duration: duration * 0.8, volume: volume * 0.5, attack: 0.004 });
}

/** A dot added (or a tile placed, which starts at 3): 1, 2 and 3 dots climb C, E, G. */
export function level(dots) {
  if (!ready()) return;
  const d = [0, 0, 2, 4][Math.min(Math.max(dots, 1), 3)];
  pluck(degree(d), { duration: 0.18, volume: 0.24 });
}

export function place() {
  if (!ready()) return;
  level(3);
  note(196, { type: "sine", duration: 0.12, volume: 0.16, slideTo: 110 }); // a soft thump under it
}

/**
 * Scale degrees of the chord for the nth pop in a turn (combo 0 = first). The root climbs one scale step per pop
 * and every pop adds a voice: triad, then a bass note, a 7th, the octave, a 9th, a lower bass, the 10th.
 */
export function chordDegrees(combo) {
  const root = Math.min(combo, MAX_POP_DEGREE);
  const extra = [root - 7, root + 6, root + 7, root + 8, root - 14, root + 9];
  const voices = Math.min(3 + combo, MAX_VOICES);
  return [root, root + 2, root + 4, ...extra].slice(0, voices);
}

/** A burst wave: a chord that climbs and grows with each further wave in the same turn. count: cells bursting. */
export function pop(combo, count = 1) {
  if (!ready()) return;
  const degrees = chordDegrees(combo);
  const volume = Math.min(0.5, 0.34 + 0.02 * (count - 1)) / Math.sqrt(degrees.length);
  degrees.forEach((d, i) => pluck(degree(d), { start: i * 0.008, duration: 0.42, volume }));
  noise(degree(degrees[0]) * 3, { duration: 0.05, volume: 0.1 + 0.02 * Math.min(count, 6) }); // the pop's click
}

/** You won: a quick C major scale up an octave, landing on a full chord. */
export function victory() {
  if (!ready()) return;
  const start = 0.3; // let the last pop ring first
  const step = 0.075;
  for (let d = 0; d <= 7; d++) pluck(degree(d), { start: start + d * step, duration: 0.2, volume: 0.2 });
  const end = start + 8 * step;
  for (const d of [-7, 0, 4, 7, 9, 11, 14]) pluck(degree(d), { start: end, duration: 1.1, volume: 0.11 });
}

/** You lost: a slower, softer scale down an octave, settling on a low minor chord. */
export function defeat() {
  if (!ready()) return;
  const start = 0.3;
  const step = 0.11;
  const minor = [7, 6, 5, 4, 3, 2, 1, 0].map((d) => degree(d) * (d === 2 || d === 5 || d === 6 ? 2 ** (-1 / 12) : 1));
  minor.forEach((freq, i) => pluck(freq, { start: start + i * step, duration: 0.24, volume: 0.15 }));
  const end = start + 8 * step;
  for (const freq of [degree(-7), degree(0), degree(2) * 2 ** (-1 / 12), degree(4)]) {
    pluck(freq, { start: end, duration: 1.2, volume: 0.09 });
  }
}

export function tick(urgent = false) {
  if (!ready()) return;
  note(urgent ? 1318.5 : 987.77, { type: "square", duration: 0.05, volume: 0.06 });
}
