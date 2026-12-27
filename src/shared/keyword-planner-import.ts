import Papa from "papaparse";
import type { SavedKeywordMetric } from "@/types/schemas/keywords";
import { normalizeKeyword } from "./keyword-text";

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

function number(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const cleaned = value.trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return undefined;
  const result = Number(cleaned);
  return Number.isFinite(result) ? result : undefined;
}

function count(value: string | undefined): number | undefined {
  const result = number(value);
  return result != null && Number.isSafeInteger(result) ? result : undefined;
}

function expandVolume(part: string) {
  return (
    Number.parseFloat(part) *
    (part.toLowerCase().endsWith("k")
      ? 1000
      : part.toLowerCase().endsWith("m")
        ? 1000000
        : 1)
  );
}

function volumeRange(value: string | undefined) {
  const match = value
    ?.trim()
    .replace(/,/g, "")
    .match(/^(\d+(?:\.\d+)?[km]?)\s*[-–—]\s*(\d+(?:\.\d+)?[km]?)$/i);
  if (!match) return undefined;
  const min = expandVolume(match[1]);
  const max = expandVolume(match[2]);
  return Number.isSafeInteger(min) && Number.isSafeInteger(max) && min <= max
    ? { min, max }
    : undefined;
}

export function decodeKeywordPlannerFile(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

/** Read Planner's export columns by name; preserve plain list and generic CSV imports. */
export function parseKeywordImport(text: string): {
  keywords: string[];
  metrics: SavedKeywordMetric[];
  isPlanner: boolean;
  skipped: number;
  error?: string;
} {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/);
  const headerIndex = lines.findIndex((line) =>
    /^\s*"?keyword"?\s*[,\t]/i.test(line),
  );
  const header = headerIndex >= 0 ? lines[headerIndex] : "";
  const delimiter = header.includes("\t") ? "\t" : ",";
  const isPlanner =
    /avg\.\s*monthly searches|average monthly searches|competition \(indexed value\)|searches: /i.test(
      header,
    );
  const parsed = Papa.parse<string[]>(
    headerIndex >= 0 ? lines.slice(headerIndex).join("\n") : clean,
    {
      delimiter:
        headerIndex >= 0 ? delimiter : clean.includes("\t") ? "\t" : ",",
      skipEmptyLines: "greedy",
    },
  );
  if (parsed.errors.some((error) => error.type === "Quotes")) {
    return {
      keywords: [],
      metrics: [],
      isPlanner,
      skipped: 0,
      error: "The file contains an invalid quoted CSV field.",
    };
  }
  const headings =
    headerIndex >= 0
      ? (parsed.data[0] ?? []).map((column) => column.trim().toLowerCase())
      : [];
  const rows = headerIndex >= 0 ? parsed.data.slice(1) : parsed.data;
  const keywords: string[] = [];
  const metrics: SavedKeywordMetric[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const dateRange =
    headerIndex > 0
      ? lines
          .slice(0, headerIndex)
          .map((line) => line.trim().replace(/^"|"$/g, ""))
          .filter(Boolean)
          .join(" · ")
          .slice(0, 300)
      : undefined;
  for (const row of rows) {
    const keyword = normalizeKeyword(row[0] ?? "");
    if (
      !keyword ||
      keyword === "keyword" ||
      keyword === "keywords" ||
      seen.has(keyword)
    ) {
      skipped++;
      continue;
    }
    seen.add(keyword);
    keywords.push(keyword);
    if (!isPlanner) continue;
    const value = (...names: string[]) => {
      const index = headings.findIndex((heading) => names.includes(heading));
      return index < 0 ? undefined : row[index]?.trim();
    };
    const volume = value("avg. monthly searches", "average monthly searches");
    const competitionIndex = number(value("competition (indexed value)"));
    const currency = value("currency")?.toUpperCase();
    const cpc = number(value("avg. cpc", "average cpc"));
    const monthlySearches = headings.flatMap((heading, index) => {
      const month = heading.match(/^searches:\s*([a-z]{3})\s+(\d{4})$/);
      const searchVolume = count(row[index]);
      if (!month || searchVolume === undefined) return [];
      const monthIndex = MONTHS.indexOf(month[1]);
      return monthIndex < 0
        ? []
        : [{ year: Number(month[2]), month: monthIndex + 1, searchVolume }];
    });
    metrics.push({
      keyword,
      searchVolume: count(volume) ?? null,
      competition:
        competitionIndex != null && competitionIndex <= 100
          ? competitionIndex / 100
          : null,
      // The app's canonical CPC currency is USD. Keep other currencies in metadata.
      cpc: currency === "USD" ? (cpc ?? null) : null,
      monthlySearches,
      planner: {
        dateRange,
        currency:
          currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
        volumeRange: volumeRange(volume),
        competitionLabel: value("competition")?.slice(0, 40),
        averageCpc: cpc,
        lowBid: number(value("top of page bid (low range)")),
        highBid: number(value("top of page bid (high range)")),
      },
    });
  }
  return { keywords, metrics, isPlanner, skipped };
}
