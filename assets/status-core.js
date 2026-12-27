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
