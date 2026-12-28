# Maintaining feature status

This document describes how status data is stored, updated by hand, and reviewed with AI-assisted evidence collection.

## Principle

There is one source of truth: `data/status.json`. The page (`dist/index.html`) is generated from it and must not be edited by hand. Updates are split into two separate activities:

1. **Deterministic collection:** schema validation, signal-based evidence extraction and static site build.
2. **Judgement:** a human or an AI proposes status/notes changes from cited evidence. A human accepts or rejects them and commits the data change.

AI never writes directly to `data/status.json` in this workflow. It receives evidence and returns proposals; the maintainer applies accepted proposals. The repository persona and agent rules are in `AGENTS.md`.

## Data model

Top level:

- `meta.baseline`: the release the table describes (`name`, `version`, ISO `released` date).
- `meta.updated`: ISO date of the last data review.
- `meta.source`: upstream repository URL, release `ref` (tag) and exact 40-character `commit`.
- `meta.statuses`: ordered status definitions. Exactly these four ids are required: `stable`, `caveats`, `in-progress`, `not-implemented`. Their labels and definitions render in the summary, legend and filters.
- `meta.categories`: ordered category ids and display names, including functional categories plus `roadmap` and `wishlist`.
- `meta.sourceKinds`: exactly `code`, `manual`, `wiki`, `external`, ordered by `priority`; definitions drive the on-page source weighting legend and the colours of source links.
- `meta.tracks`: exactly `release`, `master`, `roadmap`, `wishlist`, ordered top-level sections. Every feature's `track` selects its section; `master` requires `Master only` and a functional category, `roadmap`/`wishlist` require `Not yet` and their matching category, and `release` uses shipped milestones.
- `meta.milestones`: ordered timeline entries `{ id, label, detail?, date?, released? }`. Labels drive the version filter and timeline; every label must match at least one feature's `milestone`. `date` is the upstream tag date (ISO date) shown in the timeline and filter. `released: false` marks unreleased milestones (outlined timeline marker, excluded from the `Released by <version>` filter).
- `meta.facts`: short project facts shown beside the reference release.
- `meta.links`: primary source links used by the method section.
- `quirks`: non-empty list of verified non-obvious behaviours `{ id, title, body, sources }`; body maximum 620 characters. Rendered in the Behaviour quirks section with weighted source links.
- `features`: ordered rows. Each row has:
  - `id`: stable slug.
  - `name`: short feature name.
  - `category`: one of `meta.categories[].id`.
  - `track`: one of `meta.tracks[].id` (`release`, `master`, `roadmap`, `wishlist`).
  - `status`: one of `meta.statuses[].id`.
  - `milestone`: exact `label` from `meta.milestones` (`Early`, `1.4.0`, `1.37.0`, `1.39.0`, `1.39.7`, `1.40.0`, `Master only`, `Not yet`). `Early` covers features present before 1.37; the timeline renders it separately from the chronological release rail.
  - `notes`: concise behaviour, limits and caveats (maximum 520 characters, backticks render as inline code).
  - `docConflict` (optional): resolved source contradiction, maximum 520 characters; rendered inline as a resolved documentation conflict. Resolve with release changelog and source code, cite both sides.
  - `sources`: non-empty list of `{ label, url }` references; URLs are classified by `sourceKindForUrl` (`code`, `manual`, `wiki`, `external`) and coloured by evidence weight.
  - `signals`: non-empty list of search terms used by the evidence collector. Include option names, command names, subsystem terms and changelog phrases.
  - `verified`: ISO date when this row was last checked.

Validation rules live in `scripts/validate-data.mjs` and run before every build.

## Manual update

Use this when you already know the change, or when applying accepted proposals.

1. Edit `data/status.json`.
   - Give the factual change a primary source in `sources`.
   - Choose the `track` (`release`, `master`, `roadmap`, `wishlist`) and keep its category and milestone constraints.
   - If sources disagree, resolve the conflict through the release changelog and source code, cite both sides and record the resolution in `docConflict`.
   - Adjust `signals` if you added a feature or renamed an option.
   - Update the row's `verified` date and `meta.updated`.
   - For a new reference release, update `meta.baseline` and `meta.source.ref` + `meta.source.commit`.
   - Add a new milestone entry to `meta.milestones` in timeline order before assigning its label to features. Set `date` to the upstream tag date and `released: false` only for milestones not in the baseline release.
2. Update `CHANGELOG.md` under `[Unreleased]`.
3. Run `just check` and `just lighthouse`.
   - `validate` checks the data schema, dates, links, categories and uniqueness.
   - `test` runs Bun tests.
   - `lint` / `format` check tooling.
   - `build` regenerates `dist/index.html`; the build also fails on invalid data.
   - `lighthouse` audits light and dark themes with thresholds.
4. Review `dist/index.html` in a browser at desktop and mobile widths (`just dev`).
5. Commit `data/status.json` together with any changed inputs; do not commit `dist/` (generated).
   Pushing to `main` runs CI and deploys automatically after checks pass.

## AI-assisted review

The goal is a periodic or release-time review that notices documentation and source changes, without letting a model silently rewrite statuses.

### 1. Collect evidence

```sh
just evidence
# or, against a specific checkout / ref:
bun scripts/collect-evidence.mjs --repo ../bcachefs-tools
bun scripts/collect-evidence.mjs --ref v1.40.2
```

The collector:

- Clones `https://github.com/koverstreet/bcachefs-tools.git` at the requested ref (default `master`) into `.cache/bcachefs-tools-<ref>` if that cache does not exist. Existing checkouts are used as-is; delete the matching cache directory to refresh, or pass `--repo <path>` for your own checkout.
- Records the inspected commit and compares it with `meta.source.commit`.
- Reads `Changelog.mdwn`, the manual and docs under `doc/` and `Documentation/`, `bcachefs.8`, `README.md`, and `src/**/*.rs` + `fs/**/*.rs`.
- Fetches the official `bcachefs.org` wiki pages (`Home`, `GettingStarted`, `Roadmap`, `Wishlist`, `FAQ`, `Compression`, `Encryption`, `Snapshots`, `Caching`, `ErasureCoding`, `Debugging`) on every run and extracts their readable content as citeable `bcachefs.org/<Page>:line` wiki hits with source URLs. Fetch failures are reported as warnings while the rest of the evidence is still collected.
- Fetches the 100 most recently updated open issues of `github.com/koverstreet/bcachefs-tools` via the GitHub API (pull requests are filtered out; `GITHUB_TOKEN`, `GH_TOKEN` or `GITHUB_API_TOKEN` is used when set, unauthenticated otherwise). Each issue becomes a citeable `github.com/koverstreet/bcachefs-tools/issues/<n>:line` hit (title on line 1, body below) with its URL, and `evidence.issues.open` lists number, title, labels, author and URL for every fetched issue so the AI review can spot new feature requests. Fetch failures are warnings, like wiki failures.
- Matches every feature's `signals` and keeps up to 4 changelog hits, 2 docs hits, 3 source hits, 2 wiki hits and 3 issue hits per feature, with `path:line` and changelog version headings.
- Reports unmatched signals as "unverified", never as proof of absence.
- Writes `reports/evidence.json`, `reports/ai-review.md` (prompt plus embedded evidence) and `reports/drift.md` when summarized with `just drift` (`bun run drift`).
- Warns when the inspected commit differs from baseline or when changelog headings newer than the baseline exist.

Useful triggers: after every release tag, after notable changelog merges, and on a scheduled cadence. The weekly GitHub Actions workflow automates evidence collection and AI proposals (see Weekly automated PR below).

### 2. Run the AI review

Send the contents of `reports/ai-review.md` to an AI agent or model that can also read the inspected repository (an agent with shell/read tooling is ideal; a plain model can work from the embedded evidence). The prompt in `prompts/status-review.md` enforces:

- Only the four allowed statuses.
- Baseline release versus unreleased `master` separation.
- Citation required for every proposal (`path:line`, changelog version, wiki page or GitHub issue). Open issues count as evidence that a bug or request exists; a caveat needs a reproduced problem on a named version, otherwise it goes to `questionsForMaintainer` or `newFeatureCandidates`.
- No wording churn for style alone.
- JSON-only output with `proposals`, `newFeatureCandidates` and `questionsForMaintainer`.

Example with a CLI agent that reads the repository:

```sh
pi -p "$(cat reports/ai-review.md)"
```

### 3. Review and apply

Treat the AI output as a pull request proposal, not as truth.

1. Open every cited line or changelog entry.
2. Reject claims without real evidence or with wrong baseline attribution.
3. Edit `data/status.json` manually with the accepted changes.
4. Update `meta.updated` and each changed feature's `verified` date.
5. Run `just check` and `just lighthouse`; inspect the diff and browser preview.
6. Commit the data change (and any script/prompt changes) separately from generated reports.

## Repository automation

### Weekly automated PR

The `Weekly status review` GitHub Actions workflow runs the same flow every Monday at 06:23 UTC and on manual dispatch. It calls OpenCode Go `deepseek-v4.1-flash` with the `OPENCODE_GO_API_KEY` repository secret and the endpoint `https://opencode.ai/inference/go/openai/v1/chat/completions`.

`scripts/ai-review.mjs` applies only proposals that include citations, reference an existing feature and pass schema validation. It updates `meta.updated` and the changed rows' `verified` date, runs `validate`, tests, lint, format, build and Lighthouse, then opens a PR labeled `status-data` for human review. Unknown ids, missing citations, invalid fields and no-op proposals are listed as skipped in the PR body. New feature candidates and maintainer questions are included for review but not applied. The job never merges, never pushes to `main`, and skips opening a new PR while another open `status-data` PR exists.

Repository prerequisite: Settings > Actions > General > Workflow permissions must have "Allow GitHub Actions to create and approve pull requests" enabled, otherwise `gh pr create` fails with `GitHub Actions is not permitted to create or approve pull requests` even though the job token has `pull-requests: write`. The workflow's default token permissions stay `read`; the job grants write scopes explicitly.

Local dry run against an existing evidence bundle:

```sh
OPENCODE_GO_API_KEY=... bun scripts/ai-review.mjs --dry-run
```

## Repository automation

- `.github/workflows/ci.yml` runs validation, tests, lint, formatting, build and Lighthouse (light and dark) for pushes and pull requests.
- After the checks pass on `main`, the same workflow deploys `dist/` to Cloudflare Pages. Repository secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- `.github/workflows/status-review.yml` runs weekly and on manual dispatch. It collects evidence from upstream `master`, calls OpenCode Go `deepseek-v4.1-flash` via `OPENCODE_GO_API_KEY`, validates and opens a human-review PR when there are accepted proposals, uploads `reports/` as an artifact, and opens a `Status review: bcachefs-tools vX.Y.Z` issue once per new changelog heading set.
- Static filters are shareable: `q`, `status` and `version` query parameters restore search, status and milestone filters (including `version=released` for all features released by the baseline). Clicking a milestone in the timeline sets the version filter and jumps to the feature table.
- Dependabot checks Bun dependencies and GitHub Actions weekly.
- Deployment is a separate job requiring both `check` and `lighthouse`; local builds never deploy.

## Release checklist

When a new `bcachefs-tools` release is tagged:

1. Resolve the tag commit: `git ls-remote https://github.com/koverstreet/bcachefs-tools.git 'refs/tags/vX.Y.Z^{}'` or `git rev-parse 'vX.Y.Z^{commit}'` in a checkout.
2. Update in `data/status.json`:
   - `meta.baseline.version` and `meta.baseline.released`
   - `meta.source.ref` and `meta.source.commit`
   - `meta.updated`
   - `meta.milestones`: add the new release label in chronological order before using it on rows.
3. Run evidence collection against the tag and against fresh `master`:
   ```sh
   bun scripts/collect-evidence.mjs --ref vX.Y.Z
   bun scripts/collect-evidence.mjs
   ```
   Each ref gets its own `.cache/bcachefs-tools-<ref>` clone, so remove that cache directory when you need a clean fetch.
4. Update rows from the changelog and manual for the release; mark unreleased master-only work as `in-progress` with `Master only` in `milestone` and a note saying it is not in the baseline.
5. Update `CHANGELOG.md` under `[Unreleased]`, review and update the static `Before upgrading` section in `src/page.html` for the new release, run `just check` and `just lighthouse`, preview on desktop and mobile, and open a pull request.

## Guardrails

- Do not let an AI agent directly modify `data/status.json` or merge without review. The weekly workflow may only commit validated, cited proposals to a bot branch and open a PR; it must never push to `main`, auto-merge or apply uncited proposals.
- Do not treat missing search hits (`unmatchedSignals`) as a negative status signal; absence of evidence is not evidence of absence.
- Keep `sources` pointing to upstream primary sources (manual, changelog tag URLs, official docs) rather than secondary write-ups.
- Source weighting is `code` > `manual` > `wiki` > `external`: release changelogs, tagged source code and commits outrank the manual and man page, which outrank the official wiki/FAQ/Roadmap/Wishlist. Record resolved contradictions in `docConflict` so the renderer shows them in the row; source links are colour-coded and the method section explains the legend. Known stale manual claims are called out in Before upgrading, for example the non-existent `bcachefs downgrade` command.
- Release, master, roadmap and wishlist items live in separate top-level tracks; the filter hides empty tracks. Do not mix wishlist ideas into roadmap commitments or into the release table.
- Official wiki pages (`bcachefs.org/Roadmap/`, `Wishlist/`, `FAQ/`, and feature pages) are fetched live by the collector, so roadmap and wishlist changes are picked up automatically. Fetch failures appear as warnings in `reports/evidence.json` and the run log; re-run the collector if a page was temporarily unavailable. The inspected release changelog and source remain authoritative for whether a feature is actually implemented in the baseline.
- Open upstream issues are collected live every run (100 most recently updated, PRs filtered out) and scanned by signal like the other corpora, plus listed in full as `evidence.issues.open` for the AI review. An open issue alone does not change a baseline status: it needs a reproduced problem on a named version for a caveat, or it becomes a `newFeatureCandidates`/`questionsForMaintainer` entry in the weekly PR. Issue and pull-request-only features must never be described as part of the baseline release.
- Patreon (`patreon.com/cw/bcachefs`) is not part of the evidence collector: posts are dynamically rendered and member-gated, and Patreon's `robots.txt` disallows `/api/` and `/rss/`. Treat it only as an optional manual announcement channel, not as status evidence.
- Do not include secrets or non-public data; the evidence reports and static site are public artifacts.
- Keep `.cache/`, `reports/` and `dist/` untracked via `.gitignore`.
- Never put deployment tokens in source or logs; use GitHub Actions secrets.
