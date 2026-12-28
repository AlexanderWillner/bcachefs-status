#!/usr/bin/env bun
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { validateStatusData } from "./validate-data.mjs";

export const KIND_LIMITS = { changelog: 4, docs: 2, source: 3, wiki: 2, issues: 3 };
export const ISSUES_REPO = "koverstreet/bcachefs-tools";
export const ISSUE_LIMIT = 100;
const MAX_LINE_LENGTH = 200;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function compileSignal(term) {
  const cleaned = term.trim();
  if (!cleaned) return null;
  // Short terms such as ACL, COW, FUSE or xz must not match inside longer words.
  if (cleaned.length <= 4) {
    const regex = new RegExp(`\\b${escapeRegExp(cleaned)}\\b`, "i");
    return (line) => regex.test(line);
  }
  const lower = cleaned.toLowerCase();
  return (line) => line.toLowerCase().includes(lower);
}

function truncate(line) {
  const text = line.trim().replace(/\s+/g, " ");
  return text.length > MAX_LINE_LENGTH ? `${text.slice(0, MAX_LINE_LENGTH - 3)}...` : text;
}

export function makeFile(path, text, lineVersions = null, url = null) {
  const lines = text.split(/\r?\n/);
  return {
    path,
    lines,
    linesLower: lines.map((line) => line.toLowerCase()),
    lineVersions,
    url,
  };
}

export const WIKI_PAGES = [
  { name: "Home", path: "bcachefs.org/Home", url: "https://bcachefs.org/" },
  {
    name: "Getting Started",
    path: "bcachefs.org/GettingStarted",
    url: "https://bcachefs.org/GettingStarted/",
  },
  { name: "Roadmap", path: "bcachefs.org/Roadmap", url: "https://bcachefs.org/Roadmap/" },
  { name: "Wishlist", path: "bcachefs.org/Wishlist", url: "https://bcachefs.org/Wishlist/" },
  { name: "FAQ", path: "bcachefs.org/FAQ", url: "https://bcachefs.org/FAQ/" },
  {
    name: "Compression",
    path: "bcachefs.org/Compression",
    url: "https://bcachefs.org/Compression/",
  },
  {
    name: "Encryption",
    path: "bcachefs.org/Encryption",
    url: "https://bcachefs.org/Encryption/",
  },
  {
    name: "Snapshots",
    path: "bcachefs.org/Snapshots",
    url: "https://bcachefs.org/Snapshots/",
  },
  { name: "Caching", path: "bcachefs.org/Caching", url: "https://bcachefs.org/Caching/" },
  {
    name: "Erasure Coding",
    path: "bcachefs.org/ErasureCoding",
    url: "https://bcachefs.org/ErasureCoding/",
  },
  {
    name: "Debugging",
    path: "bcachefs.org/Debugging",
    url: "https://bcachefs.org/Debugging/",
  },
];

function decodeHtmlEntities(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const code =
        entity[1].toLowerCase() === "x"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

export function wikiHtmlToText(html) {
  if (typeof html !== "string") return "";
  let content = html;
  const main = content.match(
    /<div[^>]*id=["']content["'][^>]*>([\s\S]*?)<div[^>]*id=["']footer["']/i,
  );
  if (main) {
    content = main[1];
  } else {
    const body = content.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (body) content = body[1];
  }
  content = content
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<div[^>]*class=["'][^"']*\btoc\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(
      /<\/?(?:p|div|section|article|h[1-6]|ul|ol|pre|blockquote|table|thead|tbody|tr|hr|dl|dt|dd|figure|figcaption)\b[^>]*>/gi,
      "\n",
    )
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(content)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

async function fetchWikiPage(page, fetcher, timeoutMs = 15000) {
  const response = await fetcher(page.url, {
    headers: { "user-agent": "bcachefs-status-evidence/1.0" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = wikiHtmlToText(await response.text());
  if (!text) throw new Error("empty content");
  return makeFile(page.path, text, null, page.url);
}

export async function fetchWikiPages({ fetcher = fetch, pages = WIKI_PAGES } = {}) {
  const results = await Promise.all(
    pages.map(async (page) => {
      try {
        return { file: await fetchWikiPage(page, fetcher) };
      } catch (error) {
        return { warning: `Could not fetch wiki page ${page.url}: ${error.message}` };
      }
    }),
  );
  return {
    files: results.filter((result) => result.file).map((result) => result.file),
    warnings: results.filter((result) => result.warning).map((result) => result.warning),
  };
}

export function issueToFile(issue) {
  const labels = (issue.labels ?? [])
    .map((label) => (typeof label === "string" ? label : label?.name))
    .filter(Boolean);
  const header = `[#${issue.number}] ${issue.title} (${issue.state}${labels.length ? `, ${labels.join(", ")}` : ""})`;
  const body = (issue.body ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return makeFile(
    `github.com/${ISSUES_REPO}/issues/${issue.number}`,
    [header, ...body].join("\n"),
    null,
    issue.html_url,
  );
}

export async function fetchGithubIssues({
  fetcher = fetch,
  token = null,
  repo = ISSUES_REPO,
  limit = ISSUE_LIMIT,
  timeoutMs = 30000,
} = {}) {
  try {
    const headers = {
      accept: "application/vnd.github+json",
      "user-agent": "bcachefs-status-evidence/1.0",
    };
    if (token) headers.authorization = `Bearer ${token}`;
    // The issues endpoint also returns pull requests, which can crowd a page:
    // keep paging until `limit` real issues are collected or results run out.
    const collected = [];
    for (let page = 1; page <= 5 && collected.length < limit; page += 1) {
      const url = `https://api.github.com/repos/${repo}/issues?state=open&sort=updated&direction=desc&per_page=100&page=${page}`;
      const response = await fetcher(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload)) throw new Error("unexpected API response");
      const pageIssues = payload.filter((item) => !item.pull_request);
      collected.push(...pageIssues);
      if (payload.length < 100) break;
    }
    const selected = collected.slice(0, limit);
    const issues = selected.map((item) => ({
      number: item.number,
      title: item.title,
      url: item.html_url,
      state: item.state,
      labels: (item.labels ?? [])
        .map((label) => (typeof label === "string" ? label : label?.name))
        .filter(Boolean),
      updatedAt: item.updated_at,
      author: item.user?.login ?? null,
    }));
    return {
      files: selected.map(issueToFile),
      issues,
      warnings: [],
    };
  } catch (error) {
    return {
      files: [],
      issues: [],
      warnings: [`Could not fetch GitHub issues from ${repo}: ${error.message}`],
    };
  }
}

export function collectFeatureEvidence(feature, corpus) {
  const hits = { changelog: [], docs: [], source: [], wiki: [], issues: [] };
  const seen = new Set();
  const matchedSignals = new Set();

  for (const signal of feature.signals) {
    const matches = compileSignal(signal);
    if (!matches) continue;

    for (const kind of ["changelog", "docs", "source", "wiki", "issues"]) {
      for (const file of corpus[kind] ?? []) {
        const index = file.lines.findIndex((line) => matches(line));
        if (index === -1) continue;

        matchedSignals.add(signal);
        const key = `${kind}:${file.path}:${index + 1}`;
        if (!seen.has(key) && hits[kind].length < KIND_LIMITS[kind]) {
          seen.add(key);
          const hit = {
            kind,
            path: file.path,
            line: index + 1,
            text: truncate(file.lines[index]),
          };
          if (file.url) hit.url = file.url;
          if (file.lineVersions?.[index]) hit.version = file.lineVersions[index];
          hits[kind].push(hit);
        }
        break;
      }
    }
  }

  return {
    hits,
    matchedSignals: feature.signals.filter((signal) => matchedSignals.has(signal)),
    unmatchedSignals: feature.signals.filter((signal) => !matchedSignals.has(signal)),
  };
}

function walkFiles(root, dir, extensions, out) {
  const full = join(root, dir);
  if (!existsSync(full)) return;
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const child = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(root, child, extensions, out);
    } else if (entry.isFile() && extensions.has(entry.name.split(".").pop())) {
      out.push(child.replaceAll("\\", "/"));
    }
  }
}

export function parseChangelogVersions(lines) {
  let current = null;
  return lines.map((line) => {
    const heading = line.match(/^##\s+(v?\d+\.\d+\.\d+\S*)/);
    if (heading) current = heading[1];
    return current;
  });
}

function loadCorpus(repoDir, wikiFiles = [], issueFiles = []) {
  const changelogRelative = "Changelog.mdwn";
  const changelogText = readFileSync(join(repoDir, changelogRelative), "utf8");
  const changelogLines = changelogText.split(/\r?\n/);
  const changelogVersions = parseChangelogVersions(changelogLines);

  const docPaths = [];
  walkFiles(repoDir, "doc", new Set(["tex", "rst", "md"]), docPaths);
  walkFiles(repoDir, "Documentation", new Set(["tex", "rst", "md"]), docPaths);
  for (const extra of ["bcachefs.8", "README.md"]) {
    if (existsSync(join(repoDir, extra))) docPaths.push(extra);
  }
  docPaths.sort();

  const sourcePaths = [];
  walkFiles(repoDir, "fs", new Set(["rs"]), sourcePaths);
  walkFiles(repoDir, "src", new Set(["rs"]), sourcePaths);
  sourcePaths.sort();

  return {
    changelog: [makeFile(changelogRelative, changelogText, changelogVersions)],
    docs: docPaths.map((path) => makeFile(path, readFileSync(join(repoDir, path), "utf8"))),
    source: sourcePaths.map((path) => makeFile(path, readFileSync(join(repoDir, path), "utf8"))),
    wiki: wikiFiles,
    issues: issueFiles,
    docFiles: docPaths.length,
    wikiPages: wikiFiles.length,
    issueFiles: issueFiles.length,
  };
}

function git(repoDir, args) {
  const result = spawnSync("git", ["-C", repoDir, ...args], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

function ensureRepo(repoDir, repoUrl, ref) {
  const gitDir = join(repoDir, ".git");
  if (existsSync(gitDir)) return;
  if (existsSync(repoDir) && readdirSync(repoDir).length > 0) {
    throw new Error(`${repoDir} exists but is not a git checkout; pass --repo <checkout>`);
  }
  const existed = existsSync(repoDir);
  mkdirSync(repoDir, { recursive: true });
  console.log(`Cloning ${repoUrl} (${ref}) into ${repoDir}...`);
  const result = spawnSync(
    "git",
    [
      "-c",
      "advice.detachedHead=false",
      "clone",
      "--quiet",
      "--depth",
      "1",
      "--branch",
      ref,
      "--single-branch",
      repoUrl,
      repoDir,
    ],
    { stdio: "inherit" },
  );
  if (result.status !== 0) {
    if (!existed) rmSync(repoDir, { recursive: true, force: true });
    throw new Error(`git clone failed for ref ${ref}`);
  }
}

function formatChangelogHeadings(text) {
  const versions = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^##\s+(v?\d+\.\d+\.\d+\S*)(?:\s+-\s+(.*))?$/);
    if (match) versions.push({ version: match[1], detail: match[2] ?? "" });
    if (versions.length >= 8) break;
  }
  return versions;
}

export function buildEvidence(
  data,
  repoDir,
  { wikiFiles = [], wikiWarnings = [], issueFiles = [], issueWarnings = [], issues = [] } = {},
) {
  const corpus = loadCorpus(repoDir, wikiFiles, issueFiles);
  const commit = git(repoDir, ["rev-parse", "HEAD"]);
  const commitDate = git(repoDir, ["log", "-1", "--format=%cs"]);
  const dirty = git(repoDir, ["status", "--porcelain"]).length > 0;
  const warnings = [...wikiWarnings, ...issueWarnings];

  if (commit !== data.meta.source.commit) {
    warnings.push(
      `Inspected commit ${commit} differs from baseline ${data.meta.source.ref} (${data.meta.source.commit}).`,
    );
  }
  if (dirty) warnings.push("Inspected checkout has uncommitted changes.");

  const changelogHeadings = formatChangelogHeadings(
    readFileSync(join(repoDir, "Changelog.mdwn"), "utf8"),
  );
  const baselineVersion = data.meta.baseline.version;
  const baselineIndex = changelogHeadings.findIndex(
    (heading) => heading.version.replace(/^v/, "") === baselineVersion,
  );
  const headingsSinceBaseline =
    baselineIndex === -1 ? changelogHeadings : changelogHeadings.slice(0, baselineIndex);

  const features = data.features.map((feature) => {
    const evidence = collectFeatureEvidence(feature, corpus);
    return {
      id: feature.id,
      name: feature.name,
      category: feature.category,
      current: {
        status: feature.status,
        milestone: feature.milestone,
        track: feature.track,
        notes: feature.notes,
        docConflict: feature.docConflict,
        sources: feature.sources,
        verified: feature.verified,
      },
      ...evidence,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    baseline: {
      name: data.meta.baseline.name,
      version: baselineVersion,
      released: data.meta.baseline.released,
      sourceRef: data.meta.source.ref,
      sourceCommit: data.meta.source.commit,
    },
    statuses: data.meta.statuses,
    milestones: data.meta.milestones,
    inspected: {
      repo: repoDir,
      commit,
      commitDate,
      dirty,
      changelogHeadings,
      headingsSinceBaseline,
    },
    warnings,
    corpus: {
      changelogFiles: corpus.changelog.length,
      docFiles: corpus.docFiles,
      sourceFiles: corpus.source.length,
      wikiPages: corpus.wikiPages,
      issues: corpus.issueFiles,
    },
    wiki: {
      pages: wikiFiles.map((file) => ({
        path: file.path,
        url: file.url,
        lines: file.lines.length,
      })),
    },
    issues: {
      repo: ISSUES_REPO,
      open: issues,
    },
    features,
  };
}

function parseArgs(argv) {
  const options = {
    ref: "master",
    repo: null,
    outDir: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--repo") options.repo = argv[++index];
    else if (arg === "--ref") options.ref = argv[++index];
    else if (arg === "--out") options.outDir = argv[++index];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function refSlug(ref) {
  return ref.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function main() {
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  const dataPath = join(projectRoot, "data", "status.json");
  const promptPath = join(projectRoot, "prompts", "status-review.md");
  const data = JSON.parse(readFileSync(dataPath, "utf8"));
  const errors = validateStatusData(data);
  if (errors.length > 0) {
    console.error("Invalid data/status.json; fix validation errors before collecting evidence.");
    for (const error of errors) console.error(` - ${error}`);
    process.exit(1);
  }

  const options = parseArgs(process.argv.slice(2));
  let repoDir;
  if (options.repo) {
    repoDir = resolve(options.repo);
    if (!existsSync(join(repoDir, ".git"))) {
      throw new Error(`--repo ${repoDir} is not a git checkout`);
    }
  } else {
    repoDir = join(projectRoot, ".cache", `bcachefs-tools-${refSlug(options.ref)}`);
    ensureRepo(repoDir, data.meta.source.repo, options.ref);
  }
  const outDir = options.outDir ? resolve(options.outDir) : join(projectRoot, "reports");

  const { files: wikiFiles, warnings: wikiWarnings } = await fetchWikiPages();
  const issueToken =
    process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_API_TOKEN || null;
  const {
    files: issueFiles,
    warnings: issueWarnings,
    issues,
  } = await fetchGithubIssues({ token: issueToken });
  const evidence = buildEvidence(data, repoDir, {
    wikiFiles,
    wikiWarnings,
    issueFiles,
    issueWarnings,
    issues,
  });
  const prompt = readFileSync(promptPath, "utf8");

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  const reviewDocument = `${prompt.trim()}\n\n## Evidence input\n\n\`\`\`json\n${JSON.stringify(evidence, null, 2)}\n\`\`\`\n`;
  writeFileSync(join(outDir, "ai-review.md"), reviewDocument);

  const unmatched = evidence.features
    .filter((feature) => feature.current.status !== "not-implemented")
    .flatMap((feature) => feature.unmatchedSignals.map((signal) => `${feature.id}: ${signal}`));
  const displayPath = (path) => (path.startsWith(projectRoot) ? relative(projectRoot, path) : path);
  console.log(`Wrote ${displayPath(join(outDir, "evidence.json"))}`);
  console.log(`Wrote ${displayPath(join(outDir, "ai-review.md"))}`);
  console.log(
    `Inspected ${evidence.inspected.commit.slice(0, 7)} (${evidence.inspected.commitDate}) against baseline ${data.meta.source.ref}; ${evidence.features.length} features; ${evidence.corpus.wikiPages}/${WIKI_PAGES.length} wiki pages and ${evidence.corpus.issues} open GitHub issues scanned.`,
  );
  for (const warning of evidence.warnings) console.warn(`Warning: ${warning}`);
  if (unmatched.length > 0) {
    console.warn(`Signals without hits (${unmatched.length}): ${unmatched.join("; ")}`);
  }
  if (evidence.inspected.headingsSinceBaseline.length > 0) {
    console.warn(
      `Changelog entries newer than baseline: ${evidence.inspected.headingsSinceBaseline
        .map((entry) => entry.version)
        .join(", ")}`,
    );
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  });
}
