/**
 * Copies each project's static files from its own GitHub repo into public/, where compiiile serves them.
 * Runs automatically before `npm run dev` and `npm run build` (the predev / prebuild scripts).
 *
 * Where each project comes from:
 *   - Locally, a sibling checkout (../<localDir>) when there is one, so changes show up without pushing.
 *   - Otherwise (and always in CI, or with PROJECTS_SOURCE=remote), a shallow clone of the repo's default branch
 *     into a temporary folder. Private repos need PROJECTS_TOKEN, a GitHub token that can read them; locally your
 *     git credentials are used instead.
 *
 * Every HTML page copied also gets a small "maxcraig.me" link pinned to its top-left corner (addBacklink below), so
 * the project repos don't have to carry it. A project can add CSS for that page with `backlinkCss`, e.g. to move its
 * own top-left controls out of the way.
 *
 * To add a project, add an entry below and a page for it in projects/.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const projects = [
  {
    name: "colour-wars",
    repo: "maxcraig112/colours-wars",
    localDir: "colours-wars",
    from: "web",
    // Kept at /games/ so invite links people have already shared keep working.
    to: "public/games/colour-wars",
  },
  {
    name: "mr-and-mrs-melbourne",
    repo: "maxcraig112/mr-and-mrs-melbourne",
    localDir: "mr-and-miss-melbourne",
    from: "site",
    to: "public/projects/mr-and-mrs-melbourne",
    // Its suburb search sits in the top-left corner: move it down below the backlink.
    backlinkCss: "#search { top: 52px !important; }",
  },
  {
    name: "beameatproxy",
    repo: "maxcraig112/beameatproxy",
    localDir: "beameatproxy",
    from: ".",
    to: "public/projects/beameatproxy",
    exclude: [".git", ".github", "README.md"],
  },
  {
    name: "vietnamese-numbers",
    repo: "maxcraig112/VietnameseNumbers",
    localDir: "VietnameseNumbers",
    from: ".",
    to: "public/projects/vietnamese-numbers",
    exclude: [".git", ".github", "README.md"],
  },
];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cloneRoot = join(tmpdir(), "maxcraig-site-projects");
const useLocal = !process.env.CI && process.env.PROJECTS_SOURCE !== "remote";
const token = process.env.PROJECTS_TOKEN;

function checkout(project) {
  const local = join(root, "..", project.localDir);
  if (useLocal && existsSync(join(local, ".git"))) return { dir: local, label: relative(root, local) };

  const dir = join(cloneRoot, project.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(cloneRoot, { recursive: true });
  const auth = token ? `x-access-token:${token}@` : "";
  try {
    execFileSync("git", ["clone", "--quiet", "--depth", "1", `https://${auth}github.com/${project.repo}.git`, dir], {
      stdio: ["ignore", "ignore", "pipe"],
    });
  } catch (error) {
    const message = String(error.stderr || error.message).replaceAll(token || "\0", "***");
    throw new Error(`Could not clone ${project.repo}${token ? "" : " (private repos need PROJECTS_TOKEN)"}:\n${message}`);
  }
  return { dir, label: `${project.repo}@${execFileSync("git", ["-C", dir, "rev-parse", "--short", "HEAD"]).toString().trim()}` };
}

for (const project of projects) {
  const { dir, label } = checkout(project);
  const source = join(dir, project.from);
  const output = join(root, project.to);
  const exclude = new Set(project.exclude ?? []);

  // Empty the folder rather than deleting it: on Windows a folder another process has open can't be removed.
  mkdirSync(output, { recursive: true });
  for (const entry of readdirSync(output)) rmSync(join(output, entry), { recursive: true, force: true });
  cpSync(source, output, {
    recursive: true,
    filter: (path) => path === source || !exclude.has(basename(path)) || dirname(path) !== source,
  });
  const pages = addBacklinks(output, project.backlinkCss ?? "");
  console.log(`${project.name}: ${label} -> ${project.to} (backlink on ${pages} page${pages === 1 ? "" : "s"})`);
}

/** Adds the backlink to every .html file under dir and returns how many it changed. */
function addBacklinks(dir, extraCss) {
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
    const file = join(entry.parentPath, entry.name);
    const html = readFileSync(file, "utf8");
    const updated = addBacklink(html, extraCss);
    if (updated !== html) {
      writeFileSync(file, updated);
      count++;
    }
  }
  return count;
}

function addBacklink(html, extraCss) {
  const close = html.lastIndexOf("</body>");
  if (close === -1 || html.includes('id="maxcraig-home"')) return html;
  // Styles are scoped to the id and set with !important so the project's own CSS (resets, Tailwind) can't restyle it.
  const snippet = `<style>
  #maxcraig-home {
    position: fixed !important; top: 12px; left: 12px; z-index: 2147483647;
    display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px 6px 10px; margin: 0;
    font: 600 13px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0;
    color: #fff !important; text-decoration: none !important;
    background: rgba(20, 22, 28, 0.72); border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 999px;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
    opacity: 0.85; transition: opacity 0.15s, background 0.15s;
  }
  #maxcraig-home:hover, #maxcraig-home:focus-visible { opacity: 1; background: rgba(20, 22, 28, 0.9); }
  #maxcraig-home:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  #maxcraig-home svg { width: 14px; height: 14px; flex: none; }
  @media print { #maxcraig-home { display: none !important; } }${extraCss ? `\n  ${extraCss}` : ""}
</style>
<a id="maxcraig-home" href="/" aria-label="Back to maxcraig.me"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>maxcraig.me</a>
`;
  return html.slice(0, close) + snippet + html.slice(close);
}
