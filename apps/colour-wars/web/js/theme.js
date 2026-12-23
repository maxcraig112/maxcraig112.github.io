export const BACKGROUND = "rgb(247, 246, 243)";
export const TILE = "rgb(229, 227, 221)";
export const TILE_HOVER = "rgb(212, 209, 201)";
export const DOT = "rgb(255, 255, 255)";
export const OVERLAY = `rgba(247, 246, 243, ${190 / 255})`;

export const PLAYER_COLOURS = {
  1: "rgb(241, 98, 89)",
  2: "rgb(20, 186, 232)",
  3: "rgb(110, 196, 88)",
  4: "rgb(247, 186, 52)",
};

/** Blocked tiles (Obstacles mode). */
export const BLOCKED = "rgb(186, 183, 175)";
export const BLOCKED_INNER = "rgb(168, 165, 157)";

/** Pieces of a player who disconnected from an online game, until they rejoin. */
export const AWAY_COLOUR = "rgb(168, 166, 160)";

export const PLAYER_TINTS = {
  1: "rgb(247, 200, 192)",
  2: "rgb(164, 222, 242)",
  3: "rgb(196, 232, 182)",
  4: "rgb(250, 226, 170)",
};

export const BOARD_AREA = 520;
export const MAX_TILE_SIZE = 96;
export const TILE_GAP_RATIO = 0.156;
export const TILE_RADIUS_RATIO = 0.17;
export const PIECE_RADIUS = 0.36;
export const DOT_RADIUS = 0.075;
export const DOT_SPREAD = 0.15;

export const SIDE_MARGIN = 72;
export const VERTICAL_MARGIN = 48;
export const WIDTH = BOARD_AREA + 2 * SIDE_MARGIN;
export const HEIGHT = BOARD_AREA + 2 * VERTICAL_MARGIN;
export const CENTRE_X = Math.floor(WIDTH / 2);

export const TEXT = "rgb(34, 38, 46)";
export const MUTED_TEXT = "rgb(118, 122, 130)";
export const DISABLED = "rgb(196, 194, 188)";
export const BUTTON_HOVER = "rgb(62, 68, 80)";
export const BUTTON_RADIUS = 8;

export const FONT_FAMILY = '"Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif';

export const POP_DURATION = 0.18;
export const SWELL_DURATION = 0.12;
export const FLY_DURATION = 0.22;
export const LAND_DURATION = 0.14;
export const AGENT_DELAY = 0.45;

/** A font description for the canvas: { size, bold, css }. */
export function font(size, bold = false) {
  return { size, bold, css: `${bold ? "bold " : ""}${size}px ${FONT_FAMILY}` };
}

/** Distance between lines of wrapped text, roughly what a desktop font reports as its line size. */
export function lineSize(f) {
  return Math.round(f.size * 1.33);
}
