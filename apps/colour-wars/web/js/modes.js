/**
 * Game modes. Every client builds the same board from (mode, seed), so online games only send those two values.
 *   classic:    the original rules
 *   obstacles:  random blocked tiles (laid out symmetrically, so no seat is luckier): nothing can be placed on them
 *               and bursts don't reach them, so cells next to one lose that dot like cells at the edge do
 */
import { makeRng } from "./agents.js";

export const MODES = [
  { key: "classic", name: "Classic", description: "The original rules." },
  {
    key: "obstacles",
    name: "Obstacles",
    description: "Random blocked tiles: nothing can go on them and bursts can't reach them.",
  },
];

const OBSTACLE_SHARE = 0.12; // of the cells

export function findMode(key) {
  return MODES.find((m) => m.key === key) ?? MODES[0];
}

export function modeIndex(key) {
  return Math.max(0, MODES.findIndex((m) => m.key === key));
}

/** A random seed for a new game's layout. */
export function newSeed() {
  return Math.floor(Math.random() * 2 ** 32);
}

/** Sets up a new game's board for its mode. */
export function applyMode(game, mode, seed) {
  if (findMode(mode).key === "obstacles") {
    game.board.setBlocked(obstacleCells(game.board.size, game.board.cols, seed));
  }
}

/** Cell indices to block: about 12% of the board, in pairs mirrored through the centre. */
export function obstacleCells(rows, cols, seed) {
  const rng = makeRng(seed);
  const total = rows * cols;
  const target = Math.max(2, Math.round(total * OBSTACLE_SHARE));
  const blocked = new Set();
  for (let tries = 0; blocked.size < target && tries < total * 20; tries++) {
    const i = Math.floor(rng.random() * total);
    const mirror = total - 1 - i;
    if (blocked.has(i) || (mirror !== i && blocked.size + 2 > target + 1)) continue;
    blocked.add(i);
    blocked.add(mirror);
  }
  return [...blocked].sort((a, b) => a - b);
}
