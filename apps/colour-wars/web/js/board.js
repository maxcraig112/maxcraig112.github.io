import { CRITICAL_MASS, DEFAULT_SIZE, EMPTY, MAX_CHAIN_WAVES, MAX_SIZE, MIN_SIZE, STARTING_DOTS } from "./constants.js";

/** Neighbour index lists per board size, computed once: neighbours.get(size)[index] -> [indices]. */
const NEIGHBOURS = new Map();

function neighbourTable(size) {
  let table = NEIGHBOURS.get(size);
  if (!table) {
    table = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const list = [];
        if (row > 0) list.push((row - 1) * size + col);
        if (row < size - 1) list.push((row + 1) * size + col);
        if (col > 0) list.push(row * size + col - 1);
        if (col < size - 1) list.push(row * size + col + 1);
        table.push(list);
      }
    }
    NEIGHBOURS.set(size, table);
  }
  return table;
}

/**
 * The game grid stored as two flat row-major arrays:
 *   owners[r * size + c] -> player id owning the cell (0 = empty)
 *   dots[r * size + c]   -> number of dots on the cell
 */
export class Board {
  constructor(size = DEFAULT_SIZE) {
    if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
      throw new RangeError(`board size must be between ${MIN_SIZE} and ${MAX_SIZE}, got ${size}`);
    }
    this.size = size;
    this.owners = new Int8Array(size * size);
    this.dots = new Int32Array(size * size);
    this.neighbours = neighbourTable(size);
    this.lastFrames = [];
    this.recordFrames = true;
  }

  inBounds(row, col) {
    return row >= 0 && row < this.size && col >= 0 && col < this.size;
  }

  index(row, col) {
    if (!Number.isInteger(row) || !Number.isInteger(col) || !this.inBounds(row, col)) {
      throw new RangeError(`(${row}, ${col}) is outside a ${this.size}x${this.size} board`);
    }
    return row * this.size + col;
  }

  ownerAt(row, col) {
    return this.owners[this.index(row, col)];
  }

  dotsAt(row, col) {
    return this.dots[this.index(row, col)];
  }

  neighbourPositions(row, col) {
    return this.neighbours[this.index(row, col)].map((i) => [Math.floor(i / this.size), i % this.size]);
  }

  emptyPositions() {
    return this.positionsOwnedBy(EMPTY);
  }

  positionsOwnedBy(playerId) {
    const out = [];
    for (let i = 0; i < this.owners.length; i++) {
      if (this.owners[i] === playerId) out.push([Math.floor(i / this.size), i % this.size]);
    }
    return out;
  }

  tileCount(playerId) {
    let count = 0;
    for (let i = 0; i < this.owners.length; i++) if (this.owners[i] === playerId) count++;
    return count;
  }

  dotCount(playerId) {
    let count = 0;
    for (let i = 0; i < this.owners.length; i++) if (this.owners[i] === playerId) count += this.dots[i];
    return count;
  }

  ownersPresent() {
    const present = new Set();
    for (const owner of this.owners) if (owner !== EMPTY) present.add(owner);
    return present;
  }

  /** True when playerId owns at least one cell and nobody else owns any. */
  onlyOwner(playerId) {
    let found = false;
    for (const owner of this.owners) {
      if (owner === EMPTY) continue;
      if (owner !== playerId) return false;
      found = true;
    }
    return found;
  }

  place(row, col, playerId, dots = STARTING_DOTS) {
    const i = this.index(row, col);
    this.owners[i] = playerId;
    this.dots[i] = dots;
    return this.resolveExplosions(playerId);
  }

  addDot(row, col, playerId) {
    const i = this.index(row, col);
    this.owners[i] = playerId;
    this.dots[i] += 1;
    return this.resolveExplosions(playerId);
  }

  /** Empties the cell and gives each neighbour (dots - 3): a 4 sends 1 each, a 6 sends 3 each, a 7 sends 4 each. */
  explode(i, playerId) {
    const spread = this.dots[i] - (CRITICAL_MASS - 1);
    this.dots[i] = 0;
    this.owners[i] = EMPTY;
    for (const j of this.neighbours[i]) {
      this.owners[j] = playerId;
      this.dots[j] += spread;
    }
  }

  /**
   * Bursts critical cells in waves until stable. Every cell that is critical at the start of a wave bursts in that
   * wave, in row-major order. When recordFrames is set, each wave is kept in lastFrames.
   */
  resolveExplosions(playerId) {
    this.lastFrames = this.recordFrames ? [this.snapshot([])] : [];
    let explosions = 0;
    for (let wave = 0; wave < MAX_CHAIN_WAVES; wave++) {
      const critical = [];
      for (let i = 0; i < this.dots.length; i++) if (this.dots[i] >= CRITICAL_MASS) critical.push(i);
      if (critical.length === 0) break;
      for (const i of critical) this.explode(i, playerId);
      explosions += critical.length;
      const finished = this.onlyOwner(playerId);
      if (finished) {
        for (let i = 0; i < this.dots.length; i++) {
          if (this.dots[i] > CRITICAL_MASS - 1) this.dots[i] = CRITICAL_MASS - 1;
        }
      }
      if (this.recordFrames) {
        this.lastFrames.push(this.snapshot(critical.map((i) => [Math.floor(i / this.size), i % this.size])));
      }
      if (finished) break;
    }
    return explosions;
  }

  /** Clears every cell a player owns (used when they leave an online game). */
  removePlayer(playerId) {
    for (let i = 0; i < this.owners.length; i++) {
      if (this.owners[i] === playerId) this.owners[i] = EMPTY;
      if (this.owners[i] === EMPTY) this.dots[i] = 0;
    }
  }

  snapshot(bursts = []) {
    return { bursts, owners: this.owners.slice(), dots: this.dots.slice() };
  }

  copy() {
    const clone = Object.create(Board.prototype);
    clone.size = this.size;
    clone.owners = this.owners.slice();
    clone.dots = this.dots.slice();
    clone.neighbours = this.neighbours;
    clone.lastFrames = [];
    clone.recordFrames = this.recordFrames;
    return clone;
  }

  equals(other) {
    return (
      other instanceof Board &&
      other.size === this.size &&
      this.owners.every((v, i) => v === other.owners[i]) &&
      this.dots.every((v, i) => v === other.dots[i])
    );
  }
}
