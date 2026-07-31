# Workflows

Both workflows are live and run on every push to `main`:

| File | Runs | What it guards |
|---|---|---|
| `ci.yml` | `push` to `main`, `pull_request` | `npm test`, `typecheck`, `build`, and a Playwright screenshot |
| `pages.yml` | `push` to `main`, `workflow_dispatch` | Builds `dist/` and deploys it to GitHub Pages |

## Pages

The workflow follows the canonical GitHub Actions Pages pattern
(`configure-pages` → `upload-pages-artifact` → `deploy-pages`), so it needs no
repo-specific configuration. It will fail until Pages is enabled once in
**Settings → Pages → Source: GitHub Actions** — that is a repository setting, not
something a workflow file can do. After that, every push to `main` builds and
deploys.

`base: './'` in `vite.config.ts` produces relative asset URLs, so the built
site works whether Pages serves it from the repo root or a subpath.

## Running the checks locally

The workflows only ever wrap commands that run locally, and `CLAUDE.md`'s
definition of done requires them anyway:

```sh
npm test && npm run typecheck && npm run build
npm run probe     # interaction checks a screenshot cannot make
npm run shoot     # one browser at a time — tools/lock.mjs enforces it
```
