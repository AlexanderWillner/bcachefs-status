# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/),
and this project adheres to Semantic Versioning. Version numbers refer to this
status page project, not to bcachefs.

## [Unreleased]

### Added

- Static bcachefs feature-status page for bcachefs-tools 1.40.2 (45 tracked
  features, 23 stable, 11 caveats, 2 in progress, 9 not implemented), generated
  from one validated data file.
- Search and status filtering with result announcements, accessible semantic
  tables and responsive layout.
- System light/dark support plus a persistent header theme toggle with
  FOUC-safe initialization and strict CSP compatibility.
- Locally hosted, subsetted FiraGO fonts under the SIL Open Font License.
- Data validation, evidence collector, upstream drift report and AI review
  prompt for documented status updates.
- Lighthouse audits for light and dark themes, with thresholds enforced in CI
  and local `just lighthouse`.
- Cloudflare Pages configuration, custom 404 page, robots.txt and security
  headers.
- GitHub Actions CI, automatic Cloudflare Pages deployment and a scheduled
  upstream status review workflow.
- Contributor documentation, license, security policy, code of conduct,
  changelog, issue forms and pull request template.

[Unreleased]: https://github.com/AlexanderWillner/bcachefs-status/commits/main
