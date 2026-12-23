/**
 * Copies the Colour Wars browser game (apps/colour-wars/web) into public/games/colour-wars/, where compiiile serves
 * it at /games/colour-wars/. There is nothing to compile: the game is plain JavaScript modules.
 * Runs automatically before `npm run dev` and `npm run build` (the predev / prebuild scripts).
 *
 * Online play while testing locally: run `npx wrangler dev` in apps/colour-wars/relay and open
 * http://localhost:4321/games/colour-wars/?relay=ws://localhost:8787
 */
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "web");
const output = join(here, "..", "..", "public", "games", "colour-wars");

// Empty the folder rather than deleting it: on Windows a folder another process has open can't be removed.
mkdirSync(output, { recursive: true });
for (const entry of readdirSync(output)) rmSync(join(output, entry), { recursive: true, force: true });
cpSync(source, output, { recursive: true });
console.log(`Colour Wars copied to ${output}`);
