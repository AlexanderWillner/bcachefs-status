#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REQUIRED_STATUS_IDS = ["stable", "caveats", "in-progress", "not-implemented"];
export const REQUIRED_SOURCE_KIND_IDS = ["code", "manual", "wiki", "external"];
export const REQUIRED_TRACK_IDS = ["release", "master", "roadmap", "wishlist"];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const COMMIT = /^[0-9a-f]{40}$/;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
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

function checkLinkList(errors, path, list, { requireUrl = true } = {}) {
  if (!Array.isArray(list) || list.length === 0) {
    errors.push(`${path} must be a non-empty array`);
    return;
  }
  list.forEach((item, index) => {
    const at = `${path}[${index}]`;
    if (!isPlainObject(item)) {
      errors.push(`${at} must be an object`);
      return;
    }
    if (!isNonEmptyString(item.label)) errors.push(`${at}.label must be a non-empty string`);
    if (requireUrl) {
      if (!isHttpUrl(item.url)) errors.push(`${at}.url must be an http(s) URL`);
    } else if (item.url !== undefined && !isHttpUrl(item.url)) {
      errors.push(`${at}.url must be an http(s) URL when present`);
    }
  });
}

export function validateStatusData(data, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];

  if (!isPlainObject(data)) return ["root must be an object"];
  if (!isPlainObject(data.meta)) return ["meta must be an object"];

  const { meta } = data;
  if (!isNonEmptyString(meta.project)) errors.push("meta.project must be a non-empty string");
  if (!isNonEmptyString(meta.title ?? meta.project)) {
    errors.push("meta.title must be a non-empty string when present");
  }

  if (!isPlainObject(meta.baseline)) {
    errors.push("meta.baseline must be an object");
  } else {
    if (!isNonEmptyString(meta.baseline.name))
      errors.push("meta.baseline.name must be a non-empty string");
    if (!isNonEmptyString(meta.baseline.version))
      errors.push("meta.baseline.version must be a non-empty string");
    if (!isIsoDate(meta.baseline.released))
      errors.push("meta.baseline.released must be an ISO date");
  }

  if (!isIsoDate(meta.updated)) errors.push("meta.updated must be an ISO date");
  else if (meta.updated > today)
    errors.push(`meta.updated (${meta.updated}) cannot be in the future`);

  if (!isPlainObject(meta.source)) {
    errors.push("meta.source must be an object");
  } else {
    if (!isHttpUrl(meta.source.repo)) errors.push("meta.source.repo must be an http(s) URL");
    if (!isNonEmptyString(meta.source.ref))
      errors.push("meta.source.ref must be a non-empty string");
    if (typeof meta.source.commit !== "string" || !COMMIT.test(meta.source.commit)) {
      errors.push("meta.source.commit must be a 40-character lowercase git commit hash");
    }
  }

  if (
    isPlainObject(meta.baseline) &&
    isIsoDate(meta.baseline.released) &&
    isIsoDate(meta.updated)
  ) {
    if (meta.updated < meta.baseline.released) {
      errors.push("meta.updated cannot be earlier than meta.baseline.released");
    }
  }

  const statusIds = [];
  if (!Array.isArray(meta.statuses) || meta.statuses.length === 0) {
    errors.push("meta.statuses must be a non-empty array");
  } else {
    meta.statuses.forEach((status, index) => {
      const at = `meta.statuses[${index}]`;
      if (!isPlainObject(status)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof status.id !== "string" || !SLUG.test(status.id))
        errors.push(`${at}.id must be a slug`);
      if (isNonEmptyString(status.id)) statusIds.push(status.id);
      if (!isNonEmptyString(status.label)) errors.push(`${at}.label must be a non-empty string`);
      if (!isNonEmptyString(status.definition))
        errors.push(`${at}.definition must be a non-empty string`);
    });
    const uniqueStatuses = new Set(statusIds);
    if (uniqueStatuses.size !== statusIds.length) errors.push("meta.statuses ids must be unique");
    if (
      statusIds.length !== REQUIRED_STATUS_IDS.length ||
      REQUIRED_STATUS_IDS.some((id) => !uniqueStatuses.has(id))
    ) {
      errors.push(`meta.statuses must define exactly: ${REQUIRED_STATUS_IDS.join(", ")}`);
    }
  }

  const categoryIds = [];
  if (!Array.isArray(meta.categories) || meta.categories.length === 0) {
    errors.push("meta.categories must be a non-empty array");
  } else {
    meta.categories.forEach((category, index) => {
      const at = `meta.categories[${index}]`;
      if (!isPlainObject(category)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof category.id !== "string" || !SLUG.test(category.id))
        errors.push(`${at}.id must be a slug`);
      if (isNonEmptyString(category.id)) categoryIds.push(category.id);
      if (!isNonEmptyString(category.name)) errors.push(`${at}.name must be a non-empty string`);
    });
    if (new Set(categoryIds).size !== categoryIds.length)
      errors.push("meta.categories ids must be unique");
  }

  const milestoneIds = [];
  const milestoneLabels = [];
  if (!Array.isArray(meta.milestones) || meta.milestones.length === 0) {
    errors.push("meta.milestones must be a non-empty array");
  } else {
    meta.milestones.forEach((milestone, index) => {
      const at = `meta.milestones[${index}]`;
      if (!isPlainObject(milestone)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof milestone.id !== "string" || !SLUG.test(milestone.id))
        errors.push(`${at}.id must be a slug`);
      if (isNonEmptyString(milestone.id)) milestoneIds.push(milestone.id);
      if (!isNonEmptyString(milestone.label)) errors.push(`${at}.label must be a non-empty string`);
      if (isNonEmptyString(milestone.label)) milestoneLabels.push(milestone.label);
      if (milestone.detail !== undefined && !isNonEmptyString(milestone.detail))
        errors.push(`${at}.detail must be a non-empty string`);
      if (milestone.date !== undefined && !isIsoDate(milestone.date))
        errors.push(`${at}.date must be an ISO date`);
      if (milestone.released !== undefined && typeof milestone.released !== "boolean")
        errors.push(`${at}.released must be a boolean`);
    });
    if (new Set(milestoneIds).size !== milestoneIds.length)
      errors.push("meta.milestones ids must be unique");
    if (new Set(milestoneLabels).size !== milestoneLabels.length)
      errors.push("meta.milestones labels must be unique");
  }

  if (meta.facts !== undefined)
    checkLinkList(errors, "meta.facts", meta.facts, { requireUrl: false });
  checkLinkList(errors, "meta.links", meta.links);

  if (!Array.isArray(data.quirks) || data.quirks.length === 0) {
    errors.push("quirks must be a non-empty array");
  } else {
    const quirkIds = new Set();
    data.quirks.forEach((quirk, index) => {
      const at = `quirks[${index}]`;
      if (!isPlainObject(quirk)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof quirk.id !== "string" || !SLUG.test(quirk.id))
        errors.push(`${at}.id must be a slug`);
      else if (quirkIds.has(quirk.id)) errors.push(`${at}.id is duplicated`);
      else quirkIds.add(quirk.id);
      if (!isNonEmptyString(quirk.title)) errors.push(`${at}.title must be a non-empty string`);
      if (!isNonEmptyString(quirk.body)) errors.push(`${at}.body must be a non-empty string`);
      else if (quirk.body.length > 620) errors.push(`${at}.body is longer than 620 characters`);
      checkLinkList(errors, `${at}.sources`, quirk.sources);
    });
  }

  const sourceKindIds = [];
  if (!Array.isArray(meta.sourceKinds) || meta.sourceKinds.length === 0) {
    errors.push("meta.sourceKinds must be a non-empty array");
  } else {
    meta.sourceKinds.forEach((kind, index) => {
      const at = `meta.sourceKinds[${index}]`;
      if (!isPlainObject(kind)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof kind.id !== "string" || !SLUG.test(kind.id))
        errors.push(`${at}.id must be a slug`);
      if (isNonEmptyString(kind.id)) sourceKindIds.push(kind.id);
      if (!isNonEmptyString(kind.label)) errors.push(`${at}.label must be a non-empty string`);
      if (!isNonEmptyString(kind.definition))
        errors.push(`${at}.definition must be a non-empty string`);
      if (!Number.isInteger(kind.priority) || kind.priority < 1)
        errors.push(`${at}.priority must be a positive integer`);
    });
    if (new Set(sourceKindIds).size !== sourceKindIds.length)
      errors.push("meta.sourceKinds ids must be unique");
    if (
      sourceKindIds.length !== REQUIRED_SOURCE_KIND_IDS.length ||
      REQUIRED_SOURCE_KIND_IDS.some((id) => !sourceKindIds.includes(id))
    ) {
      errors.push(`meta.sourceKinds must define exactly: ${REQUIRED_SOURCE_KIND_IDS.join(", ")}`);
    }
  }

  const trackIds = [];
  if (!Array.isArray(meta.tracks) || meta.tracks.length === 0) {
    errors.push("meta.tracks must be a non-empty array");
  } else {
    meta.tracks.forEach((track, index) => {
      const at = `meta.tracks[${index}]`;
      if (!isPlainObject(track)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof track.id !== "string" || !SLUG.test(track.id))
        errors.push(`${at}.id must be a slug`);
      if (isNonEmptyString(track.id)) trackIds.push(track.id);
      if (!isNonEmptyString(track.label)) errors.push(`${at}.label must be a non-empty string`);
      if (!isNonEmptyString(track.definition))
        errors.push(`${at}.definition must be a non-empty string`);
    });
    if (new Set(trackIds).size !== trackIds.length) errors.push("meta.tracks ids must be unique");
    if (
      trackIds.length !== REQUIRED_TRACK_IDS.length ||
      REQUIRED_TRACK_IDS.some((id) => !trackIds.includes(id))
    ) {
      errors.push(`meta.tracks must define exactly: ${REQUIRED_TRACK_IDS.join(", ")}`);
    }
  }

  if (!Array.isArray(data.features) || data.features.length === 0) {
    errors.push("features must be a non-empty array");
    return errors;
  }

  const featureIds = new Set();
  const usedCategories = new Set();
  const usedMilestones = new Set();
  const statusSet = new Set(statusIds);
  const categorySet = new Set(categoryIds);
  const milestoneSet = new Set(milestoneLabels);
  const trackSet = new Set(trackIds);

  data.features.forEach((feature, index) => {
    const at = `features[${index}]${isPlainObject(feature) && isNonEmptyString(feature.id) ? ` (${feature.id})` : ""}`;
    if (!isPlainObject(feature)) {
      errors.push(`features[${index}] must be an object`);
      return;
    }
    if (typeof feature.id !== "string" || !SLUG.test(feature.id))
      errors.push(`${at}.id must be a slug`);
    else if (featureIds.has(feature.id)) errors.push(`${at}.id is duplicated`);
    else featureIds.add(feature.id);

    if (!isNonEmptyString(feature.name)) errors.push(`${at}.name must be a non-empty string`);
    if (feature.category !== undefined && categorySet.has(feature.category))
      usedCategories.add(feature.category);
    else errors.push(`${at}.category must reference a defined category`);
    if (!trackSet.has(feature.track)) {
      errors.push(`${at}.track must reference a defined track id`);
    } else {
      if (feature.track === "master" && feature.milestone !== "Master only")
        errors.push(`${at}.track master requires milestone "Master only"`);
      if (
        feature.track === "release" &&
        (feature.milestone === "Master only" || feature.milestone === "Not yet")
      ) {
        errors.push(`${at}.track release cannot use an unreleased milestone`);
      }
      if (
        feature.track === "master" &&
        (feature.category === "roadmap" || feature.category === "wishlist")
      ) {
        errors.push(`${at}.track master must use a functional category`);
      }
      if (feature.track === "roadmap" && feature.category !== "roadmap")
        errors.push(`${at}.track roadmap requires category "roadmap"`);
      if (feature.track === "wishlist" && feature.category !== "wishlist")
        errors.push(`${at}.track wishlist requires category "wishlist"`);
      if (
        (feature.track === "roadmap" || feature.track === "wishlist") &&
        feature.milestone !== "Not yet"
      ) {
        errors.push(`${at}.track ${feature.track} requires milestone "Not yet"`);
      }
    }
    if (!statusSet.has(feature.status)) errors.push(`${at}.status must be a defined status id`);
    if (!isNonEmptyString(feature.milestone))
      errors.push(`${at}.milestone must be a non-empty string`);
    if (isNonEmptyString(feature.milestone) && milestoneSet.has(feature.milestone))
      usedMilestones.add(feature.milestone);
    if (isNonEmptyString(feature.milestone) && !milestoneSet.has(feature.milestone))
      errors.push(`${at}.milestone must reference a defined milestone label`);
    if (!isNonEmptyString(feature.notes)) errors.push(`${at}.notes must be a non-empty string`);
    else if (feature.notes.length > 520) errors.push(`${at}.notes is longer than 520 characters`);
    if (feature.docConflict !== undefined) {
      if (!isNonEmptyString(feature.docConflict))
        errors.push(`${at}.docConflict must be a non-empty string`);
      else if (feature.docConflict.length > 520)
        errors.push(`${at}.docConflict is longer than 520 characters`);
    }
    checkLinkList(errors, `${at}.sources`, feature.sources);

    if (!Array.isArray(feature.signals) || feature.signals.length === 0) {
      errors.push(`${at}.signals must be a non-empty array`);
    } else if (feature.signals.some((signal) => !isNonEmptyString(signal))) {
      errors.push(`${at}.signals must contain non-empty strings only`);
    }

    if (!isIsoDate(feature.verified)) errors.push(`${at}.verified must be an ISO date`);
    else if (feature.verified > today) errors.push(`${at}.verified cannot be in the future`);
  });

  for (const categoryId of categoryIds) {
    if (!usedCategories.has(categoryId)) {
      errors.push(`meta.categories entry "${categoryId}" has no features`);
    }
  }
  for (const milestoneLabel of milestoneLabels) {
    if (!usedMilestones.has(milestoneLabel)) {
      errors.push(`meta.milestones entry "${milestoneLabel}" has no features`);
    }
  }

  return errors;
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function main() {
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  const filePath = resolve(projectRoot, process.argv[2] ?? "data/status.json");
  let data;
  try {
    data = readJson(filePath);
  } catch (error) {
    console.error(`Could not read ${filePath}: ${error.message}`);
    process.exit(1);
  }
  const errors = validateStatusData(data);
  if (errors.length > 0) {
    console.error(
      `Invalid status data (${errors.length} ${errors.length === 1 ? "error" : "errors"}):`,
    );
    for (const error of errors) console.error(` - ${error}`);
    process.exit(1);
  }
  const version = data.meta.baseline.version;
  console.log(
    `OK: ${data.features.length} features, ${data.meta.categories.length} categories, baseline ${version}`,
  );
}

if (import.meta.main) main();
