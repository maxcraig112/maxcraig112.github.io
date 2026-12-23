/**
 * Automated players. Every agent has chooseMove(game) -> [row, col] for game.currentPlayer, built from
 * game.legalMoves() and game.simulate(). The registry at the bottom is what the menus, URL line-ups and the
 * online lobby build bots from; its keys ("random", "greedy", "cell", "orb") are also the relay protocol's.
 */
import { EMPTY } from "./constants.js";
import { Game } from "./game.js";

export const DEFAULT_DEPTH = 5;
export const WIN_SCORE = 1_000_000;

/** Small seedable PRNG (mulberry32). Without a seed it starts from a random state. */
export function makeRng(seed) {
  let state = (seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random: next,
    choice(items) {
      if (items.length === 0) throw new RangeError("cannot choose from an empty list");
      return items[Math.floor(next() * items.length)];
    },
  };
}

export class RandomAgent {
  constructor(playerId, { seed } = {}) {
    this.playerId = playerId;
    this.rng = makeRng(seed);
  }

  chooseMove(game) {
    return this.rng.choice(game.legalMoves());
  }
}

/** Picks the move that maximises (own tiles - opponent tiles) one ply ahead, winning immediately if possible. */
export class GreedyAgent {
  constructor(playerId, { seed } = {}) {
    this.playerId = playerId;
    this.rng = makeRng(seed);
  }

  evaluate(game) {
    const winner = game.winner;
    if (winner) return winner.id === this.playerId ? Infinity : -Infinity;
    let own = 0;
    let others = 0;
    for (const [id, tiles] of game.scores()) {
      if (id === this.playerId) own = tiles;
      else others += tiles;
    }
    return own - others;
  }

  chooseMove(game) {
    const scored = game.legalMoves().map((move) => [this.evaluate(game.simulate(move)), move]);
    const best = Math.max(...scored.map(([score]) => score));
    return this.rng.choice(scored.filter(([score]) => score === best).map(([, move]) => move));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Opening placement for search agents. The first move can go on any empty cell, so searching it is by far the
// most expensive move (every player's placement multiplies the tree; a 10x10 board has 100 choices each).
// Instead the agent places at random on a "safe" cell: off the edge, not orthogonally next to any tile, and if
// possible at least 2 cells from every other tile (diagonals included).

/** Empty cells in order of preference, relaxing the rules only when nothing qualifies:
 *  off-edge and not touching a tile -> not touching a tile -> off-edge -> any empty cell. */
export function openingCandidates(game) {
  const board = game.board;
  const empty = board.emptyPositions();
  const last = board.size - 1;
  const offEdge = ([r, c]) => r > 0 && r < last && c > 0 && c < last;
  const isolated = ([r, c]) => board.neighbourPositions(r, c).every(([nr, nc]) => board.ownerAt(nr, nc) === EMPTY);
  for (const rule of [(cell) => offEdge(cell) && isolated(cell), isolated, offEdge]) {
    const cells = empty.filter(rule);
    if (cells.length) return cells;
  }
  return empty;
}

export const MIN_GAP = 2;

/** The cells at least `gap` steps from every tile, diagonals included. Falls back to all the given cells. */
export function spacedFromTiles(game, cells, gap = MIN_GAP) {
  const board = game.board;
  const tiles = [];
  for (let i = 0; i < board.owners.length; i++) {
    if (board.owners[i] !== EMPTY) tiles.push([Math.floor(i / board.cols), i % board.cols]);
  }
  const spaced = cells.filter(([r, c]) => tiles.every(([tr, tc]) => Math.max(Math.abs(r - tr), Math.abs(c - tc)) >= gap));
  return spaced.length ? spaced : cells;
}

export function openingMove(game, rng) {
  return rng.choice(spacedFromTiles(game, openingCandidates(game)));
}

// ---------------------------------------------------------------------------------------------------------------

/** Number of cells owned by the player minus the number owned by their opponents. */
export function cellEval(game, playerId) {
  let score = 0;
  for (const owner of game.board.owners) {
    if (owner === playerId) score++;
    else if (owner !== EMPTY) score--;
  }
  return score;
}

/** Total dots (orbs) owned by the player minus those owned by their opponents. */
export function orbEval(game, playerId) {
  const { owners, dots } = game.board;
  let score = 0;
  for (let i = 0; i < owners.length; i++) {
    if (owners[i] === playerId) score += dots[i];
    else if (owners[i] !== EMPTY) score -= dots[i];
  }
  return score;
}

const EXACT = 0;
const LOWER = 1;
const UPPER = 2;

/**
 * Depth-limited minimax with alpha-beta pruning, a transposition table and heuristic move ordering.
 * The agent is the maximiser; every opponent is treated as a minimiser, so it also works with more than two players.
 * The opening placement is not searched: it goes on a random cell away from the edge and other tiles.
 */
export class MinimaxAgent {
  constructor(playerId, strategy, { depth = DEFAULT_DEPTH, seed } = {}) {
    if (!Number.isInteger(depth) || depth < 1) throw new RangeError("depth must be at least 1");
    this.playerId = playerId;
    this.strategy = strategy;
    this.depth = depth;
    this.rng = makeRng(seed);
    this.cache = new Map();
    this.lastStats = { nodes: 0, cacheHits: 0, cutoffs: 0, seconds: 0 };
  }

  chooseMove(game) {
    const start = performance.now();
    this.cache.clear();
    this.lastStats = { nodes: 0, cacheHits: 0, cutoffs: 0, seconds: 0 };
    if (!game.hasPlaced(game.currentPlayer.id)) {
      const move = openingMove(game, this.rng);
      this.lastStats.seconds = (performance.now() - start) / 1000;
      return move;
    }

    let bestMoves = [];
    let bestValue = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;
    for (const [move, child] of this.orderedChildren(game, true)) {
      const value = this.search(child, this.depth - 1, alpha, beta);
      if (value > bestValue) {
        bestValue = value;
        bestMoves = [move];
      } else if (value === bestValue) {
        bestMoves.push(move);
      }
      alpha = bestValue - 0.5; // scores are integers: keeps ties exact so they can be broken randomly
    }
    this.lastStats.seconds = (performance.now() - start) / 1000;
    return this.rng.choice(bestMoves);
  }

  evaluate(game, depthLeft) {
    const winner = game.winner;
    if (winner) {
      const score = WIN_SCORE + depthLeft;
      return winner.id === this.playerId ? score : -score;
    }
    if (!game.isAlive(this.playerId)) return -WIN_SCORE - depthLeft;
    return this.strategy(game, this.playerId);
  }

  search(game, depth, alpha, beta) {
    this.lastStats.nodes++;
    if (depth === 0 || game.isOver()) return this.evaluate(game, depth);

    const key = stateKey(game);
    const entry = this.cache.get(key);
    if (entry && entry.depth >= depth) {
      this.lastStats.cacheHits++;
      if (entry.bound === EXACT) return entry.value;
      if (entry.bound === LOWER) alpha = Math.max(alpha, entry.value);
      else beta = Math.min(beta, entry.value);
      if (alpha >= beta) return entry.value;
    }

    const originalAlpha = alpha;
    const originalBeta = beta;
    const maximising = game.currentPlayer.id === this.playerId;
    let best = maximising ? -Infinity : Infinity;
    for (const [, child] of this.orderedChildren(game, maximising)) {
      const value = this.search(child, depth - 1, alpha, beta);
      if (maximising) {
        best = Math.max(best, value);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, value);
        beta = Math.min(beta, best);
      }
      if (alpha >= beta) {
        this.lastStats.cutoffs++;
        break;
      }
    }

    const bound = best <= originalAlpha ? UPPER : best >= originalBeta ? LOWER : EXACT;
    this.cache.set(key, { depth, value: best, bound });
    return best;
  }

  orderedChildren(game, maximising) {
    const children = game.legalMoves().map((move) => {
      const child = game.simulate(move);
      return [move, child, this.evaluate(child, 0)];
    });
    children.sort(maximising ? (a, b) => b[2] - a[2] : (a, b) => a[2] - b[2]);
    return children;
  }
}

function stateKey(game) {
  const { owners, dots } = game.board;
  let key = String.fromCharCode(game.currentIndex + 65);
  for (let i = 0; i < game.players.length; i++) key += game.placed[i] ? (game.out[i] ? "3" : "1") : game.out[i] ? "2" : "0";
  key += String.fromCharCode(...owners.map((o) => o + 48));
  key += String.fromCharCode(...dots.map((d) => d + 48));
  return key;
}

// ---------------------------------------------------------------------------------------------------------------
// Registry

const ENTRIES = [
  {
    key: "random",
    displayName: "Random",
    description: "Plays any legal move at random.",
    takesDepth: false,
    create: (playerId, options) => new RandomAgent(playerId, options),
  },
  {
    key: "greedy",
    displayName: "Greedy",
    description: "Grabs the most tiles it can this turn.",
    takesDepth: false,
    create: (playerId, options) => new GreedyAgent(playerId, options),
  },
  {
    key: "cell",
    displayName: "Cell Minimax",
    description: "Looks ahead with minimax, scoring by tiles owned.",
    takesDepth: true,
    create: (playerId, options) => new MinimaxAgent(playerId, cellEval, options),
  },
  {
    key: "orb",
    displayName: "Orb Minimax",
    description: "Looks ahead with minimax, scoring by dots owned.",
    takesDepth: true,
    create: (playerId, options) => new MinimaxAgent(playerId, orbEval, options),
  },
];

export function allEntries() {
  return ENTRIES;
}

export function findEntry(key) {
  return ENTRIES.find((e) => e.key === String(key).toLowerCase()) ?? null;
}

export function getEntry(key) {
  const entry = findEntry(key);
  if (!entry) throw new RangeError(`unknown agent '${key}' (choose from ${ENTRIES.map((e) => e.key).join(", ")})`);
  return entry;
}

export function buildAgent(key, playerId, depth = null, seed = undefined) {
  const entry = getEntry(key);
  return entry.create(playerId, entry.takesDepth ? { depth: depth || DEFAULT_DEPTH, seed } : { seed });
}

/** Runs one bot decision from plain data (what the worker receives). */
export function computeMove({ game, playerId, key, depth, seed }) {
  return buildAgent(key, playerId, depth, seed).chooseMove(Game.fromJSON(game));
}

// ---------------------------------------------------------------------------------------------------------------
// Player specs ("human", "random", "greedy", "cell:5", "orb:3"), used by the ?players= line-up in the page URL.

export function availableSpecs() {
  return ["human", ...ENTRIES.map((e) => e.key + (e.takesDepth ? "[:depth]" : ""))].join(", ");
}

export function parsePlayerSpec(text) {
  const [kind, ...rest] = String(text).trim().toLowerCase().split(":");
  const depth = rest.join(":");
  if (kind === "human" && !depth) return { kind, depth: null };
  const entry = findEntry(kind);
  if (!entry) throw new RangeError(`unknown player '${text}' (choose from ${availableSpecs()})`);
  if (!entry.takesDepth) {
    if (depth) throw new RangeError(`'${kind}' does not take a depth`);
    return { kind, depth: null };
  }
  if (depth && !(/^\d+$/.test(depth) && Number(depth) >= 1)) {
    throw new RangeError(`depth in '${text}' must be a positive integer`);
  }
  return { kind, depth: depth ? Number(depth) : DEFAULT_DEPTH };
}
