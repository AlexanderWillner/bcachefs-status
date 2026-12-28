import { describe, expect, test } from "bun:test";
import {
  buildFilterParams,
  countByStatus,
  filterFeatures,
  matchesQuery,
  nextThemeState,
  normalizeText,
  readFilterParams,
  sourceKindForUrl,
} from "../assets/status-core.js";

const features = [
  {
    id: "snapshots",
    status: "caveats",
    milestone: "Early",
    search: normalizeText("snapshots key-versioned writable recursive snapshot"),
  },
  {
    id: "checksums",
    status: "stable",
    milestone: "Early",
    search: normalizeText("checksums crc32c data metadata integrity"),
  },
  {
    id: "dedupe",
    status: "not-implemented",
    milestone: "Not yet",
    search: normalizeText("data deduplication FAQ"),
  },
  {
    id: "zoned",
    status: "in-progress",
    milestone: "Master only",
    search: normalizeText("zoned ZNS SMR devices master only"),
  },
];

describe("status filtering", () => {
  test("normalizes case, accents and whitespace", () => {
    expect(normalizeText("  Café   Encryption ")).toBe("cafe encryption");
  });

  test("matches all whitespace-separated terms", () => {
    expect(matchesQuery("snapshots key-versioned writable", "snapshot")).toBe(true);
    expect(matchesQuery("snapshots key-versioned writable", "snapshot writable")).toBe(true);
    expect(matchesQuery("snapshots key-versioned writable", "snapshot encryption")).toBe(false);
    expect(matchesQuery("snapshots", "   ")).toBe(true);
  });

  test("filters by query and status together", () => {
    expect(filterFeatures(features, { query: "data" }).map((f) => f.id)).toEqual([
      "checksums",
      "dedupe",
    ]);
    expect(filterFeatures(features, { status: "caveats" }).map((f) => f.id)).toEqual(["snapshots"]);
    expect(
      filterFeatures(features, { query: "zns", status: "in-progress" }).map((f) => f.id),
    ).toEqual(["zoned"]);
    expect(filterFeatures(features, { query: "zns", status: "stable" })).toEqual([]);
  });

  test("filters diacritics in queries and haystacks", () => {
    expect(matchesQuery("café", "cafe")).toBe(true);
    expect(matchesQuery("cafe", "café")).toBe(true);
  });

  test("filters by milestone together with query and status", () => {
    expect(filterFeatures(features, { milestone: "Master only" }).map((f) => f.id)).toEqual([
      "zoned",
    ]);
    expect(
      filterFeatures(features, { query: "data", milestone: "Not yet" }).map((f) => f.id),
    ).toEqual(["dedupe"]);
    expect(filterFeatures(features, { milestone: "1.40.0" })).toEqual([]);
    expect(filterFeatures(features, { milestone: "Early" }).map((f) => f.id)).toEqual([
      "snapshots",
      "checksums",
    ]);
  });

  test("reads and builds shareable filter parameters", () => {
    const validStatuses = ["all", "stable", "caveats", "in-progress", "not-implemented"];
    const validMilestones = ["all", "released", "early", "v1-39", "not-yet"];
    expect(
      readFilterParams("?q=journal&status=caveats&version=released", {
        validStatuses,
        validMilestones,
      }),
    ).toEqual({ query: "journal", status: "caveats", milestone: "released" });
    expect(
      readFilterParams("?q=%20&status=unknown&version=unknown", {
        validStatuses,
        validMilestones,
      }),
    ).toEqual({ query: " ", status: "all", milestone: "all" });
    expect(
      buildFilterParams({ query: "  journal scrub  ", status: "caveats", milestone: "released" }),
    ).toBe("q=journal+scrub&status=caveats&version=released");
    expect(buildFilterParams({ query: "   " })).toBe("");
  });

  test("counts statuses and initializes zeroes", () => {
    expect(countByStatus(features)).toEqual({
      stable: 1,
      caveats: 1,
      "in-progress": 1,
      "not-implemented": 1,
    });
    expect(countByStatus(features.slice(0, 1))).toEqual({
      stable: 0,
      caveats: 1,
      "in-progress": 0,
      "not-implemented": 0,
    });
  });

  test("classifies source URLs by evidence strength", () => {
    expect(
      sourceKindForUrl("https://github.com/koverstreet/bcachefs-tools/blob/v1.40.2/Changelog.mdwn"),
    ).toBe("code");
    expect(
      sourceKindForUrl(
        "https://github.com/koverstreet/bcachefs-tools/blob/v1.40.2/fs/data/ec/head.rs#L496-L507",
      ),
    ).toBe("code");
    expect(sourceKindForUrl("https://bcachefs.org/bcachefs-principles-of-operation.pdf")).toBe(
      "manual",
    );
    expect(
      sourceKindForUrl("https://github.com/koverstreet/bcachefs-tools/blob/v1.40.2/bcachefs.8"),
    ).toBe("manual");
    expect(sourceKindForUrl("https://bcachefs.org/Roadmap/")).toBe("wiki");
    expect(sourceKindForUrl("https://gist.github.com/example/abc")).toBe("external");
  });

  test("chooses the opposite theme and clears the override when it matches the system", () => {
    expect(nextThemeState("light", "light")).toEqual({ target: "dark", stored: "dark" });
    expect(nextThemeState("dark", "dark")).toEqual({ target: "light", stored: "light" });
    expect(nextThemeState("dark", "light")).toEqual({ target: "light", stored: null });
    expect(nextThemeState("light", "dark")).toEqual({ target: "dark", stored: null });
  });
});
