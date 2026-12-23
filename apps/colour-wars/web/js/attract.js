/**
 * The main menu's background: a grid of tiles covering the whole window (whatever its shape), dealt a random
 * position on each page load, with four greedy bots playing it out. When a game ends a new random one starts, and
 * a new one is dealt if the window changes shape.
 */
import { GreedyAgent } from "./agents.js";
import { Animator, buildMovePhases, scaleAt } from "./animation.js";
import { Board } from "./board.js";
import { DEFAULT_SEATS } from "./constants.js";
import { Game, makePlayer } from "./game.js";
import { Renderer } from "./renderer.js";
import * as theme from "./theme.js";

const TILE = 58; // logical pixels, about the size of a 10x10 game's tiles
const PLAYERS = 4;
const MOVE_DELAY = 0.35;
const RESTART_DELAY = 2.5;
const MAX_TURNS = 800;
const FADE = "rgba(247, 246, 243, 0.78)";

/** Grid geometry covering the visible area (screen.view, logical pixels); the outer tiles run off the edges. */
function coveringLayout(view) {
  const tile = TILE;
  const gap = Math.round(tile * theme.TILE_GAP_RATIO);
  const pitch = tile + gap;
  const cols = Math.ceil(view.w / pitch) + 1;
  const rows = Math.ceil(view.h / pitch) + 1;
  const left = Math.floor(view.x + (view.w - (cols * pitch - gap)) / 2);
  const top = Math.floor(view.y + (view.h - (rows * pitch - gap)) / 2);
  return {
    rows,
    cols,
    size: rows,
    tile,
    radius: Math.round(tile * theme.TILE_RADIUS_RATIO),
    cellRect: (row, col) => ({ x: left + col * pitch, y: top + row * pitch, w: tile, h: tile }),
    cellCentre: (row, col) => [left + col * pitch + tile / 2, top + row * pitch + tile / 2],
  };
}

/** A game already in progress: every player has placed, and about 60% of cells hold 1-3 dots. */
function randomGame(rows, cols) {
  const players = DEFAULT_SEATS.slice(0, PLAYERS).map(([name, symbol], i) =>
    makePlayer(i + 1, name, symbol, "agent", { key: "greedy", depth: null }),
  );
  const game = new Game(players);
  game.board = new Board(rows, cols);
  const { owners, dots } = game.board;
  for (let i = 0; i < owners.length; i++) {
    if (Math.random() < 0.6) {
      owners[i] = 1 + Math.floor(Math.random() * PLAYERS);
      dots[i] = 1 + Math.floor(Math.random() * 3);
    }
  }
  // make sure everyone starts with at least one tile
  for (let id = 1; id <= PLAYERS; id++) {
    if (!owners.includes(id)) {
      const i = Math.floor(Math.random() * owners.length);
      owners[i] = id;
      dots[i] = 1 + Math.floor(Math.random() * 3);
    }
  }
  game.placed.fill(1);
  game.currentIndex = Math.floor(Math.random() * PLAYERS);
  return game;
}

export class AttractMode {
  constructor() {
    this.agents = DEFAULT_SEATS.slice(0, PLAYERS).map((_, i) => new GreedyAgent(i + 1));
    this.layout = null;
    this.lastTime = null;
  }

  newGame() {
    this.game = randomGame(this.layout.rows, this.layout.cols);
    this.animator = new Animator(this.game.board.owners, this.game.board.dots);
    this.wait = MOVE_DELAY;
  }

  /** Advances the bots and draws the faded board behind the current frame. view: screen.view. */
  draw(ctx, view) {
    const layout = coveringLayout(view);
    const reshaped = !this.layout || layout.rows !== this.layout.rows || layout.cols !== this.layout.cols;
    this.layout = layout;
    if (reshaped) {
      this.renderer = new Renderer(layout);
      this.newGame();
    } else {
      this.renderer.layout = layout; // same grid, maybe shifted by a resize
    }
    const now = performance.now();
    const dt = this.lastTime === null ? 0 : Math.min((now - this.lastTime) / 1000, 0.25);
    this.lastTime = now;
    this.update(dt);

    const { rows, cols } = layout;
    const [owners, dots] = this.animator.displayState();
    const [phase, t] = this.animator.current();
    const scales = phase ? phase.scales(t) : new Map();
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) this.renderer.drawTile(ctx, row, col, 0, null, null);
    }
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const owner = owners[row * cols + col];
        if (!owner) continue;
        const [x, y] = layout.cellCentre(row, col);
        this.renderer.drawPiece(ctx, x, y, owner, dots[row * cols + col], scaleAt(scales, row, col));
      }
    }
    if (phase) {
      for (const [rowF, colF, owner, count] of phase.flying(t)) {
        const [x, y] = layout.cellCentre(rowF, colF);
        this.renderer.drawPiece(ctx, x, y, owner, count, count === 1 ? 0.55 : 0.75);
      }
    }
    ctx.fillStyle = FADE;
    ctx.fillRect(view.x, view.y, view.w, view.h);
  }

  update(dt) {
    this.animator.update(dt);
    if (this.animator.busy()) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    const game = this.game;
    if (game.isOver() || game.turn >= MAX_TURNS) {
      this.newGame();
      return;
    }
    const agent = this.agents[game.currentPlayer.id - 1];
    const record = game.step(agent.chooseMove(game));
    const cols = this.layout.cols;
    this.animator.play(buildMovePhases(record.frames, record.move, record.playerId, record.placement, cols));
    this.wait = game.isOver() ? RESTART_DELAY : MOVE_DELAY;
  }
}
