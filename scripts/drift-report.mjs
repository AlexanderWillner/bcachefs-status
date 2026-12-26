#!/usr/bin/env bun
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function analyzeEvidence(evidence, { runUrl } = {}) {
  const baseline = evidence.baseline;
  const inspected = evidence.inspected;
  const headings = inspected.headingsSinceBaseline ?? [];
  const drift = headings.length > 0;
  const title = drift
    ? `Status review: bcachefs-tools ${headings.map((heading) => heading.version).join(", ")}`
    : `Status review: bcachefs-tools ${baseline.version}`;

  const unmatched = (evidence.features ?? [])
    .filter((feature) => feature.current.status !== "not-implemented")
    .flatMap((feature) =>
      (feature.unmatchedSignals ?? []).map((signal) => `${feature.id}: ${signal}`),
    );

  const lines = [
    "## Upstream status review",
    "",
    `- Reference baseline: **bcachefs-tools ${baseline.version}** (${baseline.released}, source ref \`${baseline.sourceRef}\`, commit \`${baseline.sourceCommit.slice(0, 7)}\`)`,
    `- Inspected upstream: \`${inspected.commit}\` (${inspected.commitDate})`,
    `- Changelog headings newer than baseline: ${
      drift
        ? headings
            .map(
              (heading) => `\`${heading.version}\`${heading.detail ? ` (${heading.detail})` : ""}`,
            )
            .join(", ")
        : "none"
    }`,
  ];

  if (evidence.warnings?.length > 0) {
    lines.push("- Warnings:", ...evidence.warnings.map((warning) => `  - ${warning}`));
  }
  if (unmatched.length > 0) {
    lines.push(
      `- Signals without hits (${unmatched.length}): ${unmatched.map((item) => `\`${item}\``).join(", ")}`,
      "",
      "Signals without hits are unverified, not proof that a feature is absent.",
    );
  }
  if (runUrl) lines.push(`- Workflow run and evidence artifacts: ${runUrl}`);
  lines.push(
    "",
    "The reports artifact contains `evidence.json`, `ai-review.md` and `drift.md`.",
    "",
    "Next steps: run `just evidence`, give `reports/ai-review.md` to an AI agent or review it manually, verify every cited proposal against primary sources, update `data/status.json`, run `just check` and `just lighthouse`, and open a pull request. Do not apply AI proposals without manual review.",
    "",
  );

  return { drift, title, body: lines.join("\n") };
}

function parseArgs(argv) {
  const options = {
    input: "reports/evidence.json",
    output: "reports/drift.md",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--input") options.input = argv[++index];
    else if (arg === "--output") options.output = argv[++index];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function main() {
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  const options = parseArgs(process.argv.slice(2));
  const inputPath = resolve(projectRoot, options.input);
  const outputPath = resolve(projectRoot, options.output);
  const evidence = JSON.parse(readFileSync(inputPath, "utf8"));
  const runUrl =
    process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : undefined;
  const result = analyzeEvidence(evidence, { runUrl });

  writeFileSync(outputPath, result.body);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `drift=${result.drift}\ntitle=${result.title}\n`);
  }
  console.log(`${result.drift ? "Drift detected" : "No changelog drift"}: ${result.title}`);
  console.log(`Wrote ${join(options.output)}`);
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
