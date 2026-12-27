import { describe, expect, it } from "vitest";
import {
  decodeKeywordPlannerFile,
  parseKeywordImport,
} from "./keyword-planner-import";

describe("Google Keyword Planner import", () => {
  it("parses UTF-16 TSV exports and keeps ranges, original currency and monthly history", () => {
    const text = [
      "Keyword Stats 2026-12-01",
      '"December 2025 - November 2026"',
      "Keyword\tCurrency\tAvg. monthly searches\tCompetition\tCompetition (indexed value)\tTop of page bid (low range)\tTop of page bid (high range)\tSearches: Nov 2026",
      "SEO audit\tCAD\t1K–10K\tHigh\t87\t1.25\t4.50\t2400",
      "seo audit\tCAD\t999\tLow\t10\t2\t3\t900",
      "site audit\tCAD\t120\tLow\t--\t\t\t--",
    ].join("\r\n");
    const file = Uint8Array.from(Buffer.from(`\uFEFF${text}`, "utf16le"));
    const importResult = parseKeywordImport(
      decodeKeywordPlannerFile(file.buffer),
    );
    expect(importResult.keywords).toEqual(["seo audit", "site audit"]);
    expect(importResult.skipped).toBe(1);
    expect(importResult.metrics[0]).toMatchObject({
      searchVolume: null,
      cpc: null,
      competition: 0.87,
      monthlySearches: [{ year: 2026, month: 11, searchVolume: 2400 }],
      planner: {
        currency: "CAD",
        volumeRange: { min: 1000, max: 10000 },
        lowBid: 1.25,
        highBid: 4.5,
      },
    });
    expect(importResult.metrics[0].keywordDifficulty).toBeUndefined();
    expect(importResult.metrics[1].monthlySearches).toEqual([]);
  });

  it("maps quoted UTF-8 CSV fields, precise USD CPC, and blank volumes", () => {
    const result = parseKeywordImport(
      '\uFEFFKeyword,Currency,Avg. monthly searches,Avg. CPC,Competition (indexed value)\n"SEO, audit",USD,"1,200",2.1,32\nmissing,USD,,0,',
    );
    expect(result.keywords).toEqual(["seo, audit", "missing"]);
    expect(result.metrics[0]).toMatchObject({
      searchVolume: 1200,
      cpc: 2.1,
      competition: 0.32,
    });
    expect(result.metrics[1]).toMatchObject({
      searchVolume: null,
      cpc: 0,
      competition: null,
    });
  });

  it("retains plain-list and generic CSV imports without fabricating metrics", () => {
    expect(parseKeywordImport(" Keyword\nfoo\nFOO\nbar\n")).toMatchObject({
      keywords: ["foo", "bar"],
      isPlanner: false,
      metrics: [],
    });
    expect(parseKeywordImport('Keyword,Note\n"foo, bar",x').keywords).toEqual([
      "foo, bar",
    ]);
  });
});
