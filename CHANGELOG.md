# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/),
and this project adheres to Semantic Versioning. Version numbers refer to this
status page project, not to bcachefs.

## [Unreleased]

### Added

- Static bcachefs feature-status page for bcachefs-tools 1.40.2 (77 tracked
  features, 23 stable, 16 caveats, 4 in progress, 34 not implemented), generated
  from one validated data file.
- Upstream master commit audit added master-only rows for file leases and forced
  btree node scans (`ignore_btree_bitmap`) and updated zoned-device progress.
- Top-level tracks separate Release, Master, Roadmap and Wishlist sections.
- Source links are colour-coded by evidence weight (`code` > `manual` > `wiki` >
  `external`) with a legend, and resolved documentation contradictions are
  recorded as `docConflict` on affected rows.
- Resolved conflicts include the 1.40.2 man page's old `data_replicas` cap,
  recursive subvolume listing, failure domains, online fsck, zoned devices,
  implemented Wishlist entries and the 1.40.2 bindgen packaging change.
- Compact one-line feature rows with expandable notes, conflicts and sources.
- Behaviour quirks section documenting hash-ordered directory entries (`find`)
  and same-inode/same-`st_dev` snapshot accounting (`du`), with source links.
- Corrected the stale manual claim about `bcachefs downgrade`: 1.40.2 has no such
  subcommand and `version_upgrade=incompatible` is one-way.
- Completed coverage audit against official Roadmap, Wishlist, FAQ, manual,
  changelog and source: added container filesystem mode, cloud storage
  management, Wishlist features and implemented per-file IO options and explicit
  mount helper rows.
- Upstream issue audit (#1165 AES-GCM-SIV, #990 `FALLOC_FL_UNSHARE_RANGE`,
  #1170 reflink indirect extents, #1316/#1319 scrub counting, #1327 snapshot
  listing, #1303 subvolume ioctl regression, #1234 FreeBSD FUSE) added issue
  sources and caveats; scrub moved to caveats, and resumable scrub,
  per-subvolume encryption keys and per-device read preference were added as
  Wishlist rows. The evidence collector now also fetches the 100 most recently
  updated open `koverstreet/bcachefs-tools` issues (PRs filtered out) as
  citeable issue hits and a full `evidence.issues.open` list, so the weekly
  AI review scans the upstream issue tracker every run.
- Evidence collector now fetches official `bcachefs.org` wiki pages
  (`Home`, `GettingStarted`, `Roadmap`, `Wishlist`, `FAQ`, feature pages) on
  every run and emits citeable wiki hits with source URLs; fetch failures are
  surfaced as warnings.
- Added stable Journal & crash recovery row covering prefix-consistent recovery,
  fsync semantics and bad flush/FUA tolerance; separated encryption behavior
  caveats from unimplemented Wishlist extensions; added Sparse files, hole
  punching & fallocate row with error-extent caveat.
- Container verification against bcachefs-tools 1.38.6 confirmed image
  create/show-super/fsck and FUSE mounting with SYS_ADMIN, and surfaced two
  version caveats: tiny source images can fall below the 512-bucket minimum, and
  the FUSE readdir loop in older builds is fixed in 1.40.2.
- Added Configurationless tiering and AES-GCM encryption Wishlist entries from
  developer comments, with external source links and feature-gap caveats kept
  separate from baseline behavior.
- Search, status and version filtering with result announcements, shareable URL
  parameters and a cumulative `Released by 1.40.2` option, accessible semantic tables
  and responsive layout.
- Visual release timeline grouping features by milestone (`Early` before 1.37,
  chronological releases through `1.40.0`, plus unreleased `Master only` and
  `Not yet`), with clickable milestones, inline status legend, upstream tag dates
  and linked feature names.
- System light/dark support plus a persistent header theme toggle with
  FOUC-safe initialization and strict CSP compatibility.
- Locally hosted, subsetted FiraGO fonts under the SIL Open Font License.
- Data validation, evidence collector, upstream drift report and AI review
  prompt for documented status updates.
- Weekly GitHub Actions status review using OpenCode Go
  `deepseek-v4.1-flash` with `OPENCODE_GO_API_KEY`; cited, validated proposals
  are applied to a bot branch and opened as a human-review PR, with full local
  checks and Lighthouse run first. Uncited, invalid and no-op proposals are
  skipped and reported.
- Lighthouse audits for light and dark themes, with thresholds enforced in CI
  and local `just lighthouse`.
- Cloudflare Pages configuration, custom 404 page, robots.txt and security
  headers.
- GitHub Actions CI, automatic Cloudflare Pages deployment and a scheduled
  weekly status review workflow.
- Contributor documentation, license, security policy, code of conduct,
  changelog, issue forms and pull request template.
- `AGENTS.md` with AI collaborator rules and maintenance workflow.
- Performance section summarizing third-party benchmarks (Phoronix OpenZFS
  2.4 vs. Bcachefs 1.40 comparison and Bartosz Fenski's modern-fs-benchmark)
  with workload/hardware caveats; no benchmark result is part of the baseline.
- Release timeline now lists the newest release first (unreleased Master
  only and Not yet follow the released milestones, Early stays last);
  stronger H1/H2 contrast and a heavier separator before the Master track.
- Header navigation now follows the on-page section order (Timeline first,
  Performance between Quirks and Upgrade notes).
- Inline forward error correction row now links the open CRC32C bitflip
  repair PRs #572 and #714 (neither in the 1.40.2 baseline).
- Timeline "Not yet" block (34 features) is collapsible like Early, so it
  no longer dominates the page on mobile.
- Optional collapsible feature comparison table for bcachefs 1.40.2 against
  Btrfs and OpenZFS, using compact check/partial/no marks with a legend,
  per-row links to official Btrfs and OpenZFS documentation and a responsive
  layout.
- Floating Feedback button linking to the GitHub issue chooser for site issues
  and status corrections.
- Comparison table now shows the date its Btrfs and OpenZFS documentation was
  checked.
- Comparison symbols show a summary on hover and open a detail panel with the
  source link on click.

### Changed

- Release track heading reads "Release" without repeating the version shown at
  the top; its definition says "available" instead of "shipped" and
  "partially implemented work" instead of "partial work".
- Moved subvolumes and erasure coding from stable to caveats based on open
  upstream issues #1303 (1.40.2 rejects absolute `AT_FDCWD` snapshot-create and
  destroy paths) and #1306 (member evacuation can stop when copygc cannot free
  a full member's fragmented stripe space; seen on v1.40.2, reproduced on
  unreleased master), from the first weekly AI status review PR.
- Clarified that automatic journal scrub only runs with
  `scrub_recent_journal_entries=always`; the default `unclean` policy currently
  does nothing.
- Added a "Before upgrading" section covering package versions, DKMS build
  requirements, on-disk format compatibility and the `fsck` exit-code change.
- Added scope clarifications plus links to the issue tracker, upstream CI
  dashboard, independent 1.40.1 assessment and status-correction issue form.
- Documented that feature-row updates live in `data/status.json`, while release
  updates also touch the static upgrade notes and README reference line.
- Lighthouse runner relies on automatic Chrome discovery or `CHROME_PATH`
  instead of a macOS-only Chrome path.

### Fixed

- Feedback button is hidden when the page is printed.
- Lighthouse runner retries a theme once when only performance falls below the
  threshold, avoiding transient CI failures.

- Corrected the inline data limit, format upgrade policy, discard reserve,
  degraded mount and fsck notes against the 1.40.2 source. Added source links
  for the corrected claims and attributed the stability assessment to upstream.
- Added source links for journal replica fallback, checksum option names,
  degraded mount timeout, nocow scrub limits, fsck damage tracking and safe
  inspection with `nochanges`; removed unsourced wording from zoned devices and
  deduplication notes and fixed the format changelog link label.
- Documented that `just drift` generates the drift report.

[Unreleased]: https://github.com/AlexanderWillner/bcachefs-status/commits/main
