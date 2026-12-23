import { scaleAt } from "./animation.js";
import {
  centredRect,
  contains,
  drawText,
  fillBackground,
  fillCircle,
  fillRoundRect,
  strokeRoundRect,
  textWidth,
} from "./screen.js";
import * as theme from "./theme.js";

/** text, cut short with an ellipsis if it is wider than maxWidth. */
function fitText(ctx, text, f, maxWidth) {
  if (textWidth(ctx, text, f) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && textWidth(ctx, `${chars.join("").trimEnd()}...`, f) > maxWidth) chars.pop();
  return `${chars.join("").trimEnd()}...`;
}

const DOT_LAYOUTS = {
  1: [[0, 0]],
  2: [
    [-1, 0],
    [1, 0],
  ],
  3: [
    [0, -0.85],
    [-1, 0.65],
    [1, 0.65],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1.1],
    [1, -1.1],
    [-1, 0],
    [1, 0],
    [-1, 1.1],
    [1, 1.1],
  ],
};

/** Fits an n x n board into the fixed window: tiles shrink as the board grows (4x4 up to 10x10). */
export class Layout {
  constructor(size) {
    this.size = size;
    const unit = theme.BOARD_AREA / (size + (size - 1) * theme.TILE_GAP_RATIO);
    this.tile = Math.min(theme.MAX_TILE_SIZE, Math.floor(unit));
    this.gap = Math.max(3, Math.round(this.tile * theme.TILE_GAP_RATIO));
    this.radius = Math.max(4, Math.round(this.tile * theme.TILE_RADIUS_RATIO));
    this.boardPx = size * this.tile + (size - 1) * this.gap;
    this.width = theme.WIDTH;
    this.height = theme.HEIGHT;
    this.left = Math.floor((this.width - this.boardPx) / 2);
    this.top = Math.floor((this.height - this.boardPx) / 2);
    this.pitch = this.tile + this.gap;
  }

  cellRect(row, col) {
    return { x: this.left + col * this.pitch, y: this.top + row * this.pitch, w: this.tile, h: this.tile };
  }

  cellCentre(row, col) {
    const half = this.tile / 2;
    return [this.left + col * this.pitch + half, this.top + row * this.pitch + half];
  }

  /** [row, col] under the point, or null when it is between tiles or off the board. */
  cellAt(x, y) {
    const col = Math.floor((x - this.left) / this.pitch);
    const row = Math.floor((y - this.top) / this.pitch);
    const remX = x - this.left - col * this.pitch;
    const remY = y - this.top - row * this.pitch;
    if (row >= 0 && row < this.size && col >= 0 && col < this.size && remX < this.tile && remY < this.tile) {
      return [row, col];
    }
    return null;
  }

  exitRect() {
    return { x: 14, y: 10, w: 64, h: 28 };
  }

  overExit(x, y) {
    return contains(this.exitRect(), x, y);
  }

  soundRect() {
    return { x: theme.WIDTH - 14 - 76, y: 10, w: 76, h: 28 };
  }

  overSound(x, y) {
    return contains(this.soundRect(), x, y);
  }
}

export class Renderer {
  constructor(layout) {
    this.layout = layout;
    this.scoreFont = theme.font(17, true);
    this.scoreNameFont = theme.font(15);
    this.exitFont = theme.font(14, true);
    this.bannerFont = theme.font(34, true);
    this.hintFont = theme.font(15);
    this.pieceSize = Math.max(10, Math.floor(layout.tile / 3));
    this.statusFont = theme.font(18);
  }

  /**
   * owners / dots: flat row-major arrays. highlightId: whose tiles get tinted. hover: [row, col] or null.
   * scores: [[playerId, tiles]]. winner: [playerId, name] or null.
   */
  draw(ctx, owners, dots, phase, t, highlightId, hover, scores, winner, status = null, hint = "click to play again",
    muted = false) {
    const { size } = this.layout;
    fillBackground(ctx, theme.BACKGROUND);
    const scales = phase ? phase.scales(t) : new Map();

    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) this.drawTile(ctx, row, col, owners[row * size + col], highlightId, hover);
    }
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const owner = owners[row * size + col];
        if (owner) {
          const [x, y] = this.layout.cellCentre(row, col);
          this.drawPiece(ctx, x, y, owner, dots[row * size + col], scaleAt(scales, row, col));
        }
      }
    }
    if (phase) {
      for (const [rowF, colF, owner, count] of phase.flying(t)) {
        const [x, y] = this.layout.cellCentre(rowF, colF);
        this.drawPiece(ctx, x, y, owner, count, count === 1 ? 0.55 : 0.75);
      }
    }

    this.drawScores(ctx, scores);
    this.drawExitButton(ctx);
    this.drawSoundButton(ctx, muted);
    if (status && !winner) drawText(ctx, status, this.statusFont, theme.TEXT, theme.WIDTH / 2, this.layout.top / 2);
    if (winner) this.drawWinner(ctx, winner[0], winner[1], hint);
  }

  drawTile(ctx, row, col, owner, highlightId, hover) {
    const rect = this.layout.cellRect(row, col);
    if (this.blocked?.[row * this.layout.size + col]) {
      // a blocked tile: a darker, sunken stone
      fillRoundRect(ctx, rect, this.layout.radius, theme.BLOCKED);
      const inset = rect.w * 0.18;
      const inner = { x: rect.x + inset, y: rect.y + inset, w: rect.w - 2 * inset, h: rect.h - 2 * inset };
      fillRoundRect(ctx, inner, this.layout.radius * 0.6, theme.BLOCKED_INNER);
      return;
    }
    let colour = theme.TILE;
    if (owner && owner === highlightId && !this.away?.has(owner)) colour = theme.PLAYER_TINTS[owner];
    else if (hover && hover[0] === row && hover[1] === col) colour = theme.TILE_HOVER;
    fillRoundRect(ctx, this.layout.cellRect(row, col), this.layout.radius, colour);
  }

  /** A player's colour, or grey while they are away (this.away: Set of player ids, set by the view). */
  colourOf(id) {
    return this.away?.has(id) ? theme.AWAY_COLOUR : theme.PLAYER_COLOURS[id];
  }

  drawPiece(ctx, x, y, owner, dots, scale) {
    if (scale <= 0.01) return;
    const tile = this.layout.tile;
    fillCircle(ctx, x, y, tile * theme.PIECE_RADIUS * scale, this.colourOf(owner));
    const layout = DOT_LAYOUTS[dots];
    if (!layout) {
      drawText(ctx, String(dots), theme.font(Math.max(1, this.pieceSize * scale), true), theme.DOT, x, y);
      return;
    }
    const spread = tile * theme.DOT_SPREAD * scale;
    const dotRadius = tile * theme.DOT_RADIUS * scale;
    for (const [dx, dy] of layout) fillCircle(ctx, x + dx * spread, y + dy * spread, dotRadius, theme.DOT);
  }

  /** One row under the board: per player a coloured dot, their name and tile count, centred. */
  drawScores(ctx, scores) {
    const dot = 8;
    const gap = 8;
    const nameGap = 6;
    const spacing = 28;
    // names are shortened (with an ellipsis) so four of them still fit across the window
    const nameRoom = (theme.WIDTH - 40) / scores.length - (2 * dot + gap + nameGap + spacing + 30);
    const labels = scores.map(([id, count, name = ""]) => {
      const short = fitText(ctx, name, this.scoreNameFont, nameRoom);
      const nameW = short ? textWidth(ctx, short, this.scoreNameFont) + nameGap : 0;
      const countW = textWidth(ctx, String(count), this.scoreFont);
      return { id, short, nameW, count: String(count), countW };
    });
    const total = labels.reduce((sum, l) => sum + 2 * dot + gap + l.nameW + l.countW, 0) + spacing * (labels.length - 1);
    let x = (theme.WIDTH - total) / 2;
    const { top, boardPx, height } = this.layout;
    const y = top + boardPx + (height - top - boardPx) / 2;
    for (const l of labels) {
      fillCircle(ctx, x + dot, y, dot, this.colourOf(l.id));
      x += 2 * dot + gap;
      if (l.short) {
        const colour = this.away?.has(l.id) ? theme.MUTED_TEXT : theme.TEXT;
        drawText(ctx, l.short, this.scoreNameFont, colour, x + (l.nameW - nameGap) / 2, y);
        x += l.nameW;
      }
      drawText(ctx, l.count, this.scoreFont, theme.TEXT, x + l.countW / 2, y);
      x += l.countW + spacing;
    }
  }

  drawExitButton(ctx) {
    const rect = this.layout.exitRect();
    strokeRoundRect(ctx, rect, theme.BUTTON_RADIUS, theme.TEXT, 2);
    drawText(ctx, "Exit", this.exitFont, theme.TEXT, rect.x + rect.w / 2, rect.y + rect.h / 2);
  }

  drawSoundButton(ctx, muted) {
    const rect = this.layout.soundRect();
    const colour = muted ? theme.MUTED_TEXT : theme.TEXT;
    strokeRoundRect(ctx, rect, theme.BUTTON_RADIUS, colour, 2);
    drawText(ctx, muted ? "Muted" : "Sound", this.exitFont, colour, rect.x + rect.w / 2, rect.y + rect.h / 2);
  }

  drawWinner(ctx, playerId, name, hintText) {
    fillBackground(ctx, theme.OVERLAY);
    const title = `${name.toUpperCase()} WINS`;
    const titleW = textWidth(ctx, title, this.bannerFont);
    const titleH = theme.lineSize(this.bannerFont);
    const hintH = theme.lineSize(this.hintFont);
    const cx = theme.WIDTH / 2;
    const cy = theme.HEIGHT / 2;
    const pill = centredRect(cx, cy, titleW + 60, titleH + hintH + 40);
    fillRoundRect(ctx, pill, theme.BUTTON_RADIUS, theme.BACKGROUND);
    strokeRoundRect(ctx, pill, theme.BUTTON_RADIUS, theme.TEXT, 2);
    drawText(ctx, title, this.bannerFont, theme.PLAYER_COLOURS[playerId], cx, pill.y + 16 + titleH / 2);
    drawText(ctx, hintText, this.hintFont, theme.MUTED_TEXT, cx, pill.y + pill.h - 16 - hintH / 2);
  }
}
