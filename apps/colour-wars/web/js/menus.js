/** Menu screens. Each is an async function that returns the player's choice, or throws LeaveGame on Back / Esc. */
import { allEntries } from "./agents.js";
import { MAX_SIZE, MIN_SIZE } from "./constants.js";
import { MODES, modeIndex } from "./modes.js";
import * as protocol from "./protocol.js";
import { LeaveGame, centredRect, strokeRoundRect } from "./screen.js";
import * as theme from "./theme.js";
import { TextBox } from "./ui.js";

const CENTRE_X = theme.CENTRE_X;

export const DEFAULT_BOARD_SIZE = 5;
export const DEFAULT_SEARCH_DEPTH = 3;
// Searches run in a Web Worker, so the page stays responsive even at the deepest setting.
export const MAX_SEARCH_DEPTH = 8;

export const sizeLabel = (size) => `${size} x ${size}`;

export function singleplayerSettings() {
  return { agentKey: "cell", depth: DEFAULT_SEARCH_DEPTH, opponents: 1, size: DEFAULT_BOARD_SIZE, mode: "classic" };
}

export function hostSettings() {
  return { size: DEFAULT_BOARD_SIZE, maxPlayers: 2, mode: "classic" };
}

/** The last bot picked in the lobby, so the next Add bot starts from it. */
export function botChoice() {
  return { agentKey: "cell", depth: DEFAULT_SEARCH_DEPTH };
}

/** Returns "single" or "multi". `attract` (optional) draws the bots' game behind the menu. */
export async function mainMenu(ui, attract = null) {
  for (;;) {
    ui.begin({ backOnEscape: false });
    attract?.draw(ui.ctx, ui.screen.view);
    ui.text("Colour Wars", ui.titleFont, theme.TEXT, [CENTRE_X, 190]);
    if (ui.button("Singleplayer", [CENTRE_X, 300], 260, 48, true, true)) return "single";
    if (ui.button("Multiplayer", [CENTRE_X, 364], 260, 48, true, true)) return "multi";
    await ui.end();
  }
}

export async function singleplayerSetup(ui, settings) {
  const entries = allEntries();
  let index = Math.max(0, entries.findIndex((e) => e.key === settings.agentKey));
  settings.depth = Math.min(settings.depth, MAX_SEARCH_DEPTH);
  for (;;) {
    ui.begin();
    ui.title("Singleplayer");
    ui.text("Opponent", ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 125]);
    index = ui.picker(entries.map((e) => e.displayName), index, 160);
    const entry = entries[index];
    ui.wrapped(entry.description, ui.smallFont, theme.MUTED_TEXT, CENTRE_X, 200, 400);
    settings.depth = ui.stepper("Search depth", settings.depth, 1, MAX_SEARCH_DEPTH, 258,
      entry.takesDepth ? String(settings.depth) : "-", entry.takesDepth);
    settings.opponents = ui.stepper("Opponents", settings.opponents, 1, protocol.MAX_PLAYERS - 1, 310);
    settings.size = ui.stepper("Grid size", settings.size, MIN_SIZE, MAX_SIZE, 362, sizeLabel(settings.size));
    settings.mode = modeRow(ui, settings.mode, 414);
    if (ui.button("Back", [CENTRE_X - 120, 500], 200)) throw new LeaveGame();
    if (ui.button("Start", [CENTRE_X + 120, 500], 200, 48, true, true)) {
      settings.agentKey = entry.key;
      return settings;
    }
    await ui.end();
  }
}

/** The game mode row (Classic / Obstacles ...). Returns the chosen mode's key. */
export function modeRow(ui, mode, y, enabled = true) {
  return MODES[ui.choice("Mode", MODES.map((m) => m.name), modeIndex(mode), y, enabled)].key;
}

/** Returns "host" or "join". */
export async function multiplayerMenu(ui) {
  for (;;) {
    ui.begin();
    ui.title("Multiplayer", 150);
    if (ui.button("Host a game", [CENTRE_X, 270], 260, 48, true, true)) return "host";
    if (ui.button("Join a game", [CENTRE_X, 334], 260, 48, true, true)) return "join";
    if (ui.button("Back", [CENTRE_X, 470], 200)) throw new LeaveGame();
    await ui.end();
  }
}

export async function hostSetup(ui, settings) {
  for (;;) {
    ui.begin();
    ui.title("Host a game");
    settings.size = ui.stepper("Grid size", settings.size, MIN_SIZE, MAX_SIZE, 200, sizeLabel(settings.size));
    settings.maxPlayers = ui.stepper("Players", settings.maxPlayers, protocol.MIN_PLAYERS, protocol.MAX_PLAYERS, 270);
    settings.mode = modeRow(ui, settings.mode, 340);
    ui.wrapped(MODES[modeIndex(settings.mode)].description, ui.smallFont, theme.MUTED_TEXT, CENTRE_X, 390, 400);
    if (ui.button("Back", [CENTRE_X - 120, 500], 200)) throw new LeaveGame();
    if (ui.button("Create room", [CENTRE_X + 120, 500], 200, 48, true, true)) return settings;
    await ui.end();
  }
}

/** Picks the agent and depth for one bot seat, like the singleplayer opponent. Cancel / Esc throws LeaveGame. */
export async function botPicker(ui, choice, seatName) {
  const entries = allEntries();
  let index = Math.max(0, entries.findIndex((e) => e.key === choice.agentKey));
  choice.depth = Math.min(choice.depth, MAX_SEARCH_DEPTH);
  for (;;) {
    ui.begin();
    ui.title(`Add bot (${seatName})`);
    index = ui.picker(entries.map((e) => e.displayName), index, 180);
    const entry = entries[index];
    ui.wrapped(entry.description, ui.smallFont, theme.MUTED_TEXT, CENTRE_X, 220, 400);
    choice.depth = ui.stepper("Search depth", choice.depth, 1, MAX_SEARCH_DEPTH, 300,
      entry.takesDepth ? String(choice.depth) : "-", entry.takesDepth);
    if (ui.button("Cancel", [CENTRE_X - 120, 500], 200)) throw new LeaveGame();
    if (ui.button("Add bot", [CENTRE_X + 120, 500], 200, 48, true, true)) {
      choice.agentKey = entry.key;
      return choice;
    }
    await ui.end();
  }
}

/** Edits the player's display name. Returns the new name ("" for none), or throws LeaveGame on Cancel / Esc. */
export async function nameSetup(ui, current) {
  const box = new TextBox(protocol.MAX_NAME_LENGTH, { value: current, upper: false });
  for (;;) {
    ui.begin({ keyboard: true });
    ui.title("Your name");
    const submitted = box.handle(ui.events);
    const field = centredRect(CENTRE_X, 250, 380, 64);
    strokeRoundRect(ui.ctx, field, theme.BUTTON_RADIUS, theme.TEXT, 2);
    const caret = Math.floor(performance.now() / 530) % 2 === 0 ? "|" : " ";
    ui.text(box.value + caret, ui.headingFont, theme.TEXT, [CENTRE_X, 250]);
    ui.text("Shown to everyone in the room", ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 310]);
    if (ui.button("Cancel", [CENTRE_X - 120, 500], 200)) throw new LeaveGame();
    if (ui.button("Save", [CENTRE_X + 120, 500], 200, 48, true, true) || submitted) return protocol.cleanName(box.value);
    await ui.end();
  }
}

export async function joinSetup(ui) {
  const box = new TextBox(protocol.CODE_LENGTH);
  for (;;) {
    ui.begin({ keyboard: true });
    ui.title("Join a game");
    const submitted = box.handle(ui.events, protocol.CODE_ALPHABET);
    for (let i = 0; i < protocol.CODE_LENGTH; i++) {
      const x = CENTRE_X + (i - (protocol.CODE_LENGTH - 1) / 2) * 76;
      strokeRoundRect(ui.ctx, centredRect(x, 250, 64, 80), theme.BUTTON_RADIUS, theme.TEXT, 2);
      if (i < box.value.length) ui.text(box.value[i], ui.codeFont, theme.TEXT, [x, 250]);
    }
    ui.text("Type the room code", ui.smallFont, theme.MUTED_TEXT, [CENTRE_X, 320]);
    const ready = protocol.isValidCode(box.value);
    if (ui.button("Back", [CENTRE_X - 120, 500], 200)) throw new LeaveGame();
    if (ui.button("Join", [CENTRE_X + 120, 500], 200, 48, ready, true) || (submitted && ready)) return box.value;
    await ui.end();
  }
}
