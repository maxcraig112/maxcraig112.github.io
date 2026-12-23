/**
 * Colour Wars relay: a Worker that routes WebSockets to one Durable Object per room.
 * The relay knows nothing about the game rules; it seats players and bots, starts games and forwards moves in order.
 * Protocol: see ../web/js/protocol.js.
 *
 *   GET /rooms/new/ws?size=6&max=4   host: creates a room with a fresh code
 *   GET /rooms/ABCD/ws               join an existing room
 */
import { DurableObject } from "cloudflare:workers";

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

const MIN_SIZE = 4;
const MAX_SIZE = 10;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 4;
const CODE_LENGTH = 4;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MAX_BOT_DEPTH = 10;
const BOT_KEY_PATTERN = /^[a-z0-9_-]{1,24}$/;
const MAX_NAME_LENGTH = 16;
const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const MODES = ["classic", "obstacles"]; // keep in step with web/js/modes.js

type Message = Record<string, unknown> & { type: string };

interface Bot {
  seat: number;
  agent: string;
  depth: number;
}

interface Meta {
  code: string;
  size: number;
  maxPlayers: number;
  mode?: string; // game mode (classic when missing)
  seed?: number; // the running game's random seed: clients build the board (obstacles) from mode + seed
  hostSeat: number | null;
  started: boolean;
  bots: Bot[]; // seats the host filled with bots, each with its own agent and depth
  names?: Record<string, string>; // display names players chose, by seat
  tokens?: Record<string, string>; // each seat's browser id (?player=), to give a returning player their own seat
  order?: number[]; // seats of the running game, in turn order
  away?: number[]; // seats of the running game whose player disconnected and may rejoin
}

/** A display name with control characters removed and whitespace collapsed, or "" if nothing is left. */
function cleanName(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(/[\p{C}]/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(cleaned).slice(0, MAX_NAME_LENGTH).join("").trim();
}

/** Fisher-Yates shuffle with crypto randomness: the start message's seat order is the turn order. */
function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/rooms\/([A-Za-z]+)\/ws\/?$/);
    if (!match) {
      return new Response("Colour Wars relay. Connect a WebSocket to /rooms/new/ws or /rooms/<CODE>/ws.", {
        status: url.pathname === "/" ? 200 : 404,
      });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const creating = match[1].toLowerCase() === "new";
    const code = creating ? newCode() : match[1].toUpperCase();
    const target = new URL(request.url);
    target.searchParams.set("code", code);
    target.searchParams.set("create", creating ? "1" : "0");
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    return stub.fetch(new Request(target.toString(), request));
  },
};

export class Room extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const respond = () => new Response(null, { status: 101, webSocket: client });
    const reject = (message: string) => {
      server.send(JSON.stringify({ type: "error", message }));
      server.close(1000, "rejected");
      return respond();
    };

    let meta = await this.ctx.storage.get<Meta>("meta");
    if (url.searchParams.get("create") === "1") {
      if (meta) return reject("Room code clash, please try again.");
      const size = Number(url.searchParams.get("size"));
      const maxPlayers = Number(url.searchParams.get("max"));
      if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
        return reject(`Grid size must be between ${MIN_SIZE} and ${MAX_SIZE}.`);
      }
      if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_PLAYERS || maxPlayers > MAX_PLAYERS) {
        return reject(`Players must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
      }
      const mode = url.searchParams.get("mode") ?? "classic";
      if (!MODES.includes(mode)) return reject("Unknown game mode.");
      meta = {
        code: url.searchParams.get("code") ?? "",
        size,
        maxPlayers,
        mode,
        hostSeat: null,
        started: false,
        bots: [],
      };
    } else if (!meta) {
      return reject("No room with that code.");
    }

    const members = this.members(server);
    const token = url.searchParams.get("player") ?? "";
    const player = PLAYER_ID_PATTERN.test(token) ? token : "";
    if (meta.started) return this.rejoin(server, meta, members, player, respond, reject);
    const free = this.freeSeats(meta, members);
    if (free.length === 0) return reject("That room is full.");

    const seat = free[0];
    server.serializeAttachment({ seat });
    members.set(seat, server);
    if (meta.hostSeat === null) meta.hostSeat = seat;
    meta.tokens ??= {};
    if (player) meta.tokens[String(seat)] = player;
    await this.ctx.storage.put("meta", meta);

    this.send(server, { type: "welcome", code: meta.code, seat, host_seat: meta.hostSeat });
    this.broadcast(members, this.lobby(meta, members));
    return respond();
  }

  /**
   * Someone joining a game that is already running takes back the seat of a player who dropped out: the seat this
   * browser had if it is free, otherwise the first one. They get the game's log to replay; everyone else hears
   * "rejoined".
   */
  private async rejoin(
    server: WebSocket,
    meta: Meta,
    members: Map<number, WebSocket>,
    player: string,
    respond: () => Response,
    reject: (message: string) => Response,
  ): Promise<Response> {
    const away = (meta.away ?? []).filter((s) => !members.has(s));
    if (away.length === 0) return reject("That game has already started.");
    const seat = away.find((s) => player && meta.tokens?.[String(s)] === player) ?? away[0];
    server.serializeAttachment({ seat });
    members.set(seat, server);
    meta.away = away.filter((s) => s !== seat);
    meta.tokens ??= {};
    if (player) meta.tokens[String(seat)] = player;
    await this.ctx.storage.put("meta", meta);
    const log = await this.appendLog({ type: "rejoined", seat });

    this.send(server, { type: "welcome", code: meta.code, seat, host_seat: meta.hostSeat });
    this.send(server, {
      type: "resume",
      size: meta.size,
      mode: meta.mode ?? "classic",
      seed: meta.seed ?? 0,
      seats: meta.order ?? [],
      bots: this.botList(meta),
      names: this.names(meta, meta.order ?? []),
      log,
      present: [...members.keys()].sort(),
    });
    for (const [other, ws] of members) if (other !== seat) this.send(ws, { type: "rejoined", seat });
    return respond();
  }

  /** The running game's events (moves, leaves, rejoins), which a rejoining player replays. Returns the log. */
  private async appendLog(event: Message): Promise<Message[]> {
    const log = (await this.ctx.storage.get<Message[]>("log")) ?? [];
    log.push(event);
    await this.ctx.storage.put("log", log);
    return log;
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const seat = this.seatOf(ws);
    const meta = await this.ctx.storage.get<Meta>("meta");
    if (seat === null || !meta) return;
    let message: Message;
    try {
      message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
    } catch {
      return;
    }
    const members = this.members();

    if (message.type === "start") {
      if (seat !== meta.hostSeat) {
        this.send(ws, { type: "error", message: "Only the host can start the game." });
      } else if (members.size + meta.bots.length < MIN_PLAYERS) {
        this.send(ws, { type: "error", message: `Need at least ${MIN_PLAYERS} players.` });
      } else {
        const seats = shuffle([...members.keys(), ...meta.bots.map((b) => b.seat)]);
        meta.started = true;
        meta.order = seats;
        meta.seed = crypto.getRandomValues(new Uint32Array(1))[0];
        meta.away = []; // anyone still away from the last game is out of this one
        await this.ctx.storage.put("meta", meta);
        await this.ctx.storage.put("log", []);
        this.broadcast(members, {
          type: "start",
          size: meta.size,
          mode: meta.mode ?? "classic",
          seed: meta.seed,
          seats,
          bots: this.botList(meta),
          names: this.names(meta, [...members.keys()]),
        });
      }
    } else if (message.type === "to_lobby") {
      // host, after a game: reopen the room. Players who left are dropped; bots keep their seats.
      if (seat !== meta.hostSeat || !meta.started) return;
      meta.started = false;
      meta.order = [];
      meta.away = [];
      for (const key of Object.keys(meta.names ?? {})) if (!members.has(Number(key))) delete meta.names![key];
      for (const key of Object.keys(meta.tokens ?? {})) if (!members.has(Number(key))) delete meta.tokens![key];
      await this.ctx.storage.put("meta", meta);
      await this.ctx.storage.put("log", []);
      this.broadcast(members, this.lobby(meta, members));
    } else if (message.type === "set_mode") {
      if (seat !== meta.hostSeat || meta.started || typeof message.mode !== "string" || !MODES.includes(message.mode)) {
        return;
      }
      meta.mode = message.mode;
      await this.ctx.storage.put("meta", meta);
      this.broadcast(members, this.lobby(meta, members));
    } else if (message.type === "set_name") {
      if (meta.started) return;
      const name = cleanName(message.name);
      meta.names ??= {};
      if (name) meta.names[String(seat)] = name;
      else delete meta.names[String(seat)];
      await this.ctx.storage.put("meta", meta);
      this.broadcast(members, this.lobby(meta, members));
    } else if (message.type === "add_bot" || message.type === "remove_bot" || message.type === "kick") {
      await this.hostSeatChange(meta, members, seat, message);
    } else if (message.type === "move" && meta.started) {
      const [turn, row, col] = [message.turn, message.row, message.col].map(Number);
      if (![turn, row, col].every(Number.isInteger)) {
        this.send(ws, { type: "error", message: "Malformed move." });
        return;
      }
      let mover = seat;
      if (message.seat !== undefined && message.seat !== seat) {
        // the host moves for bots, and for anyone whose turn timer ran out
        const forBot = meta.bots.some((b) => b.seat === message.seat);
        const timedOut = message.timeout === true && (meta.order ?? []).includes(message.seat as number);
        if (seat !== meta.hostSeat || !(forBot || timedOut)) {
          this.send(ws, { type: "error", message: "You can only move for yourself." });
          return;
        }
        mover = message.seat as number;
      }
      const event = { type: "move", seat: mover, turn, row, col };
      await this.appendLog(event);
      this.broadcast(members, event);
    }
  }

  /** Lobby edits by the host: add_bot / remove_bot on a seat, or kick a player. Invalid requests are ignored. */
  private async hostSeatChange(
    meta: Meta,
    members: Map<number, WebSocket>,
    seat: number,
    message: Message,
  ): Promise<void> {
    const kind = message.type;
    const target = message.seat;
    if (seat !== meta.hostSeat || meta.started || typeof target !== "number") return;
    if (kind === "add_bot" && this.freeSeats(meta, members).includes(target)) {
      const agent = message.agent;
      const depth = Number.isInteger(message.depth) ? (message.depth as number) : 1;
      if (typeof agent !== "string" || !BOT_KEY_PATTERN.test(agent) || depth < 1 || depth > MAX_BOT_DEPTH) return;
      meta.bots.push({ seat: target, agent, depth });
    } else if (kind === "remove_bot" && meta.bots.some((b) => b.seat === target)) {
      meta.bots = meta.bots.filter((b) => b.seat !== target);
    } else if (kind === "kick" && members.has(target) && target !== seat) {
      const removed = members.get(target)!;
      members.delete(target);
      if (meta.names) delete meta.names[String(target)];
      if (meta.tokens) delete meta.tokens[String(target)];
      this.send(removed, { type: "closed", reason: "The host removed you from the room." });
      removed.serializeAttachment(null);
      try {
        removed.close(1000, "removed");
      } catch {
        // already closed
      }
    } else {
      return;
    }
    await this.ctx.storage.put("meta", meta);
    this.broadcast(members, this.lobby(meta, members));
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.leave(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.leave(ws);
  }

  private async leave(ws: WebSocket): Promise<void> {
    const seat = this.seatOf(ws);
    ws.serializeAttachment(null);
    try {
      ws.close(1000, "bye");
    } catch {
      // already closed
    }
    const meta = await this.ctx.storage.get<Meta>("meta");
    if (seat === null || !meta) return;
    const members = this.members(ws);

    if (members.size === 0) {
      await this.ctx.storage.deleteAll(); // room is gone; its code can be reused
      return;
    }
    if (seat === meta.hostSeat) {
      // the host owns the room: when they leave (lobby, mid-game or between games) it closes for everyone
      this.broadcast(members, { type: "closed", reason: "The host left." });
      for (const other of members.values()) {
        other.serializeAttachment(null);
        other.close(1000, "room closed");
      }
      await this.ctx.storage.deleteAll();
      return;
    }
    if (meta.started) {
      // keep their seat, name and id so they can rejoin with the room code
      if (meta.order?.includes(seat) && !meta.away?.includes(seat)) meta.away = [...(meta.away ?? []), seat];
      await this.ctx.storage.put("meta", meta);
      await this.appendLog({ type: "left", seat });
      this.broadcast(members, { type: "left", seat, host_seat: meta.hostSeat });
    } else {
      if (meta.names) delete meta.names[String(seat)];
      if (meta.tokens) delete meta.tokens[String(seat)];
      await this.ctx.storage.put("meta", meta);
      this.broadcast(members, this.lobby(meta, members));
    }
  }

  /** Seated sockets by seat number, optionally leaving one out (the socket that is closing). */
  private members(exclude?: WebSocket): Map<number, WebSocket> {
    const seats = new Map<number, WebSocket>();
    for (const ws of this.ctx.getWebSockets()) {
      const seat = ws === exclude ? null : this.seatOf(ws);
      if (seat !== null) seats.set(seat, ws);
    }
    return seats;
  }

  private freeSeats(meta: Meta, members: Map<number, WebSocket>): number[] {
    const free: number[] = [];
    for (let s = 1; s <= meta.maxPlayers; s++) {
      if (!members.has(s) && !meta.bots.some((b) => b.seat === s)) free.push(s);
    }
    return free;
  }

  private seatOf(ws: WebSocket): number | null {
    const attachment = ws.deserializeAttachment() as { seat?: number } | null;
    return attachment?.seat ?? null;
  }

  private lobby(meta: Meta, members: Map<number, WebSocket>): Message {
    return {
      type: "lobby",
      code: meta.code,
      size: meta.size,
      max_players: meta.maxPlayers,
      mode: meta.mode ?? "classic",
      host_seat: meta.hostSeat,
      seats: [...members.keys()].sort(),
      bots: this.botList(meta),
      names: this.names(meta, [...members.keys()]),
    };
  }

  /** Chosen names of the given seats, keyed by seat. */
  private names(meta: Meta, seats: number[]): Record<string, string> {
    const names: Record<string, string> = {};
    for (const seat of seats) {
      const name = meta.names?.[String(seat)];
      if (name) names[String(seat)] = name;
    }
    return names;
  }

  private botList(meta: Meta): Bot[] {
    return [...meta.bots].sort((a, b) => a.seat - b.seat);
  }

  private send(ws: WebSocket, message: Message): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // socket already gone; its close handler will clean up
    }
  }

  private broadcast(members: Map<number, WebSocket>, message: Message): void {
    for (const ws of members.values()) this.send(ws, message);
  }
}
