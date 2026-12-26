set shell := ["bash", "-euo", "pipefail", "-c"]

default: help

# Show available recipes
help:
    @just --list --unsorted

# Build the static site into dist/
build:
    bun scripts/build.mjs

# Run validation, tests, lint, format check and build
check: validate test lint format build

# Validate data/status.json
validate:
    bun scripts/validate-data.mjs

# Run tests
test:
    bun test

# Lint JavaScript with oxlint
lint:
    bun x oxlint .

# Check formatting with oxfmt
format:
    bun x oxfmt --check .

# Apply formatting with oxfmt
format-write:
    bun x oxfmt .

# Collect upstream documentation and source evidence, then write reports/ai-review.md
evidence *args:
    bun scripts/collect-evidence.mjs {{args}}

# Request AI status proposals from reports/ai-review.md (needs OPENCODE_GO_API_KEY)
ai-review *args:
    bun scripts/ai-review.mjs {{args}}

# Build and serve dist/ locally on http://127.0.0.1:4173
dev: build
    bun scripts/serve.mjs

# Summarize upstream changelog drift from reports/evidence.json
drift:
    bun scripts/drift-report.mjs

# Run Lighthouse against light and dark themes (thresholds: perf >= 90, others = 100)
lighthouse: build
    bun scripts/lighthouse.mjs
