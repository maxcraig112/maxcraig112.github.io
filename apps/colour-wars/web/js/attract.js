/**
 * The main menu's background: a 10x10 board filling the whole window, dealt a random position on each page load,
 * with four greedy bots playing it out. When a game ends a new random one starts.
 */
import { GreedyAgent } from "./agents.js";
import { Animator, buildMovePhases, scaleAt } from "./animation.js";
import { DEFAULT_SEATS } from "./constants.js";
import { Game, makePlayer } from "./game.js";
import { Renderer } from "./renderer.js";
import * as theme from "./theme.js";

const SIZE = 10;
const PLAYERS = 4;
const MOVE_DELAY = 0.35;
const RESTART_DELAY = 2.5;
const MAX_TURNS = 600;
const FADE = "rgba(247, 246, 243, 0.78)";

/** Board geometry big enough that the square grid covers the whole window (the edges run off screen). */
function coveringLayout() {
  const tile = 58;
  const gap = Math.round(tile * theme.TILE_GAP_RATIO);
  const pitch = tile + gap;
  const boardPx = SIZE * tile + (SIZE - 1) * gap;
  const left = Math.floor((theme.WIDTH - boardPx) / 2);
  const top = Math.floor((theme.HEIGHT - boardPx) / 2);
  return {
    size: SIZE,
    tile,
    gap,
    pitch,
    boardPx,
    left,
    top,
    width: theme.WIDTH,
    height: theme.HEIGHT,
    radius: Math.round(tile * theme.TILE_RADIUS_RATIO),
    cellRect: (row, col) => ({ x: left + col * pitch, y: top + row * pitch, w: tile, h: tile }),
    cellCentre: (row, col) => [left + col * pitch + tile / 2, top + row * pitch + tile / 2],
  };
}

/** A game already in progress: every player has placed, and about 60% of cells hold 1-3 dots. */
function randomGame() {
  const players = DEFAULT_SEATS.slice(0, PLAYERS).map(([name, symbol], i) =>
    makePlayer(i + 1, name, symbol, "agent", { key: "greedy", depth: null }),
  );
  const game = new Game(players, SIZE);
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
    this.layout = coveringLayout();
    this.renderer = new Renderer(this.layout);
    this.agents = DEFAULT_SEATS.slice(0, PLAYERS).map((_, i) => new GreedyAgent(i + 1));
    this.lastTime = null;
    this.newGame();
  }

  newGame() {
    this.game = randomGame();
    this.animator = new Animator(this.game.board.owners, this.game.board.dots);
    this.wait = MOVE_DELAY;
  }

  /** Advances the bots and draws the faded board as the background of the current frame. */
  draw(ctx) {
    const now = performance.now();
    const dt = this.lastTime === null ? 0 : Math.min((now - this.lastTime) / 1000, 0.25);
    this.lastTime = now;
    this.update(dt);

    const { size } = this.layout;
    const [owners, dots] = this.animator.displayState();
    const [phase, t] = this.animator.current();
    const scales = phase ? phase.scales(t) : new Map();
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) this.renderer.drawTile(ctx, row, col, 0, null, null);
    }
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const owner = owners[row * size + col];
        if (!owner) continue;
        const [x, y] = this.layout.cellCentre(row, col);
        this.renderer.drawPiece(ctx, x, y, owner, dots[row * size + col], scaleAt(scales, row, col));
      }
    }
    if (phase) {
      for (const [rowF, colF, owner, count] of phase.flying(t)) {
        const [x, y] = this.layout.cellCentre(rowF, colF);
        this.renderer.drawPiece(ctx, x, y, owner, count, count === 1 ? 0.55 : 0.75);
      }
    }
    ctx.fillStyle = FADE;
    ctx.fillRect(0, 0, theme.WIDTH, theme.HEIGHT);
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
    this.animator.play(buildMovePhases(record.frames, record.move, record.playerId, record.placement));
    this.wait = game.isOver() ? RESTART_DELAY : MOVE_DELAY;
  }
}
