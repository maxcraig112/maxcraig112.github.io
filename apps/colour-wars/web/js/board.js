import { CRITICAL_MASS, DEFAULT_SIZE, EMPTY, MAX_CHAIN_WAVES, MAX_SIZE, MIN_SIZE, STARTING_DOTS } from "./constants.js";

/** Neighbour index lists per board shape, computed once: neighbours.get("rowsxcols")[index] -> [indices]. */
const NEIGHBOURS = new Map();

function neighbourTable(rows, cols) {
  const key = `${rows}x${cols}`;
  let table = NEIGHBOURS.get(key);
  if (!table) {
    table = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const list = [];
        if (row > 0) list.push((row - 1) * cols + col);
        if (row < rows - 1) list.push((row + 1) * cols + col);
        if (col > 0) list.push(row * cols + col - 1);
        if (col < cols - 1) list.push(row * cols + col + 1);
        table.push(list);
      }
    }
    NEIGHBOURS.set(key, table);
  }
  return table;
}

/**
 * The game grid stored as two flat row-major arrays:
 *   owners[r * cols + c] -> player id owning the cell (0 = empty)
 *   dots[r * cols + c]   -> number of dots on the cell
 * Games are square (size x size). Passing cols makes a rows x cols board of any size, used by the menu's
 * background; size is then the number of rows.
 */
export class Board {
  constructor(size = DEFAULT_SIZE, cols = null) {
    if (cols === null) {
      if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
        throw new RangeError(`board size must be between ${MIN_SIZE} and ${MAX_SIZE}, got ${size}`);
      }
      cols = size;
    } else if (![size, cols].every((n) => Number.isInteger(n) && n > 0)) {
      throw new RangeError(`board must be at least 1x1, got ${size}x${cols}`);
    }
    this.size = size;
    this.cols = cols;
    this.owners = new Int8Array(size * cols);
    this.dots = new Int32Array(size * cols);
    this.neighbours = neighbourTable(size, cols);
    this.blocked = null; // Uint8Array of blocked cells (Obstacles mode), or null
    this.lastFrames = [];
    this.recordFrames = true;
  }

  inBounds(row, col) {
    return row >= 0 && row < this.size && col >= 0 && col < this.cols;
  }

  index(row, col) {
    if (!Number.isInteger(row) || !Number.isInteger(col) || !this.inBounds(row, col)) {
      throw new RangeError(`(${row}, ${col}) is outside a ${this.size}x${this.cols} board`);
    }
    return row * this.cols + col;
  }

  ownerAt(row, col) {
    return this.owners[this.index(row, col)];
  }

  dotsAt(row, col) {
    return this.dots[this.index(row, col)];
  }

  neighbourPositions(row, col) {
    return this.neighbours[this.index(row, col)].map((i) => [Math.floor(i / this.cols), i % this.cols]);
  }

  /** Blocks cells (by index): nothing can be placed on them and bursts skip them. */
  setBlocked(indices) {
    const blocked = new Uint8Array(this.owners.length);
    for (const i of indices) {
      blocked[i] = 1;
      this.owners[i] = EMPTY;
      this.dots[i] = 0;
    }
    this.blocked = blocked;
    this.neighbours = neighbourTable(this.size, this.cols).map((list, i) =>
      blocked[i] ? [] : list.filter((j) => !blocked[j]),
    );
  }

  isBlocked(index) {
    return this.blocked !== null && this.blocked[index] === 1;
  }

  /** Indices of blocked cells. */
  blockedIndices() {
    const out = [];
    if (this.blocked) this.blocked.forEach((b, i) => b && out.push(i));
    return out;
  }

  emptyPositions() {
    if (!this.blocked) return this.positionsOwnedBy(EMPTY);
    const out = [];
    for (let i = 0; i < this.owners.length; i++) {
      if (this.owners[i] === EMPTY && !this.blocked[i]) out.push([Math.floor(i / this.cols), i % this.cols]);
    }
    return out;
  }

  positionsOwnedBy(playerId) {
    const out = [];
    for (let i = 0; i < this.owners.length; i++) {
      if (this.owners[i] === playerId) out.push([Math.floor(i / this.cols), i % this.cols]);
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
        this.lastFrames.push(this.snapshot(critical.map((i) => [Math.floor(i / this.cols), i % this.cols])));
      }
      if (finished) break;
    }
    return explosions;
  }

  snapshot(bursts = []) {
    return { bursts, owners: this.owners.slice(), dots: this.dots.slice() };
  }

  copy() {
    const clone = Object.create(Board.prototype);
    clone.size = this.size;
    clone.cols = this.cols;
    clone.owners = this.owners.slice();
    clone.dots = this.dots.slice();
    clone.neighbours = this.neighbours;
    clone.blocked = this.blocked; // never changes during a game, so it can be shared
    clone.lastFrames = [];
    clone.recordFrames = this.recordFrames;
    return clone;
  }

  equals(other) {
    return (
      other instanceof Board &&
      other.size === this.size &&
      other.cols === this.cols &&
      this.owners.every((v, i) => v === other.owners[i]) &&
      this.dots.every((v, i) => v === other.dots[i])
    );
  }
}
