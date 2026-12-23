import { Board } from "./board.js";
import { DEFAULT_SIZE, STARTING_DOTS } from "./constants.js";

export class IllegalMoveError extends Error {}

/**
 * A player is plain data: { id, name, symbol, kind, agent? }.
 *   kind "human":   moves come from the screen
 *   kind "agent":   a bot; agent = { key, depth } (see agents.js)
 *   kind "network": a seat in an online game; every move (ours included) arrives from the relay
 * Turn state (placed / eliminated) lives in the Game so clones for search stay independent.
 */
export function makePlayer(id, name, symbol, kind = "human", agent = null) {
  if (!Number.isInteger(id) || id <= 0) throw new RangeError("player id must be a positive integer (0 means empty)");
  return { id, name, symbol, kind, agent };
}

export function requiresInput(player) {
  return player.kind !== "agent";
}

/**
 * Turn order and rules:
 *   - A player's first move places a new tile with 3 dots on any empty cell.
 *   - Every later move adds one dot to a cell they own.
 *   - A cell with 4 dots bursts: it empties and each orthogonal neighbour gains (dots - 3) dots
 *     and switches to the bursting player's colour. Bursts can chain.
 *   - A player who has placed and then owns no tiles is eliminated; the last one standing wins.
 */
export class Game {
  constructor(players, boardSize = DEFAULT_SIZE) {
    if (players.length < 2) throw new RangeError("Colour Wars needs at least two players");
    if (new Set(players.map((p) => p.id)).size !== players.length) throw new RangeError("player ids must be unique");
    this.players = players;
    this.board = new Board(boardSize);
    this.currentIndex = 0;
    this.turn = 0;
    this.winnerIndex = -1;
    this.placed = new Uint8Array(players.length);
    this.out = new Uint8Array(players.length);
    this.away = new Uint8Array(players.length); // online players who disconnected: skipped, tiles shown grey
    this.history = [];
  }

  get currentPlayer() {
    return this.players[this.currentIndex];
  }

  get winner() {
    return this.winnerIndex < 0 ? null : this.players[this.winnerIndex];
  }

  indexOf(playerId) {
    const index = this.players.findIndex((p) => p.id === playerId);
    if (index < 0) throw new RangeError(`no player with id ${playerId}`);
    return index;
  }

  playerById(playerId) {
    return this.players[this.indexOf(playerId)];
  }

  hasPlaced(playerId) {
    return this.placed[this.indexOf(playerId)] === 1;
  }

  isAway(playerId) {
    return this.away[this.indexOf(playerId)] === 1;
  }

  isAlive(playerId) {
    return this.out[this.indexOf(playerId)] === 0;
  }

  alivePlayers() {
    return this.players.filter((_, i) => !this.out[i]);
  }

  isOver() {
    return this.winnerIndex >= 0;
  }

  legalMoves(player = this.currentPlayer) {
    const i = this.indexOf(player.id);
    if (this.isOver() || this.out[i]) return [];
    return this.placed[i] ? this.board.positionsOwnedBy(player.id) : this.board.emptyPositions();
  }

  isLegal(move, player = this.currentPlayer) {
    if (!Array.isArray(move) || move.length !== 2) return false;
    const [row, col] = move;
    if (!Number.isInteger(row) || !Number.isInteger(col) || !this.board.inBounds(row, col)) return false;
    const i = this.indexOf(player.id);
    if (this.isOver() || this.out[i]) return false;
    const index = row * this.board.cols + col;
    const owner = this.board.owners[index];
    return this.placed[i] ? owner === player.id : owner === 0 && !this.board.isBlocked(index);
  }

  /** Applies a move for the current player and advances the turn. Returns the move record. */
  step(move) {
    const player = this.currentPlayer;
    if (!this.isLegal(move, player)) throw new IllegalMoveError(`${player.name} cannot play ${JSON.stringify(move)}`);
    const [row, col] = move;
    const placement = !this.placed[this.currentIndex];
    const explosions = placement
      ? this.board.place(row, col, player.id, STARTING_DOTS)
      : this.board.addDot(row, col, player.id);
    this.placed[this.currentIndex] = 1;
    const record = {
      turn: this.turn,
      playerId: player.id,
      move: [row, col],
      explosions,
      placement,
      blocked: this.board.blocked,
      frames: this.board.lastFrames,
    };
    this.history.push(record);
    this.updateEliminations();
    this.advanceTurn();
    return record;
  }

  updateEliminations() {
    this.players.forEach((player, i) => {
      if (this.placed[i] && !this.out[i] && this.board.tileCount(player.id) === 0) this.out[i] = 1;
    });
    // an away player who never placed has nothing on the board, so they can't stop someone winning
    const contenders = [];
    this.players.forEach((_, i) => !this.out[i] && !(this.away[i] && !this.placed[i]) && contenders.push(i));
    const everyoneStarted = this.players.every((_, i) => this.placed[i] || this.out[i] || this.away[i]);
    if (contenders.length === 1 && everyoneStarted) this.winnerIndex = contenders[0];
  }

  /**
   * Marks an online player as away (disconnected) or back. Away players keep their tiles (drawn grey, still
   * capturable) but their turns are skipped until they rejoin.
   */
  setAway(playerId, away) {
    const index = this.indexOf(playerId);
    if (this.isOver() || this.out[index] || Boolean(this.away[index]) === away) return;
    this.away[index] = away ? 1 : 0;
    this.updateEliminations();
    if (away && this.currentIndex === index && !this.isOver()) this.moveToNextAlive();
  }

  advanceTurn() {
    this.turn += 1;
    if (!this.isOver()) this.moveToNextAlive();
  }

  moveToNextAlive() {
    for (let n = 0; n < this.players.length; n++) {
      this.currentIndex = (this.currentIndex + 1) % this.players.length;
      if (!this.out[this.currentIndex] && !this.away[this.currentIndex]) return;
    }
  }

  /** Independent copy for search-based agents. Frames are not recorded unless asked for. */
  clone(recordFrames = false) {
    const child = Object.create(Game.prototype);
    child.players = this.players;
    child.board = this.board.copy();
    child.board.recordFrames = recordFrames;
    child.currentIndex = this.currentIndex;
    child.turn = this.turn;
    child.winnerIndex = this.winnerIndex;
    child.placed = this.placed.slice();
    child.out = this.out.slice();
    child.away = this.away.slice();
    child.history = [];
    return child;
  }

  simulate(move) {
    const child = this.clone();
    child.step(move);
    return child;
  }

  /** Tiles owned per player id. */
  scores() {
    const scores = new Map();
    for (const player of this.players) scores.set(player.id, this.board.tileCount(player.id));
    return scores;
  }

  /** Plain data for handing the position to the bot worker. */
  toJSON() {
    return {
      players: this.players,
      size: this.board.size,
      owners: Array.from(this.board.owners),
      dots: Array.from(this.board.dots),
      currentIndex: this.currentIndex,
      turn: this.turn,
      winnerIndex: this.winnerIndex,
      placed: Array.from(this.placed),
      out: Array.from(this.out),
      away: Array.from(this.away),
      blocked: this.board.blockedIndices(),
    };
  }

  static fromJSON(data) {
    const game = new Game(data.players, data.size);
    if (data.blocked?.length) game.board.setBlocked(data.blocked);
    game.board.owners.set(data.owners);
    game.board.dots.set(data.dots);
    game.currentIndex = data.currentIndex;
    game.turn = data.turn;
    game.winnerIndex = data.winnerIndex;
    game.placed.set(data.placed);
    game.out.set(data.out);
    if (data.away) game.away.set(data.away);
    return game;
  }
}
