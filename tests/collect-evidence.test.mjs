import { describe, expect, test } from "bun:test";
import {
  collectFeatureEvidence,
  compileSignal,
  makeFile,
  parseChangelogVersions,
} from "../scripts/collect-evidence.mjs";

describe("evidence collection", () => {
  test("matches short signals only as whole words", () => {
    const fuse = compileSignal("FUSE");
    expect(fuse("bcachefs mount -o fuse")).toBe(true);
    expect(fuse("writes were refused")).toBe(false);

    const xz = compileSignal("xz");
    expect(xz("XZ compression is planned")).toBe(true);
    expect(xz("xzvbnm")).toBe(false);
  });

  test("matches longer signals case-insensitively as substrings", () => {
    const match = compileSignal("erasure cod");
    expect(match("Erasure-coded stripes are supported")).toBe(false);
    expect(match("Erasure coding is no longer experimental")).toBe(true);
  });

  test("maps changelog lines to their version headings", () => {
    const versions = parseChangelogVersions([
      "# Changelog",
      "## v1.40.2 - Tue Dec 15 2026",
      " - fix",
      "## v1.40.0 - Sat Dec 12 2026",
      " - feature",
    ]);
    expect(versions).toEqual([null, "v1.40.2", "v1.40.2", "v1.40.0", "v1.40.0"]);
  });

  test("collects cited hits with limits and flags unmatched signals", () => {
    const corpus = {
      changelog: [
        makeFile(
          "Changelog.mdwn",
          "# Changelog\n## v1.41.0 - soon\n- zoned support update\n- zoned support fix",
          [null, "v1.41.0", "v1.41.0", "v1.41.0"],
        ),
      ],
      docs: [makeFile("doc/poo.tex", "Zoned devices are described here.")],
      source: [makeFile("fs/alloc/zones.rs", "// zoned device handling")],
    };

    const result = collectFeatureEvidence(
      { signals: ["zoned", "zoned device", "not-in-evidence"] },
      corpus,
    );

    expect(result.matchedSignals).toEqual(["zoned", "zoned device"]);
    expect(result.unmatchedSignals).toEqual(["not-in-evidence"]);
    expect(result.hits.changelog).toHaveLength(1);
    expect(result.hits.changelog[0]).toMatchObject({
      path: "Changelog.mdwn",
      line: 3,
      version: "v1.41.0",
    });
    expect(result.hits.docs).toHaveLength(1);
    expect(result.hits.source).toHaveLength(1);
    expect(result.hits.source[0]).toMatchObject({ path: "fs/alloc/zones.rs", line: 1 });
  });

  test("deduplicates hits shared by multiple signals", () => {
    const corpus = {
      changelog: [],
      docs: [makeFile("doc/poo.tex", "Reed-Solomon erasure coding")],
      source: [],
    };
    const result = collectFeatureEvidence({ signals: ["Reed-Solomon", "erasure cod"] }, corpus);
    expect(result.hits.docs).toHaveLength(1);
  });
});
