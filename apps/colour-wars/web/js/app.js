/** The app: main menu -> singleplayer or online multiplayer, back to the menu after each. */
import { getEntry } from "./agents.js";
import { AttractMode } from "./attract.js";
import { connect } from "./connection.js";
import { DEFAULT_SEATS } from "./constants.js";
import { Game, makePlayer } from "./game.js";
import { GameView, playGame } from "./graphics.js";
import * as menus from "./menus.js";
import { runRoom } from "./online.js";
import { applyMode, newSeed } from "./modes.js";
import { savedName } from "./profile.js";
import * as protocol from "./protocol.js";
import { LeaveGame } from "./screen.js";
import { Ui, messageScreen } from "./ui.js";

function seat(id) {
  return DEFAULT_SEATS[(id - 1) % DEFAULT_SEATS.length];
}

/** Fisher-Yates shuffle: the order of the player list is the turn order. */
function shuffled(items) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** You (Red, or your saved name) against the chosen bots, in a random turn order each game. */
export function buildSingleplayer(settings) {
  const entry = getEntry(settings.agentKey);
  const [red, symbol] = seat(1);
  const players = [makePlayer(1, savedName() || red, symbol, "human")];
  for (let id = 2; id < settings.opponents + 2; id++) {
    players.push(makePlayer(id, ...seat(id), "agent", { key: entry.key, depth: entry.takesDepth ? settings.depth : null }));
  }
  return shuffled(players);
}

/** Players from parsed specs ({ kind, depth }), as given in the ?players= line-up. */
export function buildFromSpecs(specs) {
  return specs.map((spec, i) =>
    spec.kind === "human"
      ? makePlayer(i + 1, ...seat(i + 1), "human")
      : makePlayer(i + 1, ...seat(i + 1), "agent", { key: spec.kind, depth: spec.depth }),
  );
}

/** Plays games with rematches until the player leaves (Exit / Esc). */
async function playGames(view, makePlayers, size, mode = "classic") {
  try {
    for (;;) {
      const game = new Game(makePlayers(), size);
      applyMode(game, mode, newSeed()); // a fresh obstacle layout every game
      await playGame(game, view);
      if (!(await view.showResult(game))) return;
    }
  } catch (error) {
    if (!(error instanceof LeaveGame)) throw error;
  }
}

async function singleplayer(ui, settings) {
  await menus.singleplayerSetup(ui, settings);
  await playGames(new GameView(ui.screen), () => buildSingleplayer(settings), settings.size, settings.mode);
}

async function multiplayer(ui, host, botChoice) {
  const choice = await menus.multiplayerMenu(ui);
  let path;
  if (choice === "host") {
    const settings = await menus.hostSetup(ui, host);
    path = protocol.hostPath(settings.size, settings.maxPlayers, settings.mode);
  } else {
    path = protocol.joinPath(await menus.joinSetup(ui));
  }
  await runRoom(ui, connect(path), botChoice);
}

/** ?join=ABCD (an invite link) goes straight into that room; afterwards the menu opens as usual. */
export async function joinDirect(screen, code) {
  const ui = new Ui(screen);
  try {
    await runRoom(ui, connect(protocol.joinPath(code)), menus.botChoice());
  } catch (error) {
    if (!(error instanceof LeaveGame)) throw error;
  }
}

export async function runApp(screen) {
  const ui = new Ui(screen);
  const single = menus.singleplayerSettings();
  const host = menus.hostSettings();
  const botChoice = menus.botChoice();
  const attract = new AttractMode();
  for (;;) {
    const choice = await menus.mainMenu(ui, attract);
    try {
      if (choice === "single") await singleplayer(ui, single);
      else await multiplayer(ui, host, botChoice);
    } catch (error) {
      if (!(error instanceof LeaveGame)) throw error; // Back / Esc / Exit: return to the main menu
    }
  }
}

/** ?players=human,cell:5&size=6 skips the menu and plays that line-up straight away (then opens the menu). */
export async function runDirect(screen, specs, size) {
  await playGames(new GameView(screen), () => buildFromSpecs(specs), size);
}

export async function showError(screen, heading, body) {
  await messageScreen(new Ui(screen), heading, body);
}
