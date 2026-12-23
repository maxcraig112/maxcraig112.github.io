/**
 * Colour Wars in the browser.
 *
 *   index.html                              the menu (singleplayer / online multiplayer)
 *   index.html?players=human,cell:5         skip the menu and play a line-up (2-4 of: human, random, greedy,
 *   index.html?players=cell:5,orb:3&size=8    cell[:depth], orb[:depth]); size is the board width, 4-10
 *   index.html?join=ABCD                    an invite link: go straight into room ABCD
 *   index.html?relay=ws://localhost:8787    use a local relay (`npx wrangler dev` in apps/colour-wars/relay)
 */
import { availableSpecs, parsePlayerSpec } from "./agents.js";
import { joinDirect, runApp, runDirect, showError } from "./app.js";
import { DEFAULT_SIZE, MAX_SIZE, MIN_SIZE } from "./constants.js";
import { MAX_PLAYERS, MIN_PLAYERS, isValidCode, normaliseCode } from "./protocol.js";
import { Screen } from "./screen.js";

function parseLineUp(params) {
  const players = params.get("players");
  if (!players) return null;
  const specs = players.split(",").filter(Boolean).map(parsePlayerSpec);
  if (specs.length < MIN_PLAYERS || specs.length > MAX_PLAYERS) {
    throw new RangeError(`choose between ${MIN_PLAYERS} and ${MAX_PLAYERS} players (${availableSpecs()})`);
  }
  const sizeText = params.get("size");
  const size = sizeText === null ? DEFAULT_SIZE : Number(sizeText);
  if (!/^\d+$/.test(sizeText ?? String(DEFAULT_SIZE)) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new RangeError(`size must be a whole number from ${MIN_SIZE} to ${MAX_SIZE}`);
  }
  return { specs, size };
}

async function main() {
  const screen = new Screen(document.getElementById("game"), document.getElementById("keyboard"));
  const params = new URLSearchParams(window.location.search);
  try {
    if (params.has("join")) {
      const code = normaliseCode(params.get("join"));
      // drop ?join so leaving the room (or reloading later) doesn't rejoin it
      params.delete("join");
      const rest = params.toString();
      history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
      if (!isValidCode(code)) throw new RangeError(`'${code}' is not a room code`);
      await joinDirect(screen, code);
    }
    const lineUp = parseLineUp(params);
    if (lineUp) await runDirect(screen, lineUp.specs, lineUp.size);
  } catch (error) {
    await showError(screen, "Can't start that game", error.message);
  }
  await runApp(screen);
}

main().catch((error) => {
  console.error(error);
  document.body.insertAdjacentHTML(
    "beforeend",
    `<p class="crash">Something went wrong: ${String(error?.message ?? error).replace(/</g, "&lt;")}. Reload to try again.</p>`,
  );
});
