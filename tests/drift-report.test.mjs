import { describe, expect, test } from "bun:test";
import { analyzeEvidence } from "../scripts/drift-report.mjs";

const baseEvidence = {
  baseline: {
    version: "1.40.2",
    released: "2026-12-15",
    sourceRef: "v1.40.2",
    sourceCommit: "66f0d4964a367d006e91e6a592eef4785eec3de5",
  },
  inspected: {
    commit: "7aea659be4c2c7298fbfbc4c74c1813e869a233d",
    commitDate: "2026-12-25",
    headingsSinceBaseline: [],
    warnings: [],
  },
  features: [
    {
      id: "checksums",
      current: { status: "stable" },
      unmatchedSignals: ["missing-term"],
    },
    {
      id: "dedupe",
      current: { status: "not-implemented" },
      unmatchedSignals: ["deduplication"],
    },
  ],
};

describe("drift report", () => {
  test("reports no drift when no changelog heading is newer than baseline", () => {
    const result = analyzeEvidence(baseEvidence);
    expect(result.drift).toBe(false);
    expect(result.title).toBe("Status review: bcachefs-tools 1.40.2");
    expect(result.body).toContain("headings newer than baseline: none");
    expect(result.body).toContain("checksums: missing-term");
    expect(result.body).not.toContain("deduplication");
  });

  test("reports drift for newer changelog headings and includes citations context", () => {
    const evidence = structuredClone(baseEvidence);
    evidence.inspected.headingsSinceBaseline = [
      { version: "v1.41.0", detail: "Thu Jan 15 2026" },
      { version: "v1.40.3", detail: "Mon Dec 29 2026" },
    ];
    evidence.inspected.warnings = [];
    evidence.warnings = ["Example warning"];
    const result = analyzeEvidence(evidence, {
      runUrl: "https://github.com/AlexanderWillner/bcachefs-status/actions/runs/42",
    });
    expect(result.drift).toBe(true);
    expect(result.title).toBe("Status review: bcachefs-tools v1.41.0, v1.40.3");
    expect(result.body).toContain("`v1.41.0`");
    expect(result.body).toContain("Example warning");
    expect(result.body).toContain("actions/runs/42");
    expect(result.body).toContain("reports/ai-review.md");
  });
});
