#!/usr/bin/env bun
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const distDir = join(projectRoot, "dist");
const reportsDir = join(projectRoot, "reports");
const lighthouseBin = join(projectRoot, "node_modules", ".bin", "lighthouse");
const port = Number(process.env.LIGHTHOUSE_PORT ?? 4273);
const baseUrl = `http://127.0.0.1:${port}`;
const categories = ["performance", "accessibility", "best-practices", "seo"];
const thresholds = {
  performance: 0.9,
  accessibility: 1,
  "best-practices": 1,
  seo: 1,
};

if (!existsSync(join(distDir, "index.html"))) {
  console.error("dist/index.html is missing; run `just build` first.");
  process.exit(1);
}
if (!existsSync(lighthouseBin)) {
  console.error("lighthouse is not installed; run `bun install` first.");
  process.exit(1);
}
mkdirSync(reportsDir, { recursive: true });

const server = Bun.spawn([process.execPath, "scripts/serve.mjs"], {
  cwd: projectRoot,
  env: { ...process.env, PORT: String(port) },
  stdout: "ignore",
  stderr: "ignore",
});

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch {
      // Server still starting.
    }
    await Bun.sleep(100);
  }
  throw new Error(`Local server did not start on ${baseUrl}`);
}

function runLighthouse(theme) {
  const reportPath = join(reportsDir, `lighthouse-${theme}.json`);
  const flags = [
    `--only-categories=${categories.join(",")}`,
    "--output=json",
    `--output-path=${reportPath}`,
    "--quiet",
    "--chrome-flags=--headless=new --no-sandbox --disable-gpu --disable-dev-shm-usage --no-first-run --no-default-browser-check" +
      (theme === "dark" ? " --force-dark-mode" : ""),
    `${baseUrl}/`,
  ];
  const env = { ...process.env };
  const result = spawnSync(lighthouseBin, flags, {
    cwd: projectRoot,
    env,
    encoding: "utf8",
    timeout: 180000,
  });
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
    throw new Error(`Lighthouse failed for ${theme} (exit ${result.status ?? "unknown"})`);
  }
  return JSON.parse(readFileSync(reportPath, "utf8"));
}

function summarize(lhr, theme) {
  const scores = {};
  for (const category of categories) {
    scores[category] = Math.round((lhr.categories[category]?.score ?? 0) * 100);
  }
  const failures = [];
  for (const category of categories) {
    const auditRefs = lhr.categories[category]?.auditRefs ?? [];
    for (const ref of auditRefs) {
      if (!ref.weight) continue;
      const audit = lhr.audits[ref.id];
      if (!audit || audit.score === null || audit.score === undefined) continue;
      if (audit.score >= 1) continue;
      failures.push({
        category,
        id: audit.id,
        title: audit.title,
        score: audit.score,
        displayValue: audit.displayValue,
      });
    }
  }
  const belowThreshold = categories.filter(
    (category) => (lhr.categories[category]?.score ?? 0) < thresholds[category],
  );
  return { theme, scores, failures, belowThreshold };
}

function canRetry(result) {
  return (
    result.belowThreshold.length > 0 &&
    result.belowThreshold.every((category) => category === "performance")
  );
}

function printSummary(results) {
  console.log("\nLighthouse results:");
  console.log(["theme", ...categories, "status"].map((label) => label.padEnd(15)).join(" "));
  for (const result of results) {
    const status = result.belowThreshold.length === 0 ? "ok" : "FAIL";
    console.log(
      [
        result.theme,
        ...categories.map(
          (category) =>
            `${result.scores[category]}${result.belowThreshold.includes(category) ? "!" : ""}`,
        ),
        status,
      ]
        .map((value) => String(value).padEnd(15))
        .join(" "),
    );
  }
  for (const result of results) {
    if (result.failures.length === 0) continue;
    console.log(`\n${result.theme} audits below 100:`);
    for (const failure of result.failures) {
      console.log(
        `  [${failure.category}] ${failure.id} (${failure.score}) ${failure.title}${failure.displayValue ? `: ${failure.displayValue}` : ""}`,
      );
    }
  }
}

try {
  await waitForServer();
  const results = [];
  for (const theme of ["light", "dark"]) {
    let result = summarize(runLighthouse(theme), theme);
    if (canRetry(result)) {
      console.warn(`\n${theme}: performance below threshold on first run; retrying once.`);
      result = summarize(runLighthouse(theme), theme);
    }
    results.push(result);
  }
  printSummary(results);
  const failed = results.filter((result) => result.belowThreshold.length > 0);
  if (failed.length > 0) {
    console.error(
      `\nLighthouse thresholds failed: ${failed
        .map((result) => `${result.theme}: ${result.belowThreshold.join(", ")}`)
        .join("; ")}`,
    );
    process.exitCode = 1;
  } else {
    console.log(
      `\nLighthouse thresholds passed (reports in reports/lighthouse-{light,dark}.json).`,
    );
  }
} finally {
  server.kill();
}
