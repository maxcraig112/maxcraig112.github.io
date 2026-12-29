---
name: add-project
description: Add a project that lives in its own GitHub repository to maxcraig.me, hosted under /projects/<slug>/. Covers the build-script entry, the project page and Projects list, the backlink to maxcraig.me, the redeploy-on-push workflow in the project repo, and the GitHub secrets both repos need. Use this whenever the user wants to put another repo, app, game or static site on the website, host or publish a project at maxcraig.me, or says something like "add <repo> to the site" or "add this to my projects page", even if they don't mention builds, secrets or backlinks.
---

# Add an external project to maxcraig.me

The site is built with compiiile (Astro) and deployed to Cloudflare Pages by `.github/workflows/deploy.yml`.
Projects are not vendored: at build time `scripts/build-projects.mjs` clones each project's repo (or uses a
sibling checkout at `C:\Git Repos\<localDir>` locally), copies its static files into `public/`, and injects a
"‹ maxcraig.me" backlink into the top-left of every copied HTML page. A small workflow in each project repo
starts the site's deploy when the project is pushed, so the site always serves the project's latest `main`.

Read `scripts/build-projects.mjs` and `projects/README.md` before changing them: they are the source of truth
and may have moved on from what this skill describes.

## 1. Find out about the project

Ask only for what you can't find yourself. You need:

- **Repo**: `maxcraig112/<name>`. Check it exists and its visibility:
  `gh repo view maxcraig112/<name> --json name,visibility,defaultBranchRef,description`.
- **Local checkout**: look for it in `C:\Git Repos\` (the folder name may differ from the repo name, as
  `mr-and-miss-melbourne` does). Clone it there if it is missing; the build script prefers it locally.
- **What to serve** (`from`): the folder holding `index.html`: `.` for the repo root, or a subfolder like
  `site` or `web`. For `.`, exclude repo-only files: `[".git", ".github", "README.md"]` plus anything else
  that shouldn't be public (source folders, notes, `.env` files: check the file list).
- **Slug and path** (`to`): `public/projects/<kebab-case-slug>`, served at `/projects/<slug>/`.
- **Display name, one-line description, and the call-to-action text** for the link (e.g. "Play Colour Wars ↗").
- **Preview image**: prefer one already in the project (`preview.png`, `og.png`), referenced as
  `/projects/<slug>/<file>`; otherwise ask, and put a supplied one in `public/image/README/`.

**The project must be static and work under a sub-path.** The build script copies files; it doesn't run a
build. If the project needs one (Vite, React, npm build), say so: either it commits its built output to a
folder that `from` can point at, or `build-projects.mjs` needs a build step added (ask before doing that).
Then grep its HTML/JS/CSS for root-absolute URLs (`src="/`, `href="/`, `fetch("/`, `url(/`): served at
`/projects/<slug>/`, those resolve to the site root and 404. They need fixing in the project repo (make them
relative). Tell the user rather than working around it here.

## 2. Update this repo

1. **`scripts/build-projects.mjs`**: add an entry to `projects`, following the existing ones:
   ```js
   {
     name: "<slug>",
     repo: "maxcraig112/<repo>",
     localDir: "<folder in C:\Git Repos>",
     from: ".",
     to: "public/projects/<slug>",
     exclude: [".git", ".github", "README.md"],
   },
   ```
   The backlink is added automatically. Add `backlinkCss` (step 4) only if something collides with it.
2. **`projects/<Display Name>.md`**: the project's page, served at `/c/projects/<display-name-in-kebab-case>/`.
   Copy the shape of `projects/Vietnamese Numbers.md`: front matter with `title` and `description`, an
   `# H1`, the image, a sentence or two, and the call-to-action link opening in a new tab:
   `<a href="/projects/<slug>/" target="_blank" rel="noopener"><strong>… ↗</strong></a>`.
3. **`projects/README.md`**: add a section to the Projects list in the same format as the others (heading
   linking to the page, description, call-to-action link, image). Ask where it should go if it isn't obvious;
   otherwise put it near the other hosted projects.
4. **`.github/workflows/deploy.yml`**: if the repo is **private**, add it to the list of repos in the
   `PROJECTS_TOKEN` comment, keeping the ones already listed that are still private.

## 3. Set up the project repo

1. **Redeploy on push**: add `.github/workflows/deploy-site.yml`, copied from an existing project
   (e.g. `C:\Git Repos\VietnameseNumbers\.github\workflows\deploy-site.yml`) so it stays identical. It
   runs `gh workflow run deploy.yml --repo maxcraig112/maxcraig112.github.io` on push to `main`, and only
   warns if its token is missing.
2. **Don't add a backlink or "by Max" link to the project's own code**: the site build injects the backlink,
   and keeping projects unaware of the site is the point of this setup.

## 4. Secrets

Never ask the user to paste a token into the chat, and never put one in a command line, a file or a URL.
Creating or widening a GitHub token is done by the user in the GitHub UI; setting a secret is done by the
user with a `!` command, which prompts for the value so it never passes through Claude.

Check what's already set: `gh secret list --repo maxcraig112/<repo>` and
`gh secret list --repo maxcraig112/maxcraig112.github.io` (names only; values can't be read).

- **`SITE_DEPLOY_TOKEN` in the project repo** (always needed): a fine-grained token with *Actions: Read and
  write* on `maxcraig112/maxcraig112.github.io`. The user can reuse the token the other projects use if they
  still have it, or make one at https://github.com/settings/personal-access-tokens/new. Ask them to run:
  `! gh secret set SITE_DEPLOY_TOKEN --repo maxcraig112/<repo>`
- **`PROJECTS_TOKEN` in the site repo** (only if the project repo is private): the existing token must be
  able to read the new repo. Fine-grained tokens list their repos, so the user has to edit it at
  https://github.com/settings/personal-access-tokens and add the repo with *Contents: Read-only*. Its value
  doesn't change, so the secret doesn't need setting again. If it was never set:
  `! gh secret set PROJECTS_TOKEN --repo maxcraig112/maxcraig112.github.io`

Confirm with `gh secret list` afterwards that the names are there.

## 5. Check it locally

1. `node scripts/build-projects.mjs`: the new project should print `-> public/projects/<slug> (backlink on N
   pages)` with N ≥ 1. `public/projects/` is gitignored, so nothing copied there gets committed.
2. Start the site with `npm run dev` in the background (http://127.0.0.1:4321). The dev server 404s on
   folder URLs ending in `/`, so open `/projects/<slug>/index.html`; the live site serves `/projects/<slug>/`
   fine.
3. Check, in a browser if one is available, otherwise by asking the user to look:
   - the project loads, with no 404s for its assets (the sub-path problem from step 1);
   - the backlink sits in the top-left without covering the project's own controls. If it does, add
     `backlinkCss` to the entry to move them, scoped to that page's selectors, e.g.
     `backlinkCss: "#search { top: 52px !important; }"` (as Mr and Mrs Australia does);
   - `/c/projects/<page>/` and the Projects list show the new entry, image and working link.
4. Give the user the local URLs so they can look too. Leave the dev server running for them, and stop it
   (only that one) when they're done.

## 6. Commit and deploy

Commit and push only when the user says to, and follow their memory/CLAUDE.md rules on commit attribution.
There are two repos to commit:

- **Project repo**: `deploy-site.yml` (and any sub-path fixes). Pushing it to `main` starts a site deploy,
  which will fail to clone a private repo until `PROJECTS_TOKEN` can read it, so sort out the secrets first.
- **Site repo**: the build-script entry, the project page, the Projects list and the workflow comment, in one
  commit like `Add <Display Name> to the site at /projects/<slug>/`. Pushing to `main` deploys.

After pushing, watch the deploy: `gh run list --repo maxcraig112/maxcraig112.github.io --workflow deploy.yml
--limit 3`, then `gh run watch <id>`. If the clone step fails, it's almost always `PROJECTS_TOKEN` not
covering the repo. When it's green, check https://maxcraig.me/projects/<slug>/ shows the project and the
backlink.

## Finish with a summary

Tell the user what changed in each repo, which secrets are set (and any they still need to set), the local
and live URLs, and anything left for them: token edits in GitHub, sub-path fixes in the project, or a build
step the project needs.
