#!/usr/bin/env bun
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  countByStatus,
  normalizeText,
  sourceKindForUrl,
  STATUS_IDS,
} from "../assets/status-core.js";
import { validateStatusData } from "./validate-data.mjs";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const dataPath = join(projectRoot, "data", "status.json");
const templatePath = join(projectRoot, "src", "page.html");
const distDir = join(projectRoot, "dist");

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function inlineMarkup(value) {
  return escapeHtml(value).replace(/`([^`]+)`/g, "<code>$1</code>");
}

export function formatLongDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

function renderLinkList(links) {
  return links
    .map(({ label, url }) => `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></li>`)
    .join("");
}

function renderFacts(meta) {
  const rows = meta.facts.map(({ label, value, url }) => {
    const content = url
      ? `<a href="${escapeHtml(url)}">${escapeHtml(value)}</a>`
      : escapeHtml(value);
    return `<div><dt>${escapeHtml(label)}</dt><dd>${content}</dd></div>`;
  });
  rows.push(
    `<div><dt>Verified</dt><dd><time datetime="${escapeHtml(meta.updated)}">${escapeHtml(formatLongDate(meta.updated))}</time></dd></div>`,
  );
  return rows.join("\n            ");
}

function renderLegend(meta) {
  return meta.statuses
    .map(
      (status) => `<div class="legend-item">
            <dt><span class="status" data-status="${escapeHtml(status.id)}"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(status.label)}</span></dt>
            <dd>${escapeHtml(status.definition)}</dd>
          </div>`,
    )
    .join("\n          ");
}

function renderFilterButtons(meta) {
  const buttons = [
    `<button type="button" class="filter-button" data-status-filter="all" aria-pressed="true">All</button>`,
  ];
  for (const status of meta.statuses) {
    buttons.push(
      `<button type="button" class="filter-button" data-status-filter="${escapeHtml(status.id)}" aria-pressed="false"><span class="status-dot" data-status="${escapeHtml(status.id)}" aria-hidden="true"></span>${escapeHtml(status.label)}</button>`,
    );
  }
  return buttons.join("");
}

function formatMilestoneDate(isoDate) {
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

function renderMilestoneOptions(meta) {
  const option = (milestone) => {
    const suffix = milestone.date ? formatMilestoneDate(milestone.date) : milestone.detail;
    const label = suffix ? `${milestone.label} (${suffix})` : milestone.label;
    return `<option value="${escapeHtml(milestone.id)}">${escapeHtml(label)}</option>`;
  };
  const released = meta.milestones.filter((milestone) => milestone.released !== false);
  const unreleased = meta.milestones.filter((milestone) => milestone.released === false);
  const options = [
    `<option value="all">All versions</option>`,
    `<option value="released">Released by ${escapeHtml(meta.baseline.version)}</option>`,
  ];
  if (released.length > 0) {
    options.push(`<optgroup label="Milestones">${released.map(option).join("")}</optgroup>`);
  }
  if (unreleased.length > 0) {
    options.push(`<optgroup label="Unreleased">${unreleased.map(option).join("")}</optgroup>`);
  }
  return options.join("");
}

function renderRoadmapLegend(meta) {
  return meta.statuses
    .map(
      (status) =>
        `<li><span class="status-dot" data-status="${escapeHtml(status.id)}" aria-hidden="true"></span>${escapeHtml(status.label)}</li>`,
    )
    .join("");
}

function renderRoadmap(data) {
  const statusLabels = new Map(data.meta.statuses.map((status) => [status.id, status.label]));
  const renderFeatureLinks = (features) =>
    features
      .map((feature) => {
        const statusLabel = statusLabels.get(feature.status) ?? feature.status;
        return `<li><a href="#feature-${escapeHtml(feature.id)}" data-feature-link="${escapeHtml(feature.id)}" title="Status: ${escapeHtml(statusLabel)}"><span class="status-dot" data-status="${escapeHtml(feature.status)}" aria-hidden="true"></span><span>${inlineMarkup(feature.name)}</span><span class="visually-hidden">, ${escapeHtml(statusLabel)}</span></a></li>`;
      })
      .join("");
  const renderMeta = (milestone, features) => {
    const countLabel = `${features.length} ${features.length === 1 ? "feature" : "features"}`;
    const note = [
      milestone.date ? formatMilestoneDate(milestone.date) : null,
      milestone.detail,
      countLabel,
    ]
      .filter(Boolean)
      .join(" · ");
    return `<div class="roadmap-meta">
              <h3 class="roadmap-heading"><button type="button" class="roadmap-version roadmap-jump" data-milestone-jump="${escapeHtml(milestone.id)}" aria-label="Filter features by ${escapeHtml(milestone.label)}" title="Filter features by ${escapeHtml(milestone.label)}">${escapeHtml(milestone.label)}</button></h3>
              <p class="roadmap-meta-note">${escapeHtml(note)}</p>
            </div>`;
  };

  const renderCollapsibleFeatures = (milestone, features) => `<details class="roadmap-details">
              <summary class="roadmap-summary"><span class="roadmap-summary-action"><span class="roadmap-action-show">Show features</span><span class="roadmap-action-hide">Hide features</span><span class="roadmap-toggle" aria-hidden="true"></span></span></summary>
              <ul class="roadmap-features" aria-label="${escapeHtml(milestone.label)} features">${renderFeatureLinks(features)}</ul>
            </details>`;

  const earlyItems = data.meta.milestones
    .filter((milestone) => milestone.id === "early")
    .map((milestone) => {
      const features = data.features.filter((feature) => feature.milestone === milestone.label);
      if (features.length === 0) return "";
      return `<div class="roadmap-early" data-milestone="${escapeHtml(milestone.id)}">
            ${renderMeta(milestone, features)}
            ${renderCollapsibleFeatures(milestone, features)}
          </div>`;
    })
    .join("");

  const timelineMilestones = data.meta.milestones.filter((milestone) => milestone.id !== "early");
  const orderedMilestones = [
    ...timelineMilestones.filter((milestone) => milestone.released !== false).reverse(),
    ...timelineMilestones.filter((milestone) => milestone.released === false),
  ];
  const items = orderedMilestones
    .map((milestone) => {
      const features = data.features.filter((feature) => feature.milestone === milestone.label);
      if (features.length === 0) return "";
      const itemClass = ["roadmap-item"];
      if (milestone.released === false) itemClass.push("roadmap-item--future");
      const featuresMarkup =
        milestone.id === "not-yet"
          ? renderCollapsibleFeatures(milestone, features)
          : `<ul class="roadmap-features" aria-label="${escapeHtml(milestone.label)} features">${renderFeatureLinks(features)}</ul>`;
      return `<li class="${itemClass.join(" ")}" data-milestone="${escapeHtml(milestone.id)}">
            ${renderMeta(milestone, features)}
            ${featuresMarkup}
          </li>`;
    })
    .filter(Boolean)
    .join("\n          ");

  return `<div class="roadmap-track">
          <ol class="roadmap-list">
          ${items}
          </ol>
          ${earlyItems}
        </div>`;
}

function renderStats(features, meta) {
  const counts = countByStatus(features, STATUS_IDS);
  const items = [
    `<li><strong class="summary-value">${features.length}</strong><span class="summary-label">Features tracked</span></li>`,
  ];
  for (const status of meta.statuses) {
    items.push(
      `<li><strong class="summary-value">${counts[status.id] ?? 0}</strong><span class="summary-label"><span class="status-dot" data-status="${escapeHtml(status.id)}" aria-hidden="true"></span><span class="summary-label-text">${escapeHtml(status.label)}</span></span></li>`,
    );
  }
  return items.join("\n          ");
}

function renderSourceKey(meta) {
  return [...meta.sourceKinds]
    .sort((a, b) => a.priority - b.priority)
    .map(
      (kind) =>
        `<li class="source-key-item"><span class="source-dot" data-source-kind="${escapeHtml(kind.id)}" aria-hidden="true"></span>${escapeHtml(kind.label)}</li>`,
    )
    .join("");
}

function renderSourceKinds(meta) {
  return [...meta.sourceKinds]
    .sort((a, b) => a.priority - b.priority)
    .map(
      (kind) =>
        `<div><dt><span class="source-dot" data-source-kind="${escapeHtml(kind.id)}" aria-hidden="true"></span>${escapeHtml(kind.label)}</dt><dd>${escapeHtml(kind.definition)}</dd></div>`,
    )
    .join("");
}

function renderSourceLinks(sources, sourceKinds) {
  return sources
    .map(({ label, url }) => {
      const kindId = sourceKindForUrl(url);
      const kind = sourceKinds.get(kindId) ?? { label: kindId, definition: "" };
      const title = kind.definition ? `${kind.label}: ${kind.definition}` : kind.label;
      return `<a href="${escapeHtml(url)}" data-source-kind="${escapeHtml(kindId)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(`${label} (${kind.label})`)}"><span class="source-dot" data-source-kind="${escapeHtml(kindId)}" aria-hidden="true"></span>${escapeHtml(label)}</a>`;
    })
    .join('<span class="source-sep" aria-hidden="true">·</span>');
}

function renderSources(sources, sourceKinds) {
  return `<p class="row-sources"><span class="sources-label">Sources</span>${renderSourceLinks(sources, sourceKinds)}</p>`;
}

function renderQuirks(data) {
  const sourceKinds = new Map(data.meta.sourceKinds.map((kind) => [kind.id, kind]));
  return data.quirks
    .map(
      (quirk) => `<article class="quirk" id="quirk-${escapeHtml(quirk.id)}">
          <h3 class="quirk-title">${inlineMarkup(quirk.title)}</h3>
          <div class="quirk-body">
            <p>${inlineMarkup(quirk.body)}</p>
            ${renderSources(quirk.sources, sourceKinds)}
          </div>
        </article>`,
    )
    .join("\n        ");
}

function renderGroups(data) {
  const statusLabels = new Map(data.meta.statuses.map((s) => [s.id, s.label]));
  const categoryNames = new Map(data.meta.categories.map((c) => [c.id, c.name]));
  const milestones = new Map(data.meta.milestones.map((m) => [m.label, m]));
  const trackLabels = new Map(data.meta.tracks.map((t) => [t.id, t.label]));
  const sourceKinds = new Map(data.meta.sourceKinds.map((kind) => [kind.id, kind]));

  const renderFeatureRow = (feature) => {
    const statusLabel = statusLabels.get(feature.status);
    const milestone = milestones.get(feature.milestone);
    const milestoneDetail = milestone?.detail ?? "";
    const searchText = normalizeText(
      [
        trackLabels.get(feature.track),
        categoryNames.get(feature.category),
        feature.name,
        statusLabel,
        feature.milestone,
        milestoneDetail,
        feature.notes,
        feature.docConflict,
        ...feature.sources.map((source) => source.label),
        ...feature.signals,
      ].join(" "),
    );
    const milestoneTitle = milestoneDetail ? ` title="${escapeHtml(milestoneDetail)}"` : "";
    const conflict = feature.docConflict
      ? `\n                <p class="note-conflict"><strong>Resolved docs conflict:</strong> ${inlineMarkup(feature.docConflict)}</p>`
      : "";
    const sourceCount = feature.sources.length;
    const detailMeta = `${sourceCount} ${sourceCount === 1 ? "source" : "sources"}${feature.docConflict ? " · doc conflict" : ""}`;
    return `<tr id="feature-${escapeHtml(feature.id)}" data-feature-row data-status="${escapeHtml(feature.status)}" data-category="${escapeHtml(feature.category)}" data-track="${escapeHtml(feature.track)}" data-milestone="${escapeHtml(milestone?.id ?? "")}" data-available="${milestone?.released === false ? "false" : "true"}" data-search="${escapeHtml(searchText)}">
              <th scope="row"><span class="feature-name">${inlineMarkup(feature.name)}</span></th>
              <td class="cell-status" data-label="Status"><span class="status" data-status="${escapeHtml(feature.status)}"><span class="status-dot" aria-hidden="true"></span><span class="status-label">${escapeHtml(statusLabel)}</span></span></td>
              <td class="cell-since" data-label="Since"><span class="milestone"${milestoneTitle}>${escapeHtml(feature.milestone)}</span></td>
              <td class="cell-notes" data-label="Details">
                <details class="row-details">
                  <summary><span class="row-details-label">Notes &amp; sources</span><span class="row-details-meta">· ${escapeHtml(detailMeta)}</span></summary>
                  <div class="row-details-body">
                    <p class="note">${inlineMarkup(feature.notes)}</p>${conflict}
                    ${renderSources(feature.sources, sourceKinds)}
                  </div>
                </details>
              </td>
            </tr>`;
  };

  return data.meta.tracks
    .map((track) => {
      const trackFeatures = data.features.filter((feature) => feature.track === track.id);
      if (trackFeatures.length === 0) return "";
      const categories = data.meta.categories
        .map((category) => {
          const features = trackFeatures.filter((feature) => feature.category === category.id);
          if (features.length === 0) return "";
          const categoryKey = `${track.id}-${category.id}`;
          const rows = features.map(renderFeatureRow).join("\n            ");

          return `<section class="feature-group" id="category-${escapeHtml(categoryKey)}" data-category-section>
        <h4 class="group-title" id="category-${escapeHtml(categoryKey)}-title">${escapeHtml(category.name)}</h4>
        <div class="table-shell">
          <table class="feature-table">
            <caption class="visually-hidden">${escapeHtml(track.label)}: ${escapeHtml(category.name)} feature status</caption>
            <colgroup>
              <col class="col-feature">
              <col class="col-status">
              <col class="col-since">
              <col class="col-notes">
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Feature</th>
                <th scope="col">Status</th>
                <th scope="col">Since</th>
                <th scope="col">Notes &amp; sources</th>
              </tr>
            </thead>
            <tbody>
            ${rows}
            </tbody>
          </table>
        </div>
      </section>`;
        })
        .filter(Boolean)
        .join("\n        ");
      if (!categories) return "";
      const trackTitle =
        track.id === "release" ? `${track.label} ${data.meta.baseline.version}` : track.label;
      const countLabel = `${trackFeatures.length} ${trackFeatures.length === 1 ? "feature" : "features"}`;
      return `<section class="track-group" id="track-${escapeHtml(track.id)}" data-track-section="${escapeHtml(track.id)}">
        <header class="track-head">
          <h3 class="track-title">${escapeHtml(trackTitle)} <span class="track-count">${countLabel}</span></h3>
          <p class="track-definition">${escapeHtml(track.definition)}</p>
        </header>
        ${categories}
      </section>`;
    })
    .filter(Boolean)
    .join("\n\n        ");
}

export function renderPage(data, template) {
  const { meta, features } = data;
  const replacements = {
    VERSION: escapeHtml(meta.baseline.version),
    RELEASED: escapeHtml(formatLongDate(meta.baseline.released)),
    RELEASED_ISO: escapeHtml(meta.baseline.released),
    UPDATED: escapeHtml(formatLongDate(meta.updated)),
    UPDATED_ISO: escapeHtml(meta.updated),
    COMMIT_SHORT: escapeHtml(meta.source.commit.slice(0, 7)),
    TOTAL: String(features.length),
    FACTS: renderFacts(meta),
    STATS: renderStats(features, meta),
    LEGEND: renderLegend(meta),
    FILTER_BUTTONS: renderFilterButtons(meta),
    MILESTONE_OPTIONS: renderMilestoneOptions(meta),
    ROADMAP_LEGEND: renderRoadmapLegend(meta),
    ROADMAP: renderRoadmap(data),
    SOURCE_KEY: renderSourceKey(meta),
    SOURCE_KINDS: renderSourceKinds(meta),
    GROUPS: renderGroups(data),
    QUIRKS: renderQuirks(data),
    LINKS: renderLinkList(meta.links),
  };

  let html = template;
  for (const [key, value] of Object.entries(replacements)) {
    html = html.replaceAll(`{{${key}}}`, value);
  }
  const unreplaced = html.match(/\{\{[A-Z_]+\}\}/g);
  if (unreplaced)
    throw new Error(`Unreplaced template tokens: ${[...new Set(unreplaced)].join(", ")}`);
  return html;
}

function build() {
  const data = JSON.parse(readFileSync(dataPath, "utf8"));
  const errors = validateStatusData(data);
  if (errors.length > 0) {
    console.error("Cannot build: invalid data/status.json");
    for (const error of errors) console.error(` - ${error}`);
    process.exit(1);
  }

  const html = renderPage(data, readFileSync(templatePath, "utf8"));

  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });
  cpSync(join(projectRoot, "assets"), join(distDir, "assets"), { recursive: true });
  cpSync(join(projectRoot, "public"), distDir, { recursive: true });
  writeFileSync(join(distDir, "index.html"), html);

  console.log(
    `Built dist/index.html from data/status.json (${data.features.length} features, baseline ${data.meta.baseline.version})`,
  );
}

if (import.meta.main) build();
