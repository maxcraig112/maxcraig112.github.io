/** Online multiplayer screens: connecting, the lobby, the networked game and its result. */
import { findEntry } from "./agents.js";
import { chooseBotMove } from "./bots.js";
import { seatName } from "./constants.js";
import { GameView } from "./graphics.js";
import { botChoice as defaultBotChoice, botPicker, modeRow, nameSetup, sizeLabel } from "./menus.js";
import { findMode } from "./modes.js";
import { saveName, savedName } from "./profile.js";
import * as protocol from "./protocol.js";
import { LeaveGame, centredRect, fillCircle, fillRoundRect, strokeRoundRect } from "./screen.js";
import { OnlineSession } from "./session.js";
import * as sound from "./sound.js";
import * as theme from "./theme.js";
import { messageScreen } from "./ui.js";

const CENTRE_X = theme.CENTRE_X;

class RoomClosed extends Error {}

/** Applies every waiting message; throws RoomClosed with a reason if the room or connection ended. */
function drain(connection, session) {
  const events = [];
  for (const message of connection.poll()) {
    const event = session.apply(message);
    if (!event) continue;
    if (event.kind === "closed" || event.kind === "error") throw new RoomClosed(event.text);
    events.push(event);
  }
  if (connection.status === "closed") throw new RoomClosed(connection.error || "Disconnected from the relay.");
  return events;
}

const RESULT_PAUSE = 4; // seconds the winner shows before the host's client takes everyone back to the lobby

/** Connect -> lobby -> game -> result -> lobby ..., until the player leaves or the room closes. */
export async function runRoom(ui, connection, botChoice = null) {
  const session = new OnlineSession();
  const bots = botChoice ?? defaultBotChoice();
  const view = new GameView(ui.screen);
  try {
    try {
      for (;;) {
        await lobby(ui, connection, session, bots);
        await play(connection, session, view);
        if (!(await result(connection, session, view))) return;
      }
    } catch (error) {
      if (!(error instanceof RoomClosed)) throw error;
      await messageScreen(ui, "Room closed", error.message);
    }
  } finally {
    connection.close();
  }
}

/** A link that opens the game straight into this room. */
export function inviteLink(code) {
  const url = new URL(window.location.href);
  const relay = url.searchParams.get("relay");
  url.search = "";
  url.hash = "";
  if (relay) url.searchParams.set("relay", relay);
  url.searchParams.set("join", code);
  return url.toString();
}

/** Waits in the lobby until the host starts. Leave / Esc throws LeaveGame. */
async function lobby(ui, connection, session, botChoice) {
  let sentName = false;
  for (;;) {
    let addBotSeat = null;
    let rename = false;
    for (const event of drain(connection, session)) if (event.kind === "start") return;
    if (!sentName && session.seat !== null && connection.status === "open") {
      sentName = true;
      if (savedName()) connection.send(protocol.setName(savedName()));
    }
    ui.begin();
    if (session.seat === null) {
      ui.title("Connecting...", 260);
    } else {
      ui.text("ROOM CODE", ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 70]);
      ui.text(session.code, ui.codeFont, theme.TEXT, [CENTRE_X, 115]);
      ui.copyButton("Copy link", [CENTRE_X + 160, 115], 120, 36, inviteLink(session.code));
      const taken = session.lobbySeats.length + session.lobbyBots.size;
      ui.text(`${sizeLabel(session.size)} grid  -  ${taken}/${session.maxPlayers} players`, ui.smallFont,
        theme.MUTED_TEXT, [CENTRE_X, 160]);
      for (let i = 0; i < session.maxPlayers; i++) {
        const seat = i + 1;
        const action = lobbyRow(ui, connection, session, seat, 210 + i * 54);
        if (action === "add_bot") addBotSeat = seat;
        if (action === "rename") rename = true;
      }
      if (session.isHost) {
        const mode = modeRow(ui, session.mode, 418);
        if (mode !== session.mode) {
          session.mode = mode; // shown straight away; the relay's lobby message confirms it
          connection.send(protocol.setMode(mode));
        }
      } else {
        ui.text(`Mode: ${findMode(session.mode).name}`, ui.bodyFont, theme.TEXT, [CENTRE_X, 418]);
      }
      let hint;
      if (session.isHost) {
        const ready = taken >= protocol.MIN_PLAYERS;
        if (ui.button("Start", [CENTRE_X + 120, 500], 200, 48, ready, true)) connection.send(protocol.start());
        hint = ready ? "Share the code, then press Start" : "Share the code with your friends";
      } else {
        hint = "Waiting for the host to start";
      }
      ui.text(hint, ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 458]);
    }
    if (ui.button("Leave", [session.isHost ? CENTRE_X - 120 : CENTRE_X, 500], 200)) throw new LeaveGame();
    await ui.end();
    if (rename) {
      try {
        const name = await nameSetup(ui, session.names.get(session.seat) ?? savedName());
        saveName(name);
        connection.send(protocol.setName(name));
      } catch (error) {
        if (!(error instanceof LeaveGame)) throw error; // cancelled: back to the lobby
      }
    }
    if (addBotSeat !== null) {
      try {
        const choice = await botPicker(ui, botChoice, seatName(addBotSeat));
        connection.send(protocol.addBot(addBotSeat, choice.agentKey, choice.depth));
      } catch (error) {
        if (!(error instanceof LeaveGame)) throw error; // cancelled: back to the lobby
      }
    }
  }
}

export function botDescription(bot) {
  const entry = findEntry(bot.agent);
  if (!entry) return bot.agent;
  return entry.takesDepth ? `${entry.displayName} (depth ${bot.depth})` : entry.displayName;
}

/**
 * One seat: a player, a bot or an open seat. The host gets a button to add a bot / remove a bot or player, and
 * your own row has a Rename button. Returns "add_bot" or "rename" when one of those was clicked, else null.
 */
function lobbyRow(ui, connection, session, seat, y) {
  const pill = centredRect(CENTRE_X, y, 400, 44);
  const isBot = session.lobbyBots.has(seat);
  const isHuman = session.lobbySeats.includes(seat);
  if (isHuman || isBot) {
    fillRoundRect(ui.ctx, pill, theme.BUTTON_RADIUS, theme.TILE);
    fillCircle(ui.ctx, pill.x + 22, y, 8, theme.PLAYER_COLOURS[seat]);
  } else {
    strokeRoundRect(ui.ctx, pill, theme.BUTTON_RADIUS, theme.DISABLED, 2);
  }
  let label;
  let colour = theme.TEXT;
  if (isHuman) {
    const tags = [];
    if (seat === session.seat) tags.push("you");
    if (seat === session.hostSeat) tags.push("host");
    label = session.nameOf(seat) + (tags.length ? `  (${tags.join(", ")})` : "");
  } else if (isBot) {
    label = `${seatName(seat)}  -  ${botDescription(session.lobbyBots.get(seat))}`;
  } else {
    label = "Open";
    colour = theme.MUTED_TEXT;
  }
  ui.text(label, ui.bodyFont, colour, [pill.x + 42 + ui.textWidth(label, ui.bodyFont) / 2, y]);

  const button = [pill.x + pill.w - 54, y];
  if (isHuman && seat === session.seat) return ui.button("Rename", button, 92, 32) ? "rename" : null;
  if (!session.isHost) return null;
  if (isBot) {
    if (ui.button("Remove", button, 92, 32)) connection.send(protocol.removeBot(seat));
  } else if (isHuman) {
    if (ui.button("Remove", button, 92, 32)) connection.send(protocol.kick(seat));
  } else if (ui.button("Add bot", button, 92, 32)) {
    return "add_bot";
  }
  return null;
}

/** The host's settings for a bot seat. A bot this build doesn't know plays as Random. */
function botSettings(session, seat) {
  const bot = session.botSeats.get(seat) ?? {};
  const entry = findEntry(bot.agent ?? "random") ?? findEntry("random");
  return { key: entry.key, depth: entry.takesDepth ? bot.depth : null };
}

function statusText(session) {
  const game = session.game;
  const me = game.players.find((p) => p.id === session.seat);
  if (!me || !game.isAlive(me.id)) return "You're out - spectating";
  if (session.pendingMove) return "Sending...";
  if (session.myTurn) return "Your turn";
  if (session.botSeats.has(game.currentPlayer.id)) return `${game.currentPlayer.name} is thinking`;
  const away = game.players.filter((p) => game.isAway(p.id) && game.isAlive(p.id));
  if (away.length) return `Waiting for ${game.currentPlayer.name}  -  ${away.map((p) => p.name).join(", ")} left`;
  return `Waiting for ${game.currentPlayer.name}`;
}

/**
 * The turn clock for human players. Every client counts down from when the turn reached it (after the previous move's
 * animation); the host's clock is the one that counts: when it runs out the host sends a random legal move for that
 * player. Bots have no clock.
 */
class TurnClock {
  constructor() {
    this.key = null;
    this.startedAt = 0;
    this.timedOut = false;
    this.lastTick = null;
  }

  /** Seconds left for the current turn, or null when no clock runs (a bot's turn, or the game is over). */
  remaining(session) {
    const game = session.game;
    if (game.isOver() || session.botSeats.has(game.currentPlayer.id)) return null;
    const key = `${game.turn}:${game.currentPlayer.id}`;
    if (key !== this.key) {
      this.key = key;
      this.startedAt = performance.now();
      this.timedOut = false;
      this.lastTick = null;
    }
    return Math.max(0, protocol.TURN_SECONDS - (performance.now() - this.startedAt) / 1000);
  }

  /** Ticks in the last five seconds of your own turn. */
  tickSound(left) {
    const whole = Math.ceil(left);
    if (whole > 5 || whole <= 0 || whole === this.lastTick) return;
    this.lastTick = whole;
    sound.tick(whole <= 3);
  }
}

function randomMove(game) {
  const moves = game.legalMoves();
  return moves[Math.floor(Math.random() * moves.length)];
}

async function play(connection, session, view) {
  let game = session.game;
  const clock = new TurnClock();
  view.start(game);
  while (!session.game.isOver()) {
    if (session.game !== game) {
      // the host restarted
      game = session.game;
      view.start(game);
    }
    for (const event of drain(connection, session)) {
      if (event.kind === "move" && session.game === game) {
        view.status = null;
        await view.animateMove(game, event.record);
      }
    }
    if (game.isOver()) break;
    view.status = statusText(session);
    view.highlightId = game.currentPlayer.id;
    const left = clock.remaining(session);
    if (left !== null) {
      view.status += `  (${Math.ceil(left)}s)`;
      if (session.myTurn) clock.tickSound(left);
      if (left <= 0 && session.isHost && !clock.timedOut && !session.pendingMove) {
        // out of time: play a random move for them
        clock.timedOut = true;
        const seat = game.currentPlayer.id;
        connection.send(session.moveMessage(randomMove(game), seat === session.seat ? null : seat, seat !== session.seat));
        continue;
      }
    }

    const botSeat = session.botToMove;
    if (botSeat !== null) {
      // we are the host: think for the bot, then send its move like anyone else's
      const { key, depth } = botSettings(session, botSeat);
      let move = null;
      let failure = null;
      chooseBotMove(game, key, depth).then(
        (m) => (move = m),
        (e) => (failure = e),
      );
      await view.waitForAgent(game);
      while (!move && !failure) await view.tick(game);
      if (failure) throw failure;
      connection.send(session.moveMessage(move, botSeat));
      continue;
    }

    let legal = null;
    if (session.myTurn) legal = new Set(game.legalMoves().map(([r, c]) => `${r},${c}`));
    for (const event of await view.tick(game, legal)) {
      if (!legal || event.type !== "click") continue;
      const cell = view.layout.cellAt(event.x, event.y);
      if (cell && legal.has(`${cell[0]},${cell[1]}`)) {
        connection.send(session.moveMessage(cell));
        legal = null;
      }
    }
  }
  view.status = null;
}

/**
 * Shows the winner, then everyone goes back to the lobby: the host's client asks the relay after a few seconds (or
 * when the host clicks). True when the lobby is back, false if the player leaves.
 */
async function result(connection, session, view) {
  const game = session.game;
  const winner = game.winner;
  view.winnerBanner = winner ? [winner.id, winner.name] : null;
  if (winner && winner.id === session.seat) sound.victory();
  else if (winner && game.players.some((p) => p.id === session.seat)) sound.defeat();
  view.highlightId = null;
  const shownAt = performance.now();
  let sent = false;
  try {
    for (;;) {
      for (const event of drain(connection, session)) {
        if (event.kind === "lobby") {
          view.winnerBanner = null;
          return true;
        }
      }
      view.resultHint = session.isHost ? "click to go back to the lobby" : "back to the lobby soon... (Esc to leave)";
      const clicked = (await view.tick(game)).some((event) => event.type === "click");
      const waited = (performance.now() - shownAt) / 1000;
      if (session.isHost && !sent && (waited >= RESULT_PAUSE || clicked)) {
        connection.send(protocol.toLobby());
        sent = true;
      }
    }
  } catch (error) {
    if (error instanceof LeaveGame) return false;
    throw error;
  }
}
