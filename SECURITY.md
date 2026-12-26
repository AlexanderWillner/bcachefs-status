# Security Policy

## Supported versions

Only the latest deployment from the `main` branch is supported:

- https://bcachefs-status.pages.dev/
- repository: https://github.com/AlexanderWillner/bcachefs-status

## Reporting a vulnerability

Do not open a public issue for an exploitable security problem.

Report it privately using GitHub's vulnerability reporting on the repository
Security tab (Security -> Advisories -> Report a vulnerability). If private
reporting is unavailable, contact the maintainer through GitHub
([@AlexanderWillner](https://github.com/AlexanderWillner)) before sharing
exploit details publicly.

Please include the affected URL or file, a minimal reproduction, the potential
impact and the commit or deployment you tested.

This repository contains a static status page, build scripts, evidence tooling
and CI workflows. It does not handle user accounts, payments or private data.
Security issues in the bcachefs filesystem itself should be reported through the
upstream channels listed at [bcachefs.org](https://bcachefs.org/).

## Secrets and generated content

Never commit tokens, API keys or private vulnerability details. Deployment
credentials belong in GitHub Actions secrets only. The generated site contains
only public data from `data/status.json`.
