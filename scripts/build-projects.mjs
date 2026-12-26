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
 * To add a project, add an entry below and a page for it in projects/.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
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
  console.log(`${project.name}: ${label} -> ${project.to}`);
}
