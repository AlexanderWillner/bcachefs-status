export const STATUS_IDS = ["stable", "caveats", "in-progress", "not-implemented"];

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesQuery(haystack, query) {
  const needle = normalizeText(query);
  if (!needle) return true;
  const normalizedHaystack = normalizeText(haystack);
  return needle.split(" ").every((term) => normalizedHaystack.includes(term));
}

export function filterFeatures(features, { query = "", status = "all", milestone = "all" } = {}) {
  return features.filter(
    (feature) =>
      (status === "all" || feature.status === status) &&
      (milestone === "all" || feature.milestone === milestone) &&
      matchesQuery(feature.search ?? "", query),
  );
}

export function readFilterParams(
  search,
  { validStatuses = ["all"], validMilestones = ["all"] } = {},
) {
  const params = new URLSearchParams(search);
  const status = params.get("status");
  const milestone = params.get("version");
  return {
    query: params.get("q") ?? "",
    status: validStatuses.includes(status) ? status : "all",
    milestone: validMilestones.includes(milestone) ? milestone : "all",
  };
}

export function buildFilterParams({ query = "", status = "all", milestone = "all" } = {}) {
  const params = new URLSearchParams();
  const trimmed = query.trim();
  if (trimmed) params.set("q", trimmed);
  if (status !== "all") params.set("status", status);
  if (milestone !== "all") params.set("version", milestone);
  return params.toString();
}

export function sourceKindForUrl(url) {
  const value = String(url ?? "");
  if (
    value.includes("bcachefs-principles-of-operation.pdf") ||
    /\/bcachefs\.8(?:[#?]|$)/.test(value) ||
    value.includes("/doc/") ||
    value.includes("/Documentation/") ||
    value.includes("bcachefs-docs.readthedocs.io")
  ) {
    return "manual";
  }
  if (value.startsWith("https://github.com/koverstreet/bcachefs-tools/")) return "code";
  if (value.startsWith("https://bcachefs.org/")) return "wiki";
  return "external";
}

export function countByStatus(features, statusIds = STATUS_IDS) {
  const counts = Object.fromEntries(statusIds.map((id) => [id, 0]));
  for (const feature of features) {
    if (Object.hasOwn(counts, feature.status)) counts[feature.status] += 1;
  }
  return counts;
}

export function nextThemeState(rendered, system) {
  const target = rendered === "dark" ? "light" : "dark";
  return { target, stored: target === system ? null : target };
}
