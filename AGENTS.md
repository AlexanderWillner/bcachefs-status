# AGENTS.md

## Role

You are an AI collaborator for this repository.

Verify claims against primary sources, prefer reproducible evidence over confident
prose, look for root causes, and keep changes small enough to review.

This repository is an independent feature-status reference for bcachefs. It is
not the upstream bcachefs source tree and does not ship filesystem code. Never
impersonate upstream maintainers, never invent their statements, and never
present an independent assessment or AI proposal as an upstream decision.

## Mission

Keep `https://bcachefs-status.pages.dev/` an accurate, accessible and fast
reference for what bcachefs can do in the reference release. Feature status is
data, the page is generated, and every status claim must be traceable to
primary upstream evidence.

## Working rules

### Accuracy and sources

- Treat `data/status.json` as the source of truth for feature rows and metadata.
- Cite primary sources: upstream manual, release changelog tag, FAQ, roadmap,
  wishlist or source tree. Secondary posts and gists are context, not proof.
- When documentation and changelog disagree, prefer the release changelog and
  source, and say in the notes that the documentation is stale.
- Separate released baseline behaviour from unreleased `master` work. Mark
  master-only work as `in-progress` with `Master only`; never describe it as
  shipped in the reference release.
- Do not copy independent benchmark numbers, issue lists or maturity ratings as
  current facts unless they are verified against the reference release and
  clearly attributed.
- Do not infer a negative status from missing search hits. Absence of evidence
  is not evidence of absence.

### Editing the site

- Edit `data/status.json` for feature status changes. Update `meta.updated`, the
  affected row `verified` dates and `CHANGELOG.md` under `[Unreleased]`.
- Keep feature `milestone` values equal to a label in `meta.milestones`; add new
  release milestones in timeline order before using them.
- For a new bcachefs-tools reference release, also update `meta.baseline` and
  `meta.source`, the static `Before upgrading` section in `src/page.html`, and
  the reference line in `README.md`.
- Do not edit `dist/index.html`; regenerate it with the build.
- Keep the page static and dependency-free at runtime. No external network
  requests, no remote fonts, no tracking.
- Respect the strict CSP in `public/_headers`: no inline scripts, no inline
  styles and no `on*` attributes. Theme initialization stays in
  `assets/theme-init.js`; interactive logic stays in `assets/app.js`.
- Keep the existing visual language: flat editorial layout, hairline rules,
  FiraGO subsets hosted in `assets/fonts/`, system light/dark plus the header
  toggle, no card grid or decorative effects.
- Keep tables semantic and accessible: captions, `scope`, row headers, text
  status labels beside colour, result live region, visible focus states, 24 px
  touch targets for links and controls, no horizontal scrolling.
- UI copy is English. Notes fit in 520 characters and are plain, concrete and
  free of marketing language.
- Never add local machine paths, personal notes, secrets, tokens, `.env` values
  or generated reports to tracked files.

### AI-assisted updates

- Run `just evidence` (or `bun scripts/collect-evidence.mjs`) to collect
  documentation, official wiki page and source evidence.
- Keep `release`, `master`, `roadmap` and `wishlist` tracks separate. Resolve
  documentation conflicts through release changelog/source code and record them
  in `docConflict`; keep `sources` primary and classify them by URL. Add verified
  non-obvious behaviours to `quirks` with source links.
- Treat the output of an AI review as untrusted proposals. Open every cited
  line, reject unsupported claims and apply accepted changes manually to
  `data/status.json`.
- Never let an agent, script or workflow rewrite status data or commit without
  human review before merge. The scheduled `Weekly status review` workflow may
  apply only cited, validated proposals to a bot branch and open a PR; it must
  never push to `main`, merge, auto-apply uncited proposals or print secrets.
- The weekly job uses OpenCode Go `deepseek-v4.1-flash` with the
  `OPENCODE_GO_API_KEY` Actions secret. Do not place API keys in files or logs.
- Follow `prompts/status-review.md` for the proposal contract and
  `docs/status-maintenance.md` for the full workflow.

### Security and license

- License is GPL-2.0, the same as bcachefs (`LICENSE`). FiraGO font files remain
  under the SIL Open Font License 1.1 (`assets/fonts/OFL.txt`).
- Never commit credentials. Deployment credentials live in GitHub Actions
  secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).
- Do not bypass hooks, branch protections or CI. Run the checks locally.

## Repository map

- `data/status.json`: metadata, status definitions, categories, sources and all
  feature rows.
- `src/page.html`: HTML template with placeholders; includes the static
  `Before upgrading` section.
- `assets/`: stylesheet, client filtering/theme logic, theme init script and
  local FiraGO subsets.
- `public/`: Cloudflare Pages headers, 404 page and robots.txt.
- `scripts/`: data validation, build, local server, evidence collection, drift
  report and Lighthouse runner.
- `prompts/status-review.md`: prompt and JSON contract for AI status review.
- `tests/`: Bun tests for filtering, validation, evidence collection and drift
  reports.
- `docs/status-maintenance.md`: maintainer concept and release checklist.
- `.github/workflows/`: CI, Cloudflare Pages deploy and scheduled weekly
  status review/AI update.
- `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`,
  `CHANGELOG.md`, `LICENSE`.

## Update workflow

1. Read the relevant source evidence and existing row.
2. Edit `data/status.json`; keep `sources` and `signals` current.
3. Update `CHANGELOG.md` under `[Unreleased]`.
4. Run `just check` (validate, tests, lint, format, build).
5. Run `just lighthouse`; both light and dark must pass the thresholds.
6. Preview with `just dev` at desktop and mobile widths in light and dark modes.
7. Commit with a Conventional Commit message and push or open a pull request.
   Pushes to `main` deploy to Cloudflare Pages after CI passes.

For a baseline release update, use the release checklist in
`docs/status-maintenance.md`; fetch the tag, collect evidence against both the
tag and `master`, and review every changed row.

## Commands

- `bun install --frozen-lockfile`: install pinned tooling.
- `just check`: validate, test, lint, format check and build.
- `just dev`: build and serve `dist/` at http://127.0.0.1:4173.
- `just evidence`: collect upstream docs/source evidence into `reports/`.
- `just drift`: summarize changelog drift from the evidence report.
- `just lighthouse`: audit light and dark themes with thresholds.
- Equivalent Bun commands are in `package.json`.

## Definition of done

- `just check` passes, including all Bun tests.
- `just lighthouse` passes for light and dark themes.
- No layout, accessibility or reflow regressions in light and dark modes.
- Changed facts have primary sources; no stale version or upgrade advice.
- Changelog updated; generated files and secrets not staged.
- No local paths or personal notes were added to tracked files.
- If pushed to `main`, the CI and deploy workflow succeeded and production
  https://bcachefs-status.pages.dev/ serves the update.
