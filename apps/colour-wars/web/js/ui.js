/** Minimal immediate-mode widgets for the menus: buttons, steppers, an option picker and a code entry box. */
import { LeaveGame, centredRect, contains, drawText, fillRoundRect, strokeRoundRect, textWidth, fillBackground } from "./screen.js";
import * as theme from "./theme.js";

const CENTRE_X = theme.CENTRE_X;

export class Ui {
  constructor(screen) {
    this.screen = screen;
    this.ctx = screen.ctx;
    this.titleFont = theme.font(44, true);
    this.headingFont = theme.font(28, true);
    this.buttonFont = theme.font(18, true);
    this.bodyFont = theme.font(18);
    this.smallFont = theme.font(15);
    this.codeFont = theme.font(48, true);
    this.events = [];
    this.clicks = [];
    this.mouse = { x: -1, y: -1 };
    this.hand = false;
  }

  /** Starts a frame: reads input (Esc throws LeaveGame unless backOnEscape is off) and clears the screen. */
  begin({ backOnEscape = true, keyboard = false } = {}) {
    this.screen.setKeyboard(keyboard);
    this.events = this.screen.takeEvents();
    if (backOnEscape && this.events.some((e) => e.type === "key" && e.key === "Escape")) throw new LeaveGame();
    this.clicks = this.events.filter((e) => e.type === "click");
    this.mouse = this.screen.mouse;
    this.hand = false;
    fillBackground(this.ctx, theme.BACKGROUND);
  }

  async end() {
    this.screen.setCursor(this.hand);
    await this.screen.nextFrame();
  }

  text(text, f, colour, [x, y]) {
    return drawText(this.ctx, text, f, colour, x, y);
  }

  textWidth(text, f) {
    return textWidth(this.ctx, text, f);
  }

  wrapped(text, f, colour, centreX, top, width) {
    let line = "";
    let y = top;
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const trial = line ? `${line} ${word}` : word;
      if (this.textWidth(trial, f) > width && line) {
        this.text(line, f, colour, [centreX, y]);
        line = word;
        y += theme.lineSize(f);
      } else {
        line = trial;
      }
    }
    if (line) this.text(line, f, colour, [centreX, y]);
  }

  title(text, y = 70) {
    this.text(text, this.headingFont, theme.TEXT, [CENTRE_X, y]);
  }

  /** Draws a button (filled when primary, outlined otherwise) and returns true if it was clicked this frame. */
  button(label, [cx, cy], width = 220, height = 48, enabled = true, primary = false) {
    const rect = centredRect(cx, cy, width, height);
    const hovered = enabled && contains(rect, this.mouse.x, this.mouse.y);
    const radius = theme.BUTTON_RADIUS;
    let textColour;
    if (primary && enabled) {
      fillRoundRect(this.ctx, rect, radius, hovered ? theme.BUTTON_HOVER : theme.TEXT);
      textColour = theme.BACKGROUND;
    } else {
      if (hovered) fillRoundRect(this.ctx, rect, radius, theme.TILE);
      textColour = enabled ? theme.TEXT : theme.DISABLED;
      strokeRoundRect(this.ctx, rect, radius, textColour, 2);
    }
    this.text(label, this.buttonFont, textColour, [cx, cy]);
    this.hand ||= hovered;
    return enabled && this.clicks.some((c) => contains(rect, c.x, c.y));
  }

  /** A button that copies `text` to the clipboard when clicked, then reads "Copied!" for two seconds. */
  copyButton(label, centre, width, height, text, primary = false) {
    const rect = centredRect(centre[0], centre[1], width, height);
    const copiedUntil = this.copiedUntil?.get(text) ?? 0;
    this.screen.copyTargets.push({
      rect,
      text,
      onCopy: () => {
        this.copiedUntil ??= new Map();
        this.copiedUntil.set(text, performance.now() + 2000);
      },
    });
    return this.button(performance.now() < copiedUntil ? "Copied!" : label, centre, width, height, true, primary);
  }

  /** Label on the left, [-] value [+] on the right. Returns the (possibly changed) value. */
  /** A labelled row with < and > to cycle through options (stepper layout). Returns the new index. */
  choice(label, options, index, y, enabled = true) {
    this.text(label, this.bodyFont, enabled ? theme.TEXT : theme.DISABLED, [CENTRE_X - 130, y]);
    if (this.button("<", [CENTRE_X + 50, y], 44, 40, enabled)) index = (index - 1 + options.length) % options.length;
    this.text(options[index], this.buttonFont, enabled ? theme.TEXT : theme.DISABLED, [CENTRE_X + 125, y]);
    if (this.button(">", [CENTRE_X + 200, y], 44, 40, enabled)) index = (index + 1) % options.length;
    return index;
  }

  stepper(label, value, low, high, y, shown = null, enabled = true) {
    this.text(label, this.bodyFont, enabled ? theme.TEXT : theme.DISABLED, [CENTRE_X - 130, y]);
    if (this.button("-", [CENTRE_X + 50, y], 44, 40, enabled && value > low)) value -= 1;
    this.text(shown ?? String(value), this.buttonFont, enabled ? theme.TEXT : theme.DISABLED, [CENTRE_X + 125, y]);
    if (this.button("+", [CENTRE_X + 200, y], 44, 40, enabled && value < high)) value += 1;
    return value;
  }

  /** < option > cycling through a list. Returns the new index. */
  picker(options, index, y) {
    if (this.button("<", [CENTRE_X - 200, y], 44, 44)) index = (index - 1 + options.length) % options.length;
    if (this.button(">", [CENTRE_X + 200, y], 44, 44)) index = (index + 1) % options.length;
    this.text(options[index], this.headingFont, theme.TEXT, [CENTRE_X, y]);
    return index;
  }
}

export class TextBox {
  /** allowed: the characters accepted (null for any printable character); upper: uppercase what is typed. */
  constructor(maxLength = 4, { value = "", upper = true } = {}) {
    this.value = value;
    this.maxLength = maxLength;
    this.upper = upper;
  }

  /** Applies typed characters; returns true when Enter is pressed. */
  handle(events, allowed = null) {
    for (const event of events) {
      if (event.type !== "key") continue;
      if (event.key === "Backspace") {
        this.value = Array.from(this.value).slice(0, -1).join("");
      } else if (event.key === "Enter") {
        return true;
      } else {
        const char = this.upper ? (event.char || "").toUpperCase() : event.char || "";
        const ok = allowed === null ? /^[^\p{C}]$/u.test(char) && !(char === " " && !this.value) : allowed.includes(char);
        if (char && ok && Array.from(this.value).length < this.maxLength) this.value += char;
      }
    }
    return false;
  }
}

/** Shows a message until the player clicks OK (or presses Esc). */
export async function messageScreen(ui, heading, body) {
  try {
    for (;;) {
      ui.begin();
      ui.title(heading, 220);
      ui.wrapped(body, ui.bodyFont, theme.MUTED_TEXT, CENTRE_X, 280, 480);
      if (ui.button("OK", [CENTRE_X, 420])) return;
      await ui.end();
    }
  } catch (error) {
    if (!(error instanceof LeaveGame)) throw error;
  }
}
