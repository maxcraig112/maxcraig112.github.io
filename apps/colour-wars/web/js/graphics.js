/**
 * The board view: draws the game with dot pops and burst animations and collects clicks.
 * Every method that draws is async and runs frame by frame. The Exit button or Esc throws LeaveGame.
 */
import { Animator, buildMovePhases } from "./animation.js";
import { chooseBotMove } from "./bots.js";
import { Layout, Renderer } from "./renderer.js";
import { LeaveGame } from "./screen.js";
import * as sound from "./sound.js";
import * as theme from "./theme.js";

const cellKey = ([r, c]) => `${r},${c}`;

export class GameView {
  constructor(screen) {
    this.screen = screen;
    this.layout = null;
    this.renderer = null;
    this.animator = null;
    this.highlightId = null;
    this.hover = null;
    this.winnerBanner = null; // [playerId, name]
    this.status = null;
    this.resultHint = "click to play again";
    this.soundedPhase = null; // the last animation phase whose sound was played
  }

  start(game) {
    if (!this.layout || this.layout.size !== game.board.size) {
      this.layout = new Layout(game.board.size);
      this.renderer = new Renderer(this.layout);
    }
    this.animator = new Animator(game.board.owners, game.board.dots);
    this.highlightId = game.currentPlayer.id;
    this.winnerBanner = null;
  }

  /** Snaps the display to the board without animating (used after a player forfeits). */
  resync(game) {
    this.animator = new Animator(game.board.owners, game.board.dots);
  }

  async show(game) {
    this.highlightId = game.isOver() ? null : game.currentPlayer.id;
    await this.tick(game);
  }

  async animateMove(game, record) {
    this.highlightId = record.playerId;
    this.hover = null;
    this.animator.play(
      buildMovePhases(record.frames, record.move, record.playerId, record.placement, null, record.blocked),
    );
    while (this.animator.busy()) await this.tick(game);
  }

  async requestMove(game, player) {
    const legal = game.legalMoves(player);
    const legalKeys = new Set(legal.map(cellKey));
    for (;;) {
      for (const event of await this.tick(game, legalKeys)) {
        if (event.type !== "click") continue;
        const cell = this.layout.cellAt(event.x, event.y);
        if (cell && legalKeys.has(cellKey(cell))) return cell;
      }
    }
  }

  async waitForAgent(game) {
    let waited = 0;
    while (waited < theme.AGENT_DELAY) waited += await this.tick(game, null, true);
  }

  /** The bot's move after at least AGENT_DELAY, animating while it thinks. */
  async thinkFor(game, player) {
    let result = null;
    const job = chooseBotMove(game, player.agent.key, player.agent.depth).then(
      (move) => (result = { move }),
      (error) => (result = { error }),
    );
    void job;
    await this.waitForAgent(game);
    while (!result) await this.tick(game);
    if (result.error) throw result.error;
    return result.move;
  }

  /** True on a click (play again), false if the player leaves via Exit / Esc. */
  async showResult(game) {
    const winner = game.winner;
    this.winnerBanner = winner ? [winner.id, winner.name] : null;
    this.highlightId = null;
    if (winner && winner.kind === "human") sound.victory();
    else if (winner && game.players.some((p) => p.kind === "human")) sound.defeat();
    try {
      for (;;) {
        for (const event of await this.tick(game)) if (event.type === "click") return true;
      }
    } catch (error) {
      if (error instanceof LeaveGame) return false;
      throw error;
    }
  }

  /**
   * Handles input, draws one frame and advances animations. Returns the events it did not consume
   * (or the seconds elapsed when returnDt is set). hoverable: Set of "row,col" keys that highlight under the mouse.
   */
  async tick(game, hoverable = null, returnDt = false) {
    const screen = this.screen;
    screen.setKeyboard(false);
    const events = [];
    for (const event of screen.takeEvents()) {
      if (event.type === "key" && event.key === "Escape") throw new LeaveGame();
      if (event.type === "click" && this.layout.overExit(event.x, event.y)) throw new LeaveGame();
      if (event.type === "click" && this.layout.overSound(event.x, event.y)) {
        sound.toggleMuted();
        continue;
      }
      events.push(event);
    }

    const { x, y } = screen.mouse;
    const cell = this.layout.cellAt(x, y);
    this.hover = hoverable && cell && hoverable.has(cellKey(cell)) ? cell : null;
    screen.setCursor(Boolean(this.hover) || this.layout.overExit(x, y) || this.layout.overSound(x, y));

    const [owners, dots] = this.animator.displayState();
    const [phase, t] = this.animator.current();
    this.renderer.blocked = game.board.blocked;
    this.renderer.away = new Set(game.players.filter((p) => game.isAway(p.id)).map((p) => p.id));
    const scores = game.players.map((p) => {
      let count = 0;
      for (const owner of owners) if (owner === p.id) count++;
      return [p.id, count, p.name];
    });
    if (phase && phase !== this.soundedPhase) {
      this.soundedPhase = phase;
      playPhaseSound(phase.sound);
    }
    this.renderer.draw(screen.ctx, owners, dots, phase, t, this.highlightId, this.hover, scores, this.winnerBanner,
      this.status, this.resultHint, sound.isMuted());
    const dt = await screen.nextFrame();
    this.animator.update(dt);
    return returnDt ? dt : events;
  }
}

function playPhaseSound(cue) {
  if (!cue) return;
  if (cue.kind === "place") sound.place();
  else if (cue.kind === "level") sound.level(cue.dots);
  else if (cue.kind === "pop") sound.pop(cue.combo, cue.count);
}

/** Whose turn it is, for the status line of a local game. */
function localStatus(game) {
  const player = game.currentPlayer;
  if (player.kind === "agent") return `${player.name} is thinking`;
  const humans = game.players.filter((p) => p.kind !== "agent").length;
  return humans === 1 ? "Your turn" : `${player.name}'s turn`;
}

/** Runs a local game to the end. */
export async function playGame(game, view) {
  view.start(game);
  while (!game.isOver() && game.turn < 10_000) {
    view.status = localStatus(game);
    await view.show(game);
    const player = game.currentPlayer;
    const move = player.kind === "agent" ? await view.thinkFor(game, player) : await view.requestMove(game, player);
    const record = game.step(move);
    view.status = null;
    await view.animateMove(game, record);
  }
  view.status = null;
  await view.show(game);
  return game.winner;
}
