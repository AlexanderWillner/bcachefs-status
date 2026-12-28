import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { validateStatusData } from "../scripts/validate-data.mjs";

const realData = JSON.parse(readFileSync(new URL("../data/status.json", import.meta.url), "utf8"));

const clone = () => structuredClone(realData);

describe("validateStatusData", () => {
  test("accepts the checked-in data", () => {
    expect(validateStatusData(realData, { today: "2026-12-27" })).toEqual([]);
  });

  test("rejects an unknown status", () => {
    const data = clone();
    data.features[0].status = "experimental";
    expect(validateStatusData(data, { today: "2026-12-27" })).toContain(
      `features[0] (${data.features[0].id}).status must be a defined status id`,
    );
  });

  test("rejects duplicate feature ids", () => {
    const data = clone();
    data.features[1].id = data.features[0].id;
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(errors.some((error) => error.includes("is duplicated"))).toBe(true);
  });

  test("requires sources, signals and a recent verification date", () => {
    const data = clone();
    data.features[0].sources = [];
    data.features[0].signals = [];
    data.features[0].verified = "2027-01-01";
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(errors.some((error) => error.includes(".sources must be a non-empty array"))).toBe(true);
    expect(errors.some((error) => error.includes(".signals must be a non-empty array"))).toBe(true);
    expect(errors.some((error) => error.includes(".verified cannot be in the future"))).toBe(true);
  });

  test("rejects malformed source URLs and missing categories", () => {
    const data = clone();
    data.features[0].sources[0].url = "ftp://example.org/file";
    data.features[0].category = "nope";
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(errors.some((error) => error.includes(".url must be an http(s) URL"))).toBe(true);
    expect(
      errors.some((error) => error.includes(".category must reference a defined category")),
    ).toBe(true);
  });

  test("requires the four defined status ids", () => {
    const data = clone();
    data.meta.statuses = data.meta.statuses.filter((status) => status.id !== "caveats");
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(
      errors.some((error) =>
        error.includes("must define exactly: stable, caveats, in-progress, not-implemented"),
      ),
    ).toBe(true);
  });

  test("rejects empty categories and too-long notes", () => {
    const data = clone();
    data.meta.categories.push({ id: "unused", name: "Unused category" });
    data.features[0].notes = "x".repeat(521);
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(errors.some((error) => error.includes('"unused" has no features'))).toBe(true);
    expect(errors.some((error) => error.includes("longer than 520 characters"))).toBe(true);
  });

  test("rejects unknown feature milestones and invalid milestone definitions", () => {
    const data = clone();
    data.features[0].milestone = "99.0";
    data.meta.milestones.push({ id: "early", label: "Unused milestone" });
    data.meta.milestones[0].released = "yes";
    data.meta.milestones[1].date = "2026-13-99";
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(errors.some((error) => error.includes("must reference a defined milestone label"))).toBe(
      true,
    );
    expect(errors.some((error) => error.includes("meta.milestones ids must be unique"))).toBe(true);
    expect(errors.some((error) => error.includes('"Unused milestone" has no features'))).toBe(true);
    expect(errors.some((error) => error.includes(".released must be a boolean"))).toBe(true);
    expect(errors.some((error) => error.includes(".date must be an ISO date"))).toBe(true);
  });

  test("rejects invalid tracks, source kinds, doc conflicts and quirks", () => {
    const data = clone();
    data.meta.sourceKinds = data.meta.sourceKinds.filter((kind) => kind.id !== "wiki");
    data.meta.tracks = data.meta.tracks.filter((track) => track.id !== "wishlist");
    data.features[0].track = "release";
    data.features[0].milestone = "Master only";
    data.features[0].docConflict = "x".repeat(521);
    data.quirks[0].sources = [];
    data.quirks[0].body = "x".repeat(621);
    const errors = validateStatusData(data, { today: "2026-12-27" });
    expect(errors.some((error) => error.includes("meta.sourceKinds must define exactly"))).toBe(
      true,
    );
    expect(errors.some((error) => error.includes("meta.tracks must define exactly"))).toBe(true);
    expect(
      errors.some((error) => error.includes("track release cannot use an unreleased milestone")),
    ).toBe(true);
    expect(
      errors.some((error) => error.includes("docConflict is longer than 520 characters")),
    ).toBe(true);
    expect(
      errors.some((error) => error.includes("quirks[0].body is longer than 620 characters")),
    ).toBe(true);
    expect(
      errors.some((error) => error.includes("quirks[0].sources must be a non-empty array")),
    ).toBe(true);
  });
});
