// Rules and seat constants shared by the engine, the agents and the online code.

export const EMPTY = 0;
export const CRITICAL_MASS = 4;

export const DEFAULT_SIZE = 5;
export const MIN_SIZE = 4;
export const MAX_SIZE = 10;
export const STARTING_DOTS = 3;
export const MAX_CHAIN_WAVES = 1000;

export const DEFAULT_SEATS = [
  ["Red", "R"],
  ["Blue", "B"],
  ["Green", "G"],
  ["Yellow", "Y"],
];

export function seatName(seat) {
  return DEFAULT_SEATS[(seat - 1) % DEFAULT_SEATS.length][0];
}
