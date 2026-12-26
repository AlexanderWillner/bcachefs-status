#!/usr/bin/env bun
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { validateStatusData } from "./validate-data.mjs";

const DEFAULT_API_URL = "https://opencode.ai/inference/go/openai/v1/chat/completions";
const DEFAULT_MODEL = "deepseek-v4.1-flash";
const TODAY = new Date().toISOString().slice(0, 10);

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractJsonObject(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Model response was empty");
  }
  let value = text.trim();
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) value = fenced[1].trim();
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");
  if (start === -1 || end < start) throw new Error("Model response contains no JSON object");
  return JSON.parse(value.slice(start, end + 1));
}

function normalizeSources(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const sources = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    if (!nonEmptyString(item.label) || !isHttpUrl(item.url)) return null;
    sources.push({ label: item.label.trim(), url: item.url.trim() });
  }
  return sources;
}

export function applyAIProposals(data, response, { today = TODAY } = {}) {
  const next = structuredClone(data);
  const proposals = Array.isArray(response?.proposals) ? response.proposals : [];
  const validStatuses = new Set(next.meta.statuses.map((status) => status.id));
  const byId = new Map(next.features.map((feature) => [feature.id, feature]));
  const seen = new Set();
  const changes = [];
  const skipped = [];

  for (const proposal of proposals) {
    if (!proposal || typeof proposal !== "object" || !nonEmptyString(proposal.id)) {
      skipped.push({ id: "?", reason: "malformed proposal" });
      continue;
    }
    const id = proposal.id;
    if (seen.has(id)) {
      skipped.push({ id, reason: "duplicate proposal for this feature" });
      continue;
    }
    seen.add(id);

    const feature = byId.get(id);
    if (!feature) {
      skipped.push({ id, reason: "unknown feature id" });
      continue;
    }
    const citations = Array.isArray(proposal.citations)
      ? proposal.citations.filter((citation) => nonEmptyString(citation))
      : [];
    if (citations.length === 0) {
      skipped.push({ id, reason: "missing citations" });
      continue;
    }
    if (citations.some((citation) => /Documentation\/future\//.test(citation))) {
      skipped.push({ id, reason: "cites unreleased Documentation/future design notes" });
      continue;
    }

    const updates = {};
    if (proposal.proposedStatus !== null && proposal.proposedStatus !== undefined) {
      if (!validStatuses.has(proposal.proposedStatus)) {
        skipped.push({ id, reason: `invalid status: ${String(proposal.proposedStatus)}` });
        continue;
      }
      updates.status = proposal.proposedStatus;
    }
    if (proposal.proposedMilestone !== null && proposal.proposedMilestone !== undefined) {
      if (!nonEmptyString(proposal.proposedMilestone)) {
        skipped.push({ id, reason: "invalid milestone" });
        continue;
      }
      updates.milestone = proposal.proposedMilestone.trim();
    }
    if (proposal.proposedNotes !== null && proposal.proposedNotes !== undefined) {
      if (!nonEmptyString(proposal.proposedNotes)) {
        skipped.push({ id, reason: "invalid notes" });
        continue;
      }
      updates.notes = proposal.proposedNotes.trim();
    }
    if (proposal.proposedSources !== null && proposal.proposedSources !== undefined) {
      const sources = normalizeSources(proposal.proposedSources);
      if (!sources) {
        skipped.push({ id, reason: "invalid proposed sources" });
        continue;
      }
      updates.sources = sources;
    }

    const fieldChanges = Object.entries(updates)
      .map(([field, after]) => ({ field, before: feature[field], after }))
      .filter(({ field, before, after }) =>
        field === "sources" ? JSON.stringify(after) !== JSON.stringify(before) : after !== before,
      );
    if (fieldChanges.length === 0) {
      skipped.push({ id, reason: "no effective changes" });
      continue;
    }

    const candidate = structuredClone(next);
    const candidateFeature = candidate.features.find((item) => item.id === id);
    Object.assign(
      candidateFeature,
      Object.fromEntries(fieldChanges.map(({ field, after }) => [field, after])),
    );
    candidateFeature.verified = today;
    candidate.meta.updated = today;
    const errors = validateStatusData(candidate, { today });
    if (errors.length > 0) {
      skipped.push({ id, reason: `validation failed: ${errors[0]}` });
      continue;
    }

    Object.assign(
      feature,
      Object.fromEntries(fieldChanges.map(({ field, after }) => [field, after])),
    );
    feature.verified = today;
    next.meta.updated = today;
    changes.push({
      id,
      name: feature.name,
      fields: fieldChanges,
      confidence: nonEmptyString(proposal.confidence) ? proposal.confidence : "unspecified",
      reason: nonEmptyString(proposal.reason) ? proposal.reason.trim() : "",
      citations,
    });
  }

  return {
    data: next,
    changes,
    skipped,
    summary: nonEmptyString(response?.summary) ? response.summary.trim() : "",
    newFeatureCandidates: Array.isArray(response?.newFeatureCandidates)
      ? response.newFeatureCandidates
      : [],
    questionsForMaintainer: Array.isArray(response?.questionsForMaintainer)
      ? response.questionsForMaintainer
      : [],
  };
}

function formatValue(value) {
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function renderPrBody(analysis, evidence, runUrl) {
  const lines = [
    "## Weekly AI status review",
    "",
    "Automated evidence-backed proposal from OpenCode Go `deepseek-v4.1-flash`.",
    "Every applied proposal had citations and passed data validation before this PR was opened.",
    "",
  ];
  if (analysis.summary) lines.push(analysis.summary, "");
  if (evidence?.baseline) {
    lines.push(
      `- Reference baseline: **bcachefs-tools ${evidence.baseline.version}** (${evidence.baseline.sourceRef})`,
      `- Inspected upstream: \`${evidence.inspected.commit}\` (${evidence.inspected.commitDate})`,
    );
  }
  if (runUrl) lines.push(`- Checks and evidence run: ${runUrl}`);
  lines.push("", "### Applied proposals", "");

  for (const change of analysis.changes) {
    lines.push(
      `#### ${change.id} (${change.name})`,
      "",
      `- Confidence: ${change.confidence}`,
      change.reason ? `- Reason: ${change.reason}` : "",
      `- Citations: ${change.citations.map((citation) => `\`${citation}\``).join(", ")}`,
    );
    for (const field of change.fields) {
      lines.push(
        `- ${field.field}: ${formatValue(field.after)}`,
        `  - Before: ${formatValue(field.before)}`,
      );
    }
    lines.push("");
  }

  if (analysis.skipped.length > 0) {
    lines.push("### Skipped proposals", "");
    for (const item of analysis.skipped) {
      lines.push(`- \`${item.id}\`: ${item.reason}`);
    }
    lines.push("");
  }
  if (analysis.newFeatureCandidates.length > 0) {
    lines.push("### New feature candidates (manual review)", "");
    for (const candidate of analysis.newFeatureCandidates) {
      lines.push(
        `- ${typeof candidate?.name === "string" ? candidate.name : "Unnamed candidate"}: ${
          typeof candidate?.why === "string" ? candidate.why : ""
        }`,
      );
      if (Array.isArray(candidate?.citations) && candidate.citations.length > 0) {
        lines.push(`  - Citations: ${candidate.citations.map((c) => `\`${c}\``).join(", ")}`);
      }
    }
    lines.push("");
  }
  if (analysis.questionsForMaintainer.length > 0) {
    lines.push("### Questions for maintainer", "");
    for (const question of analysis.questionsForMaintainer) {
      lines.push(`- ${typeof question === "string" ? question : JSON.stringify(question)}`);
    }
    lines.push("");
  }

  lines.push(
    "### Review checklist",
    "",
    "- [ ] Verify each cited manual, changelog or source line before merging.",
    "- [ ] Confirm released baseline behaviour is not confused with unreleased master work.",
    "- [ ] Confirm no unsupported claims, stale docs or wording churn remain.",
    "- [ ] Update `CHANGELOG.md` under `[Unreleased]` if needed.",
    "- [ ] Merge only after review; this workflow never merges or pushes to main.",
    "",
  );
  return lines.join("\n");
}

async function requestModel(prompt) {
  const apiKey = process.env.OPENCODE_GO_API_KEY;
  if (!apiKey) throw new Error("OPENCODE_GO_API_KEY is required");
  const apiUrl = process.env.OPENCODE_GO_API_URL || DEFAULT_API_URL;
  const model = process.env.OPENCODE_GO_MODEL || DEFAULT_MODEL;
  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "bcachefs-status-ai-review/1.0",
      "x-opencode-session": crypto.randomUUID(),
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 32768,
      stream: false,
    }),
    signal: AbortSignal.timeout(300_000),
  });
  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`OpenCode Go API returned HTTP ${response.status}: ${raw.slice(0, 500)}`);
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("OpenCode Go API returned invalid JSON");
  }
  const message = payload?.choices?.[0]?.message;
  const content = Array.isArray(message?.content)
    ? message.content.map((part) => part?.text ?? "").join("")
    : message?.content;
  if (!nonEmptyString(content)) {
    throw new Error("OpenCode Go API response contained no message content");
  }
  return { content, model, payload };
}

function formatEditedData(projectRoot, data) {
  const dataPath = join(projectRoot, "data", "status.json");
  writeFileSync(dataPath, `${JSON.stringify(data, null, 2)}\n`);
  const formatter = join(projectRoot, "node_modules", ".bin", "oxfmt");
  if (existsSync(formatter)) {
    const result = spawnSync(formatter, [dataPath], { cwd: projectRoot, encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`oxfmt failed: ${result.stderr || result.stdout}`);
    }
  }
}

async function main() {
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  const dryRun = process.argv.includes("--dry-run");
  const promptPath = join(projectRoot, "reports", "ai-review.md");
  const evidencePath = join(projectRoot, "reports", "evidence.json");
  if (!existsSync(promptPath)) {
    throw new Error("reports/ai-review.md is missing; run `bun run evidence` first");
  }

  const data = JSON.parse(readFileSync(join(projectRoot, "data", "status.json"), "utf8"));
  const evidence = existsSync(evidencePath)
    ? JSON.parse(readFileSync(evidencePath, "utf8"))
    : undefined;
  const runUrl =
    process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : undefined;

  const { content, model } = await requestModel(readFileSync(promptPath, "utf8"));
  writeFileSync(join(projectRoot, "reports", "ai-response.txt"), `${content}\n`);
  const response = extractJsonObject(content);
  const analysis = applyAIProposals(data, response, { today: TODAY });
  const changed = !dryRun && analysis.changes.length > 0;

  writeFileSync(
    join(projectRoot, "reports", "ai-proposal.json"),
    `${JSON.stringify({ model, response, analysis }, null, 2)}\n`,
  );
  writeFileSync(
    join(projectRoot, "reports", "pr-body.md"),
    renderPrBody(analysis, evidence, runUrl),
  );

  if (changed) formatEditedData(projectRoot, analysis.data);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
  }
  console.log(
    `${dryRun ? "[dry-run] " : ""}Applied ${analysis.changes.length} proposal(s), skipped ${analysis.skipped.length}.`,
  );
  for (const change of analysis.changes) {
    console.log(
      `- ${change.id}: ${change.fields.map((field) => field.field).join(", ")} (${change.confidence})`,
    );
  }
  console.log(`PR body: reports/pr-body.md${changed ? "; data/status.json updated" : ""}`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
