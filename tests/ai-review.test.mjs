import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyAIProposals, extractJsonObject, renderPrBody } from "../scripts/ai-review.mjs";

const realData = JSON.parse(readFileSync(new URL("../data/status.json", import.meta.url), "utf8"));
const TODAY = realData.meta.updated;

describe("AI review response parsing", () => {
  test("extracts a JSON object from fenced or prose-wrapped output", () => {
    expect(extractJsonObject('```json\n{"proposals":[]}\n```')).toEqual({ proposals: [] });
    expect(
      extractJsonObject('Here is the review:\n{"summary":"ok","proposals":[]}\nDone.'),
    ).toEqual({
      summary: "ok",
      proposals: [],
    });
  });

  test("rejects empty or non-JSON responses", () => {
    expect(() => extractJsonObject("")).toThrow("empty");
    expect(() => extractJsonObject("no json here")).toThrow("no JSON object");
  });
});

describe("AI proposal application", () => {
  const validProposal = {
    id: "journal-replicas",
    proposedStatus: "caveats",
    proposedMilestone: null,
    proposedNotes: "Tested proposal for journal replica behaviour.",
    proposedSources: [
      {
        label: "Changelog 1.40.0",
        url: "https://github.com/koverstreet/bcachefs-tools/blob/v1.40.0/Changelog.mdwn",
      },
    ],
    confidence: "high",
    reason: "Evidence supports the change.",
    citations: ["Changelog 1.40.0:277"],
  };

  test("applies valid cited proposals, updates dates and keeps input immutable", () => {
    const before = structuredClone(realData);
    const result = applyAIProposals(
      realData,
      { summary: "One update.", proposals: [validProposal] },
      { today: TODAY },
    );
    expect(result.changes).toHaveLength(1);
    expect(result.skipped).toHaveLength(0);
    expect(realData).toEqual(before);
    const feature = result.data.features.find((item) => item.id === "journal-replicas");
    expect(feature.status).toBe("caveats");
    expect(feature.notes).toBe("Tested proposal for journal replica behaviour.");
    expect(feature.sources).toEqual(validProposal.proposedSources);
    expect(feature.verified).toBe(TODAY);
    expect(result.data.meta.updated).toBe(TODAY);
  });

  test("skips uncited, unknown, invalid and no-op proposals", () => {
    const journalFeature = realData.features.find((feature) => feature.id === "journal-replicas");
    const cases = [
      [{ ...validProposal, citations: [] }, "missing citations"],
      [
        { ...validProposal, citations: ["Documentation/future/example.rst:10"] },
        "cites unreleased Documentation/future design notes",
      ],
      [{ ...validProposal, id: "does-not-exist" }, "unknown feature id"],
      [{ ...validProposal, proposedStatus: "experimental" }, "invalid status: experimental"],
      [
        { ...validProposal, proposedNotes: "x".repeat(521) },
        "journal-replicas).notes is longer than 520 characters",
      ],
      [
        {
          id: "journal-replicas",
          proposedStatus: null,
          proposedMilestone: null,
          proposedNotes: journalFeature.notes,
          proposedSources: null,
          citations: ["Changelog 1.40.0:277"],
        },
        "no effective changes",
      ],
      [
        { ...validProposal, proposedSources: [{ label: "bad", url: "ftp://example.org/file" }] },
        "invalid proposed sources",
      ],
    ];
    for (const [proposal, reason] of cases) {
      const result = applyAIProposals(realData, { proposals: [proposal] }, { today: TODAY });
      expect(result.changes).toEqual([]);
      expect(result.skipped).toHaveLength(1);
      expect(result.skipped[0].id).toBe(proposal.id);
      expect(result.skipped[0].reason).toContain(reason);
      expect(result.data).toEqual(realData);
    }
  });

  test("renders a reviewable PR body with citations and manual-review notes", () => {
    const result = applyAIProposals(
      realData,
      { summary: "Summary", proposals: [validProposal] },
      {
        today: TODAY,
      },
    );
    const body = renderPrBody(
      {
        ...result,
        newFeatureCandidates: [{ name: "New thing", why: "Because", citations: ["path:1"] }],
        questionsForMaintainer: ["Is this shipped?"],
      },
      {
        baseline: { version: "1.40.2", sourceRef: "v1.40.2" },
        inspected: { commit: "abc1234", commitDate: "2026-12-26" },
      },
      "https://github.com/AlexanderWillner/bcachefs-status/actions/runs/1",
    );
    expect(body).toContain("## Weekly AI status review");
    expect(body).toContain("journal-replicas (Journal replication)");
    expect(body).toContain("Changelog 1.40.0:277");
    expect(body).toContain("New feature candidates");
    expect(body).toContain("Questions for maintainer");
    expect(body).toContain("never merges or pushes to main");
  });
});
