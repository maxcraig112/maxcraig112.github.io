/** Turns relay messages into game state. Kept free of the DOM so lockstep play can be tested in Node. */
import { seatName } from "./constants.js";
import { Game, makePlayer } from "./game.js";
import { applyMode } from "./modes.js";
import * as protocol from "./protocol.js";

function namesOf(message) {
  const names = new Map();
  for (const [seat, name] of Object.entries(message.names ?? {})) if (name) names.set(Number(seat), String(name));
  return names;
}

function botsOf(message) {
  const bots = new Map();
  for (const b of message.bots ?? []) bots.set(b.seat, { agent: b.agent, depth: b.depth });
  return bots;
}

/** Events: { kind: "move" | "left" | "start" | "lobby" | "closed" | "error", record?, seat?, text? } */
export class OnlineSession {
  constructor() {
    this.seat = null;
    this.hostSeat = null;
    this.code = "";
    this.size = 5;
    this.maxPlayers = 2;
    this.mode = "classic";
    this.lobbySeats = [];
    this.lobbyBots = new Map(); // seat -> { agent, depth }
    this.botSeats = new Map(); // bots in the running game
    this.names = new Map(); // seat -> chosen display name
    this.game = null;
    this.pendingSeat = null; // seat whose move we sent and are waiting to see echoed
  }

  get pendingMove() {
    return this.pendingSeat !== null;
  }

  get isHost() {
    return this.seat !== null && this.seat === this.hostSeat;
  }

  get myTurn() {
    return this.turnOf(this.seat);
  }

  /** The bot seat whose move this client should compute now (only the host runs bots), else null. */
  get botToMove() {
    if (!this.isHost || !this.game || this.game.isOver()) return null;
    const seat = this.game.currentPlayer.id;
    return this.botSeats.has(seat) && this.turnOf(seat) ? seat : null;
  }

  turnOf(seat) {
    const game = this.game;
    return Boolean(game && !game.isOver() && !this.pendingMove && game.currentPlayer.id === seat);
  }

  /** The name a player chose, or their seat's colour. */
  nameOf(seat) {
    return this.names.get(seat) ?? seatName(seat);
  }

  playerLabel(seat) {
    return this.botSeats.has(seat) ? `${seatName(seat)} (bot)` : this.nameOf(seat);
  }

  apply(message) {
    switch (message.type) {
      case "welcome":
        this.seat = message.seat;
        this.hostSeat = message.host_seat;
        this.code = message.code;
        return null;
      case "lobby":
        this.code = message.code;
        this.size = message.size;
        this.maxPlayers = message.max_players;
        this.mode = message.mode ?? "classic";
        this.hostSeat = message.host_seat;
        this.lobbySeats = [...message.seats];
        this.lobbyBots = botsOf(message);
        this.names = namesOf(message);
        return { kind: "lobby" };
      case "start":
        this.beginGame(message);
        this.lobbySeats = message.seats.filter((s) => !this.botSeats.has(s));
        return { kind: "start" };
      case "resume": {
        // we rejoined a running game: rebuild it by replaying everything that happened, in order
        this.beginGame(message);
        for (const event of message.log ?? []) {
          if (event.type === "move") this.applyMove(event);
          else this.setAway(event.seat, event.type === "left");
        }
        this.pendingSeat = null;
        this.lobbySeats = [...(message.present ?? [])];
        return { kind: "start" };
      }
      case "move":
        return this.applyMove(message);
      case "left": {
        this.hostSeat = message.host_seat ?? this.hostSeat;
        const seat = message.seat;
        this.lobbySeats = this.lobbySeats.filter((s) => s !== seat);
        this.setAway(seat, true);
        return { kind: "left", seat, text: `${this.nameOf(seat)} left the game` };
      }
      case "rejoined": {
        const seat = message.seat;
        if (!this.lobbySeats.includes(seat)) this.lobbySeats = [...this.lobbySeats, seat].sort();
        this.setAway(seat, false);
        return { kind: "rejoined", seat, text: `${this.nameOf(seat)} rejoined` };
      }
      case "closed":
        return { kind: "closed", text: message.reason ?? "The room closed." };
      case "error":
        return { kind: "error", text: message.message ?? "Something went wrong." };
      default:
        return null;
    }
  }

  /** A new game from a start (or resume) message: seats in turn order, bots and names. */
  beginGame(message) {
    this.size = message.size;
    this.botSeats = botsOf(message);
    if (message.names) this.names = namesOf(message);
    this.lobbyBots = new Map(this.botSeats);
    const players = message.seats.map((s) => makePlayer(s, this.playerLabel(s), seatName(s)[0], "network"));
    this.game = new Game(players, this.size);
    this.mode = message.mode ?? this.mode;
    applyMode(this.game, this.mode, message.seed ?? 0);
    this.pendingSeat = null;
  }

  setAway(seat, away) {
    if (this.game && this.game.players.some((p) => p.id === seat)) this.game.setAway(seat, away);
  }

  applyMove(message) {
    const game = this.game;
    const seat = message.seat;
    if (!game || game.isOver()) return null;
    const move = [message.row, message.col];
    if (message.turn !== game.turn || game.currentPlayer.id !== seat || !game.isLegal(move)) {
      if (seat === this.pendingSeat) this.pendingSeat = null;
      return null; // every client rejects the same stale/invalid move, so boards stay in sync
    }
    this.pendingSeat = null; // the turn has moved on, so anything we sent is settled
    return { kind: "move", record: game.step(move), seat };
  }

  /** Builds our move, or (host only) a bot seat's move, and marks it as waiting for the echo. */
  moveMessage(move, seat = null, timeout = false) {
    this.pendingSeat = seat ?? this.seat;
    return protocol.move(this.game.turn, move[0], move[1], seat, timeout);
  }
}
