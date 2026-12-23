/** Turns a move's recorded frames into timed animation phases: pop / grow, then swell, fly and land per wave. */
import { CRITICAL_MASS } from "./constants.js";
import * as theme from "./theme.js";

export const easeOutCubic = (t) => 1 - (1 - t) ** 3;

export function easeOutBack(t, overshoot = 1.7) {
  const u = t - 1;
  return 1 + (overshoot + 1) * u ** 3 + overshoot * u ** 2;
}

export const bump = (t, height) => 1 + height * Math.sin(Math.PI * t);

const key = (row, col) => row * 100 + col;

/** One timed step: the board to draw plus per-cell scale overrides (keyed row * 100 + col) and flying pieces. */
export class Phase {
  constructor(duration, owners, dots, { popping = [], growing = [], swelling = [], projectiles = [] } = {}) {
    this.duration = duration;
    this.owners = owners;
    this.dots = dots;
    this.popping = popping;
    this.growing = growing;
    this.swelling = swelling;
    this.projectiles = projectiles;
    this.sound = null; // played when the phase starts: { kind: "place" } | { kind: "level", dots } | { kind: "pop", combo, count }
  }

  scales(t) {
    const scales = new Map();
    for (const [r, c] of this.popping) scales.set(key(r, c), bump(t, 0.22));
    for (const [r, c] of this.growing) scales.set(key(r, c), Math.max(0, easeOutBack(t)));
    for (const [r, c] of this.swelling) scales.set(key(r, c), 1 + 0.25 * easeOutCubic(t));
    return scales;
  }

  /** [row, col, owner, dots] for each flying piece, with fractional row / col. */
  flying(t) {
    const e = easeOutCubic(t);
    return this.projectiles.map((p) => [
      p.start[0] + (p.end[0] - p.start[0]) * e,
      p.start[1] + (p.end[1] - p.start[1]) * e,
      p.owner,
      p.dots,
    ]);
  }
}

export function scaleAt(scales, row, col) {
  return scales.get(key(row, col)) ?? 1;
}

function neighbours([r, c], rows, cols) {
  return [
    [r - 1, c],
    [r + 1, c],
    [r, c - 1],
    [r, c + 1],
  ].filter(([nr, nc]) => nr >= 0 && nr < rows && nc >= 0 && nc < cols);
}

/**
 * Animation phases for one move. cols: the board's width, only needed for a non-square board. blocked: the board's
 * blocked cells (Obstacles mode), which bursts don't send pieces to.
 */
export function buildMovePhases(frames, move, playerId, placed, cols = null, blocked = null) {
  const first = frames[0];
  const size = cols ?? Math.round(Math.sqrt(first.owners.length));
  const rows = first.owners.length / size;
  const tapped = [move];
  const phases = [
    new Phase(theme.POP_DURATION, first.owners, first.dots, placed ? { growing: tapped } : { popping: tapped }),
  ];
  const tappedDots = first.dots[move[0] * size + move[1]];
  if (placed) phases[0].sound = { kind: "place" };
  else if (tappedDots < CRITICAL_MASS) phases[0].sound = { kind: "level", dots: tappedDots };
  let wave = 0;

  let previous = first;
  for (const frame of frames.slice(1)) {
    const bursts = frame.bursts;
    phases.push(new Phase(theme.SWELL_DURATION, previous.owners, previous.dots, { swelling: bursts }));

    const midOwners = previous.owners.slice();
    const midDots = previous.dots.slice();
    for (const [r, c] of bursts) {
      midOwners[r * size + c] = 0;
      midDots[r * size + c] = 0;
    }
    const projectiles = [];
    for (const b of bursts) {
      const spread = previous.dots[b[0] * size + b[1]] - (CRITICAL_MASS - 1);
      for (const n of neighbours(b, rows, size)) {
        if (blocked && blocked[n[0] * size + n[1]]) continue;
        projectiles.push({ start: b, end: n, owner: playerId, dots: spread });
      }
    }
    const fly = new Phase(theme.FLY_DURATION, midOwners, midDots, { projectiles });
    fly.sound = { kind: "pop", combo: wave++, count: bursts.length };
    phases.push(fly);

    const receivers = new Map();
    for (const p of projectiles) receivers.set(key(...p.end), p.end);
    const appearing = [];
    const popping = [];
    for (const pos of receivers.values()) {
      (midOwners[pos[0] * size + pos[1]] === 0 ? appearing : popping).push(pos);
    }
    phases.push(new Phase(theme.LAND_DURATION, frame.owners, frame.dots, { popping, growing: appearing }));
    previous = frame;
  }
  return phases;
}

export class Animator {
  constructor(owners, dots) {
    this.owners = owners.slice();
    this.dots = dots.slice();
    this.queue = [];
    this.elapsed = 0;
  }

  play(phases) {
    this.queue.push(...phases);
  }

  busy() {
    return this.queue.length > 0;
  }

  update(dt) {
    this.elapsed += dt;
    while (this.queue.length && this.elapsed >= this.queue[0].duration) {
      this.elapsed -= this.queue[0].duration;
      const finished = this.queue.shift();
      this.owners = finished.owners;
      this.dots = finished.dots;
    }
    if (!this.queue.length) this.elapsed = 0;
  }

  /** [phase or null, t in 0..1] */
  current() {
    if (!this.queue.length) return [null, 0];
    const phase = this.queue[0];
    return [phase, Math.min(1, this.elapsed / phase.duration)];
  }

  displayState() {
    const [phase] = this.current();
    return phase ? [phase.owners, phase.dots] : [this.owners, this.dots];
  }
}
