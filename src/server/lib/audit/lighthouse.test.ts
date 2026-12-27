import { describe, expect, it, vi } from "vitest";

const createDataforseoClientMock = vi.hoisted(() => vi.fn());
const putTextToR2Mock = vi.hoisted(() => vi.fn());

vi.mock("@/server/lib/dataforseo", () => ({
  createDataforseoClient: createDataforseoClientMock,
}));

vi.mock("@/server/lib/r2", () => ({
  putTextToR2: putTextToR2Mock,
}));

import {
  fetchLighthouseResult,
  selectLighthouseSample,
  storeLighthouseResult,
} from "./lighthouse";

const okPage = (url: string) => ({
  url,
  statusCode: 200,
  fetchClass: "ok" as const,
  isHtml: true,
});

describe("selectLighthouseSample", () => {
  it("does not spend checks on a bot challenge that answered 200", () => {
    const selected = selectLighthouseSample(
      [
        { ...okPage("https://example.com/"), fetchClass: "blocked" },
        okPage("https://example.com/about"),
      ],
      "https://example.com/",
      "auto",
    );

    expect(selected).toEqual(["https://example.com/about"]);
  });

  it("skips successful non-HTML documents while allowing legacy and empty HTML pages", () => {
    const selected = selectLighthouseSample(
      [
        okPage("https://example.com/"),
        { ...okPage("https://example.com/prospectus.pdf"), isHtml: false },
        okPage("https://example.com/empty-shell"),
        { ...okPage("https://example.com/legacy"), isHtml: null },
      ],
      "https://example.com/",
      "auto",
    );

    expect(selected).toEqual([
      "https://example.com/",
      "https://example.com/empty-shell",
      "https://example.com/legacy",
    ]);
  });

  it("includes a start page reached through a trailing-slash redirect", () => {
    const pages = [
      ...Array.from({ length: 10 }, (_, index) =>
        okPage(`https://example.com/section${index}`),
      ),
      okPage("https://example.com/services/"),
    ];

    const selected = selectLighthouseSample(
      pages,
      "https://example.com/services",
      "auto",
    );

    expect(selected).toHaveLength(10);
    expect(selected[0]).toBe("https://example.com/services/");
  });

  it("prefers an exact start page when both slash forms return 2xx", () => {
    const selected = selectLighthouseSample(
      [
        okPage("https://example.com/services/"),
        okPage("https://example.com/services"),
      ],
      "https://example.com/services",
      "auto",
    );

    expect(selected[0]).toBe("https://example.com/services");
  });

  it("does not sample another page from the start page's template", () => {
    const selected = selectLighthouseSample(
      [
        okPage("https://example.com/products/123"),
        okPage("https://example.com/products/456"),
        okPage("https://example.com/about"),
      ],
      "https://example.com/products/123",
      "auto",
    );

    expect(selected).toEqual([
      "https://example.com/products/123",
      "https://example.com/about",
    ]);
  });
});

describe("fetchLighthouseResult", () => {
  const billingCustomer = {
    userId: "user-1",
    userEmail: "test@example.com",
    organizationId: "org-1",
  };

  it("uses PageSpeed for configured free quota and never constructs the paid client", async () => {
    vi.stubEnv("PAGESPEED_INSIGHTS_API_KEY", "test-key");
    createDataforseoClientMock.mockClear();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          lighthouseResult: {
            categories: {
              performance: { score: 0.9, auditRefs: [] },
              seo: { score: 0.96, auditRefs: [] },
            },
            audits: { "largest-contentful-paint": { numericValue: 1234 } },
          },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const fetched = await fetchLighthouseResult(
        "https://example.com/",
        "page-1",
        "desktop",
        billingCustomer,
      );
      expect(fetched.result).toMatchObject({
        performanceScore: 90,
        seoScore: 96,
        lcpMs: 1234,
      });
      expect(JSON.parse(fetched.payloadJson ?? "{}")).toMatchObject({
        source: "pagespeed-insights",
      });
      expect(createDataforseoClientMock).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("does not retry an ambiguous generic failure", async () => {
    const live = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce({
        scores: {
          performance: 90,
          accessibility: 91,
          "best-practices": 92,
          seo: 93,
        },
        metrics: {
          largestContentfulPaint: { numericValue: 1000 },
          cumulativeLayoutShift: { numericValue: 0.01 },
          interactionToNextPaint: { numericValue: 100 },
          serverResponseTime: { numericValue: 200 },
        },
      });
    createDataforseoClientMock.mockReturnValue({
      lighthouse: { live },
    });

    const fetched = await fetchLighthouseResult(
      "https://example.com/",
      "page-1",
      "desktop",
      billingCustomer,
    );

    expect(live).toHaveBeenCalledOnce();
    expect(fetched.result.errorMessage).toBe("temporary failure");
  });
});

describe("storeLighthouseResult", () => {
  it("keeps scores and metrics when writing the payload to R2 fails", async () => {
    const result = {
      url: "https://example.com/",
      pageId: "page-1",
      strategy: "mobile" as const,
      performanceScore: 90,
      accessibilityScore: 95,
      bestPracticesScore: 92,
      seoScore: 98,
      lcpMs: 1200,
      cls: 0.02,
      inpMs: 80,
      ttfbMs: 150,
    };
    putTextToR2Mock.mockRejectedValueOnce(
      new Error("put: service unavailable (10043)"),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const stored = await storeLighthouseResult({
        projectId: "project-1",
        auditId: "audit-1",
        fetched: { result, payloadJson: '{"scores":{}}' },
      });

      expect(stored).toEqual(result);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("10043"));
    } finally {
      errorSpy.mockRestore();
    }
  });
});
