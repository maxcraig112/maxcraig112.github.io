/**
 * JSON messages exchanged with the relay. ../../relay/src/index.ts implements the same protocol.
 *
 * Connect:  <relay>/rooms/new/ws?size=6&max=4&mode=obstacles   (host: creates a room; mode defaults to classic)
 *           <relay>/rooms/ABCD/ws               (join)
 *
 * Client -> relay
 *   {"type": "start"}                                host only; starts (or restarts) with everyone connected
 *   {"type": "move", "turn": 7, "row": 2, "col": 3}
 *   {"type": "move", "turn": 8, "row": 0, "col": 1, "seat": 3}    host only: a move for a bot seat
 *   {"type": "move", ..., "seat": 2, "timeout": true}             host only: a random move for a player whose
 *        20 second turn ran out (the host's clock decides)
 *   {"type": "add_bot", "seat": 3, "agent": "cell", "depth": 3}   host, lobby only
 *   {"type": "remove_bot", "seat": 3} / {"type": "kick", "seat": 2}  host, lobby only
 *   {"type": "set_name", "name": "Max"}              lobby only; "" goes back to the seat's colour name
 *   {"type": "to_lobby"}                             host only, after a game: everyone goes back to the lobby
 *   {"type": "set_mode", "mode": "obstacles"}         host, lobby only (modes: see modes.js)
 *
 * Relay -> client
 *   {"type": "welcome", "code": "ABCD", "seat": 2, "host_seat": 1}
 *   {"type": "lobby", "code", "size", "max_players", "mode", "host_seat", "seats": [1, 2],
 *    "bots": [{"seat": 3, "agent": "cell", "depth": 3}], "names": {"1": "Max"}}
 *        (also sent when the host takes everyone back to the lobby after a game)
 *   {"type": "start", "size": 6, "mode": "obstacles", "seed": 1234, "seats": [2, 3, 1], "bots": [...], "names": {...}}
 *        seats are in turn order, shuffled by the relay so a random player goes first; every client builds the
 *        same board from mode + seed (e.g. where the obstacles go)
 *   {"type": "move", "seat": 2, "turn": 7, "row": 2, "col": 3}    echoed to everyone, sender included
 *   {"type": "left", "seat": 3, "host_seat": 1}                     a player dropped out of a running game: their
 *        turns are skipped and their tiles go grey until they rejoin
 *   {"type": "rejoined", "seat": 3}                                 they came back (joined with the room code)
 *   {"type": "resume", "size", "mode", "seed", "seats", "bots", "names", "present": [1, 3],
 *    "log": [{"type": "move", ...}, {"type": "left", "seat": 3}, {"type": "rejoined", "seat": 3}]}
 *        sent instead of start to someone rejoining: replay the log to rebuild the game
 *        (joining a running game takes back a dropped player's seat, preferring the one this browser had: ?player=ID)
 *   {"type": "closed", "reason": "..."}                             the host left (the room closes), or you were removed
 *   {"type": "error", "message": "..."}
 *
 * Every client runs the same deterministic Game and applies moves in the order the relay sends them, so all boards
 * stay identical. A move whose seat or turn does not match the local game is ignored by everyone.
 * In the lobby the host can put bots in empty seats and remove players. The host's client computes the bots' moves.
 */
import { MAX_SIZE, MIN_SIZE } from "./constants.js";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const CODE_LENGTH = 4;
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const MAX_BOT_DEPTH = 10;
const BOT_KEY_PATTERN = /^[a-z0-9_-]{1,24}$/;

export function encode(message) {
  return JSON.stringify(message);
}

export function decode(text) {
  const message = JSON.parse(text);
  if (message === null || typeof message !== "object" || Array.isArray(message) || typeof message.type !== "string") {
    throw new TypeError(`not a protocol message: ${text}`);
  }
  return message;
}

export function normaliseCode(text) {
  return [...String(text).toUpperCase()].filter((ch) => CODE_ALPHABET.includes(ch)).join("").slice(0, CODE_LENGTH);
}

export function isValidCode(code) {
  return typeof code === "string" && code.length === CODE_LENGTH && [...code].every((ch) => CODE_ALPHABET.includes(ch));
}

/** Validates the bot settings in an add_bot message. Throws if they are malformed. */
export function parseBot(agent, depth) {
  if (typeof agent !== "string" || !BOT_KEY_PATTERN.test(agent)) throw new RangeError(`'${agent}' is not a bot name`);
  const d = Number.isInteger(depth) ? depth : 1;
  if (d < 1 || d > MAX_BOT_DEPTH) throw new RangeError(`bot depth must be between 1 and ${MAX_BOT_DEPTH}`);
  return { agent, depth: d };
}

export function hostPath(size, maxPlayers, mode = "classic") {
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new RangeError(`size must be between ${MIN_SIZE} and ${MAX_SIZE}`);
  }
  if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
    throw new RangeError(`max players must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}`);
  }
  return `/rooms/new/ws?size=${size}&max=${maxPlayers}&mode=${encodeURIComponent(mode)}`;
}

export function joinPath(code) {
  if (!isValidCode(code)) throw new RangeError(`'${code}' is not a room code`);
  return `/rooms/${code}/ws`;
}

export const MAX_NAME_LENGTH = 16;

/** A display name with control characters removed and whitespace collapsed (the relay applies the same rule). */
export function cleanName(value) {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(/[\p{C}]/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(cleaned).slice(0, MAX_NAME_LENGTH).join("").trim();
}

export const start = () => ({ type: "start" });
export const setMode = (mode) => ({ type: "set_mode", mode });
export const toLobby = () => ({ type: "to_lobby" });
export const setName = (name) => ({ type: "set_name", name: cleanName(name) });
export const addBot = (seat, agent, depth) => ({ type: "add_bot", seat, agent, depth });
export const removeBot = (seat) => ({ type: "remove_bot", seat });
export const kick = (seat) => ({ type: "kick", seat });

export const TURN_SECONDS = 20;

export function move(turn, row, col, seat = null, timeout = false) {
  const message = { type: "move", turn, row, col };
  if (seat !== null && seat !== undefined) message.seat = seat;
  if (timeout) message.timeout = true;
  return message;
}
