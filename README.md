# bcachefs feature status

[![CI](https://github.com/AlexanderWillner/bcachefs-status/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexanderWillner/bcachefs-status/actions/workflows/ci.yml)

Live: https://bcachefs-status.pages.dev/

A static, accessible status reference for bcachefs features, compiled from the
upstream manual, release changelog and source, with a version filter and visual
release timeline.

Reference release: **bcachefs-tools 1.40.2** (15 December 2026). Data verified: 27 December 2026.

## Quick start

Requires [Bun](https://bun.sh/) and optionally [just](https://just.systems/).

```sh
bun install
just dev          # build and serve dist/ at http://127.0.0.1:4173
just check        # validate data, test, lint, format check, build
just lighthouse   # Lighthouse audits in light and dark themes
```

Without `just`, use `bun run validate`, `bun test`, `bun run lint`,
`bun run format`, `bun run build` and `bun run lighthouse`.

## Layout

```text
data/status.json             Single source of truth for metadata and feature rows
src/page.html                HTML template with placeholders
assets/                      Stylesheet, filtering logic, theme init and local FiraGO subsets
public/_headers              Cloudflare Pages security headers (CSP, permissions, font cache)
public/404.html              Static not-found page
scripts/build.mjs            Renders data/status.json + template into dist/
scripts/validate-data.mjs    Schema and consistency checks for status data
scripts/collect-evidence.mjs Collects upstream docs, official wiki pages and source evidence for AI review
scripts/ai-review.mjs       Calls OpenCode Go and applies validated, cited status proposals
scripts/drift-report.mjs     Summarizes upstream changelog drift for the scheduled review
scripts/lighthouse.mjs       Runs Lighthouse in light and dark themes with thresholds
scripts/serve.mjs            Tiny local static server for dist/
prompts/status-review.md     Prompt and output contract for AI-assisted status review
tests/                       Bun tests for filtering, validation, evidence, drift and AI proposals
docs/status-maintenance.md   Manual and AI-assisted update workflow
.github/workflows/           CI, Cloudflare Pages deployment and scheduled weekly status review
.github/                     CODEOWNERS, issue forms, PR template and Dependabot
AGENTS.md                    AI collaborator rules and update workflow
LICENSE                      GPL-2.0, same license as bcachefs
```

## Updating status data

1. Edit `data/status.json`. Every feature needs a status (`stable`, `caveats`,
   `in-progress` or `not-implemented`), a track (`release`, `master`, `roadmap`
   or `wishlist`), a milestone from `meta.milestones`, notes, at least one primary
   source, search `signals` and a verification date. If sources disagree, resolve
   it through changelog and code and record it in `docConflict`.
2. Update `meta.updated`, the feature's `verified` date and `CHANGELOG.md` under
   `[Unreleased]`.
3. Run `just check` and `just lighthouse`. The build regenerates
   `dist/index.html`; do not edit `dist/` by hand.

`meta.tracks` renders four separate top-level sections: `Release` (in 1.40.2),
`Master` (unreleased master work), `Roadmap` (official Roadmap work) and
`Wishlist` (Wishlist and FAQ ideas). `meta.sourceKinds` weights source links by
colour: changelog and code, manual/man page, official wiki, external. Resolved
documentation contradictions appear inline when `docConflict` is set. Feature
rows default to one compact line with notes and sources in an expandable
details control; verified non-obvious behaviours live in the `quirks` section.

`meta.milestones` controls the order and labels of the release timeline and the
version filter (`Early` for features present before 1.37, `1.4.0`, `1.37.0`,
`1.39.0`, `1.39.7`, `1.40.0`, `Master only`, `Not yet`). Add a new entry there
before using its label in feature rows; include the upstream tag `date`. Filter
state is shareable via `?q=...&status=...&version=...`; `version=released` selects
everything released by the current baseline.

For a feature-row change, editing `data/status.json` is enough: CI rebuilds and
publishes the site from `main`. For a new reference release, also update
`meta.baseline` and `meta.source`, the static `Before upgrading` section in
`src/page.html`, and the reference line in this README.

For the AI-assisted review path, run `just evidence`. It checks out the upstream
`bcachefs-tools` repository into `.cache/` (one cache per ref) if needed, scans
the changelog, manual/docs and Rust source against each feature's `signals`,
fetches the official `bcachefs.org` wiki pages (including Roadmap, Wishlist and
FAQ), and writes `reports/evidence.json` and `reports/ai-review.md`. Run `just drift`
to generate `reports/drift.md` from `reports/evidence.json`.
Feed `reports/ai-review.md` to an AI agent or model, review its cited proposals
manually, then apply accepted changes to `data/status.json`. Nothing is
auto-applied.

See [docs/status-maintenance.md](docs/status-maintenance.md) for the complete
concept, release checklist and guardrails.

## Automation and CI

- **CI** (`.github/workflows/ci.yml`) runs on pushes, pull requests and manual
  dispatch: validates data, runs tests, lints, checks formatting, builds the page
  and runs Lighthouse for light and dark themes.
- **Deployment** runs in the same workflow on `main` after checks and Lighthouse
  pass, uploading `dist/` to Cloudflare Pages. Required repository secrets:
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- **Weekly review** (`.github/workflows/status-review.yml`) runs Mondays at
  06:23 UTC and on manual dispatch. It collects evidence from upstream `master`,
  asks OpenCode Go `deepseek-v4.1-flash` for cited proposals using the
  `OPENCODE_GO_API_KEY` repository secret, applies only validated cited changes,
  runs validation, tests, lint, format, build and Lighthouse, and opens a
  `status-data` PR for human review. It never merges or pushes to `main`. If an
  open `status-data` PR already exists, it skips opening another. It also opens
  an issue when changelog headings newer than the reference release appear and
  uploads `reports/` as an artifact.
- **Dependabot** checks Bun dependencies and GitHub Actions weekly.

Required repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
and `OPENCODE_GO_API_KEY`. The weekly job runs full checks before opening its
PR, so review does not depend on a second workflow triggered by the bot PR.

Local builds and tests never deploy. Production deployment happens only through
the protected `main` branch workflow or an explicit authenticated
`wrangler pages deploy` command.

## Cloudflare Pages

`wrangler.toml` sets `pages_build_output_dir = "dist"`. Build output is fully
static and needs no runtime secrets.

- Project: `bcachefs-status`, production branch `main`, URL
  https://bcachefs-status.pages.dev/
- GitHub Actions deployment is configured in `.github/workflows/ci.yml`; store
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
- Manual fallback:

  ```sh
  bunx wrangler login
  bun run build
  bunx wrangler pages deploy dist --project-name bcachefs-status --branch main
  ```

`public/_headers`, `public/404.html` and `public/robots.txt` are copied into
`dist/` and served by Pages.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and status-change rules,
and [SECURITY.md](SECURITY.md) for private vulnerability reporting. Community
expectations are in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Changes are tracked
in [CHANGELOG.md](CHANGELOG.md).

## License

The project is licensed under the GNU General Public License v2.0, the same
license as bcachefs. See [LICENSE](LICENSE).

FiraGO font subsets in `assets/fonts/` are third-party work under the SIL Open
Font License 1.1; see `assets/fonts/OFL.txt`.

## Notes

- The page follows the system light/dark preference and offers a persistent
  header toggle for light or dark overrides. It uses `color-scheme` and
  `light-dark()`; theme initialization is an external script to keep the CSP
  strict.
- FiraGO is subset to Latin and hosted locally. Fonts use `font-display:
  optional` with preloads to avoid layout shift.
- `data/status.json` is a qualitative reading of upstream sources, not an
  upstream stability guarantee.
