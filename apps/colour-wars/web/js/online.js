/** Online multiplayer screens: connecting, the lobby, the networked game and its result. */
import { findEntry } from "./agents.js";
import { chooseBotMove } from "./bots.js";
import { seatName } from "./constants.js";
import { GameView } from "./graphics.js";
import { botChoice as defaultBotChoice, botPicker, sizeLabel } from "./menus.js";
import * as protocol from "./protocol.js";
import { LeaveGame, centredRect, fillCircle, fillRoundRect, strokeRoundRect } from "./screen.js";
import { OnlineSession } from "./session.js";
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

/** Connect -> lobby -> games, until the player leaves or the room closes. */
export async function runRoom(ui, connection, botChoice = null) {
  const session = new OnlineSession();
  try {
    try {
      await lobby(ui, connection, session, botChoice ?? defaultBotChoice());
      const view = new GameView(ui.screen);
      for (;;) {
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

/** Waits in the lobby until the host starts. Leave / Esc throws LeaveGame. */
async function lobby(ui, connection, session, botChoice) {
  for (;;) {
    let addBotSeat = null;
    for (const event of drain(connection, session)) if (event.kind === "start") return;
    ui.begin();
    if (session.seat === null) {
      ui.title("Connecting...", 260);
    } else {
      ui.text("ROOM CODE", ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 70]);
      ui.text(session.code, ui.codeFont, theme.TEXT, [CENTRE_X, 115]);
      const taken = session.lobbySeats.length + session.lobbyBots.size;
      ui.text(`${sizeLabel(session.size)} grid  -  ${taken}/${session.maxPlayers} players`, ui.smallFont,
        theme.MUTED_TEXT, [CENTRE_X, 160]);
      for (let i = 0; i < session.maxPlayers; i++) {
        const seat = i + 1;
        if (lobbyRow(ui, connection, session, seat, 210 + i * 54)) addBotSeat = seat;
      }
      let hint;
      if (session.isHost) {
        const ready = taken >= protocol.MIN_PLAYERS;
        if (ui.button("Start", [CENTRE_X + 120, 500], 200, 48, ready, true)) connection.send(protocol.start());
        hint = ready ? "Share the code, then press Start" : "Share the code with your friends";
      } else {
        hint = "Waiting for the host to start";
      }
      ui.text(hint, ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 440]);
    }
    if (ui.button("Leave", [session.isHost ? CENTRE_X - 120 : CENTRE_X, 500], 200)) throw new LeaveGame();
    await ui.end();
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
 * One seat: a player, a bot or an open seat. The host gets a button to add a bot / remove a bot or player.
 * Returns true when the host clicked Add bot on this seat.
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
    label = seatName(seat) + (tags.length ? `  (${tags.join(", ")})` : "");
  } else if (isBot) {
    label = `${seatName(seat)}  -  ${botDescription(session.lobbyBots.get(seat))}`;
  } else {
    label = "Open";
    colour = theme.MUTED_TEXT;
  }
  ui.text(label, ui.bodyFont, colour, [pill.x + 42 + ui.textWidth(label, ui.bodyFont) / 2, y]);

  if (!session.isHost) return false;
  const button = [pill.x + pill.w - 54, y];
  if (isBot) {
    if (ui.button("Remove", button, 92, 32)) connection.send(protocol.removeBot(seat));
  } else if (isHuman) {
    if (seat !== session.seat && ui.button("Remove", button, 92, 32)) connection.send(protocol.kick(seat));
  } else {
    return ui.button("Add bot", button, 92, 32);
  }
  return false;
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
  if (session.myTurn) return `Your turn (${me.name})`;
  if (session.botSeats.has(game.currentPlayer.id)) return `${game.currentPlayer.name} is thinking`;
  return `Waiting for ${game.currentPlayer.name}`;
}

async function play(connection, session, view) {
  let game = session.game;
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
      } else if (event.kind === "left" && session.game === game) {
        view.resync(game);
      }
    }
    if (game.isOver()) break;
    view.status = statusText(session);
    view.highlightId = game.currentPlayer.id;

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

/** Shows the winner. The host clicks to start a rematch; everyone else waits. False if the player leaves. */
async function result(connection, session, view) {
  const game = session.game;
  const winner = game.winner;
  view.winnerBanner = winner ? [winner.id, winner.name] : null;
  view.highlightId = null;
  try {
    for (;;) {
      for (const event of drain(connection, session)) {
        if (event.kind === "start") {
          view.winnerBanner = null;
          return true;
        }
      }
      const enough = session.lobbySeats.length + session.botSeats.size >= protocol.MIN_PLAYERS;
      if (session.isHost) {
        view.resultHint = enough ? "click for a rematch" : "everyone else left - Esc to leave";
      } else {
        view.resultHint = "waiting for the host... (Esc to leave)";
      }
      for (const event of await view.tick(game)) {
        if (session.isHost && enough && event.type === "click") connection.send(protocol.start());
      }
    }
  } catch (error) {
    if (error instanceof LeaveGame) return false;
    throw error;
  }
}
