/**
 * The fixed-size game window (664 x 616 logical pixels), scaled to fit and centred on a canvas that fills the page,
 * plus the input queue the screens read each frame and the frame clock. Drawing outside 0..WIDTH / 0..HEIGHT lands
 * in the margins; screen.view is the whole visible area in logical pixels (for full-window backgrounds).
 *
 * Events: { type: "click", x, y } in logical pixels, or { type: "key", key, char } (char is a typed character or "").
 */
import { unlock as unlockSound } from "./sound.js";
import * as theme from "./theme.js";

/** The user left the current game or menu (Exit / Back / Esc). Menus catch it and return to the previous screen. */
export class LeaveGame extends Error {}

export class Screen {
  constructor(canvas, keyboardInput) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.input = keyboardInput;
    this.events = [];
    this.mouse = { x: -1, y: -1 };
    this.wantKeyboard = false;
    this.cursor = "";
    this.scale = 1;
    this.offset = { x: 0, y: 0 }; // CSS pixels from the canvas corner to the game area
    this.view = { x: 0, y: 0, w: theme.WIDTH, h: theme.HEIGHT };
    this.lastTime = null;
    // Copy buttons drawn in the last frame: [{ rect, text, onCopy }]. Browsers only allow clipboard writes inside
    // the click handler itself, so the copy happens in pointerdown rather than when the frame reads the click.
    this.copyTargets = [];

    const toLogical = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left - this.offset.x) / this.scale,
        y: (event.clientY - rect.top - this.offset.y) / this.scale,
      };
    };
    canvas.addEventListener("pointermove", (event) => {
      this.mouse = toLogical(event);
    });
    canvas.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") this.mouse = { x: -1, y: -1 };
    });
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      unlockSound(); // browsers allow audio only after a user gesture
      const point = toLogical(event);
      this.mouse = point;
      this.events.push({ type: "click", ...point });
      for (const target of this.copyTargets) {
        if (contains(target.rect, point.x, point.y)) target.onCopy(copyText(target.text));
      }
      if (this.wantKeyboard) this.input.focus({ preventScroll: true }); // brings up the on-screen keyboard
      else event.preventDefault();
    });

    window.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      unlockSound();
      if (event.key === "Escape" || event.key === "Backspace" || event.key === "Enter") {
        this.events.push({ type: "key", key: event.key, char: "" });
        event.preventDefault();
      } else if (event.key.length === 1) {
        this.events.push({ type: "key", key: event.key, char: event.key });
        event.preventDefault();
      }
    });
    // On-screen keyboards often report keydown as "Unidentified": take their text from the hidden input instead.
    // It always holds one placeholder space, so deleting that space is how Backspace shows up.
    const resetInput = () => {
      this.input.value = " ";
    };
    resetInput();
    this.input.addEventListener("input", () => {
      const value = this.input.value;
      if (value.length === 0) this.events.push({ type: "key", key: "Backspace", char: "" });
      for (const char of value) if (char !== " ") this.events.push({ type: "key", key: char, char });
      resetInput();
    });

    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const scale = Math.min(width / theme.WIDTH, height / theme.HEIGHT);
    const dpr = window.devicePixelRatio || 1;
    this.scale = scale;
    this.offset = { x: (width - theme.WIDTH * scale) / 2, y: (height - theme.HEIGHT * scale) / 2 };
    this.view = { x: -this.offset.x / scale, y: -this.offset.y / scale, w: width / scale, h: height / scale };
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(scale * dpr, 0, 0, scale * dpr, this.offset.x * dpr, this.offset.y * dpr);
  }

  takeEvents() {
    const events = this.events;
    this.events = [];
    this.copyTargets = [];
    return events;
  }

  setKeyboard(wanted) {
    if (wanted === this.wantKeyboard) return;
    this.wantKeyboard = wanted;
    if (wanted) this.input.focus({ preventScroll: true });
    else this.input.blur();
  }

  setCursor(hand) {
    const cursor = hand ? "pointer" : "";
    if (cursor !== this.cursor) {
      this.cursor = cursor;
      this.canvas.style.cursor = cursor;
    }
  }

  /**
   * Waits for the next frame and returns the seconds since the previous one. Falls back to a timer when the browser
   * stops sending animation frames (hidden or covered windows), so online games keep processing moves.
   */
  nextFrame() {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        const now = performance.now();
        const dt = this.lastTime === null ? 1 / 60 : (now - this.lastTime) / 1000;
        this.lastTime = now;
        resolve(Math.min(dt, 0.25));
      };
      if (!document.hidden) requestAnimationFrame(done);
      setTimeout(done, document.hidden ? 50 : 100);
    });
  }
}

/** Fills the whole canvas, margins included, with a colour. */
export function fillBackground(ctx, colour) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

/** Copies text to the clipboard. Must run inside a user's click. Returns true if a copy was attempted. */
export function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
    return true;
  }
  return legacyCopy(text);
}

function legacyCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

// ---------------------------------------------------------------------------------------------------------------
// Drawing helpers (logical pixels)

export function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function fillRoundRect(ctx, rect, radius, colour) {
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fillStyle = colour;
  ctx.fill();
}

/** Outline drawn inside the rect, like a bordered box. */
export function strokeRoundRect(ctx, rect, radius, colour, width = 2) {
  const half = width / 2;
  roundRectPath(ctx, rect.x + half, rect.y + half, rect.w - width, rect.h - width, Math.max(0, radius - half));
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function fillCircle(ctx, x, y, radius, colour) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}

export function textWidth(ctx, text, f) {
  ctx.font = f.css;
  return ctx.measureText(text).width;
}

/** Draws text centred on (x, y) and returns its rect. */
export function drawText(ctx, text, f, colour, x, y) {
  ctx.font = f.css;
  ctx.fillStyle = colour;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  const w = ctx.measureText(text).width;
  const h = theme.lineSize(f);
  return { x: x - w / 2, y: y - h / 2, w, h };
}

export function centredRect(cx, cy, w, h) {
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function contains(rect, x, y) {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}
