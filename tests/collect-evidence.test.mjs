#!/usr/bin/env bun
import { describe, expect, test } from "bun:test";
import {
  WIKI_PAGES,
  collectFeatureEvidence,
  compileSignal,
  fetchWikiPages,
  makeFile,
  parseChangelogVersions,
  wikiHtmlToText,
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

  test("collects wiki hits with their source page URL", () => {
    const corpus = {
      changelog: [],
      docs: [],
      source: [],
      wiki: [
        makeFile(
          "bcachefs.org/Roadmap",
          "Roadmap for future work:\nContainer filesystem mode\nCloud storage management",
          null,
          "https://bcachefs.org/Roadmap/",
        ),
      ],
    };
    const result = collectFeatureEvidence({ signals: ["container filesystem"] }, corpus);
    expect(result.hits.wiki).toEqual([
      {
        kind: "wiki",
        path: "bcachefs.org/Roadmap",
        line: 2,
        text: "Container filesystem mode",
        url: "https://bcachefs.org/Roadmap/",
      },
    ]);
  });
});

describe("official wiki pages", () => {
  test("extracts only readable page content from ikiwiki HTML", () => {
    const html = `<!doctype html><html><body>
      <div class="pageheader"><div class="header">Site navigation</div></div>
      <div class="sidebar"><h3>Other useful links</h3></div>
      <div id="content" role="main">
        <div class="toc"><ol><li>Table of contents</li></ol></div>
        <h1>Roadmap for future work:</h1>
        <p>We need &quot;per-fd&quot; options &amp; support for tmpdir.</p>
        <ul><li>Container filesystem mode</li><li>Cloud storage management</li></ul>
        <script>alert("ignored")</script>
      </div>
      <div id="footer" class="pagefooter">Footer navigation</div>
    </body></html>`;
    expect(wikiHtmlToText(html)).toBe(
      [
        "Roadmap for future work:",
        'We need "per-fd" options & support for tmpdir.',
        "- Container filesystem mode",
        "- Cloud storage management",
      ].join("\n"),
    );
  });

  test("lists official wiki pages and handles fetch failures as warnings", async () => {
    expect(WIKI_PAGES.map((page) => page.path)).toContain("bcachefs.org/Roadmap");
    expect(WIKI_PAGES.map((page) => page.path)).toContain("bcachefs.org/Wishlist");
    expect(WIKI_PAGES.map((page) => page.path)).toContain("bcachefs.org/FAQ");
    const requested = [];
    const fakeFetch = async (url) => {
      requested.push(url);
      if (url.endsWith("/Wishlist/")) return { ok: false, status: 503, text: async () => "" };
      return {
        ok: true,
        status: 200,
        text: async () => '<div id="content"><p>Roadmap content</p></div><div id="footer"></div>',
      };
    };
    const result = await fetchWikiPages({
      fetcher: fakeFetch,
      pages: [
        WIKI_PAGES.find((page) => page.name === "Roadmap"),
        WIKI_PAGES.find((page) => page.name === "Wishlist"),
      ],
    });
    expect(requested).toHaveLength(2);
    expect(result.files).toHaveLength(1);
    expect(result.files[0]).toMatchObject({
      path: "bcachefs.org/Roadmap",
      url: "https://bcachefs.org/Roadmap/",
      lines: ["Roadmap content"],
    });
    expect(result.warnings).toEqual([
      "Could not fetch wiki page https://bcachefs.org/Wishlist/: HTTP 503",
    ]);
  });
});
