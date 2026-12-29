import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBingDomainPerformance } from "./bingWebmaster";
const mocks = vi.hoisted(() => ({
  key: vi.fn(),
  connection: vi.fn(),
}));
vi.mock("@/server/lib/runtime-env", () => ({ getOptionalEnvValue: mocks.key }));
vi.mock("@/server/features/gsc/repositories/GscConnectionRepository", () => ({
  GscConnectionRepository: { getByProjectId: mocks.connection },
}));
const range = { startDate: "2026-12-18", endDate: "2026-12-24" };
const previous = { startDate: "2026-12-11", endDate: "2026-12-17" };
const sites = {
  d: [
    { Url: "https://flowgrammers.ca/", IsVerified: true },
    { Url: "https://other.example/", IsVerified: true },
  ],
};
beforeEach(() => {
  mocks.key.mockResolvedValue("test-key");
  mocks.connection.mockResolvedValue({ siteUrl: "sc-domain:flowgrammers.ca" });
});
afterEach(() => vi.unstubAllGlobals());
describe("Bing Webmaster verified property performance", () => {
  it("uses only the exact verified Google property and measures returned periods", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(sites))
      .mockResolvedValueOnce(
        Response.json({
          d: [
            {
              Date: `/Date(${Date.parse("2026-12-18T08:00:00Z")}-0800)/`,
              Clicks: 2,
              Impressions: 20,
            },
            {
              Date: `/Date(${Date.parse("2026-12-17T08:00:00Z")}-0800)/`,
              Clicks: 1,
              Impressions: 10,
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const result = await getBingDomainPerformance("project", range, previous);
    expect(result).toEqual({
      status: "connected",
      siteUrl: "https://flowgrammers.ca/",
      current: { clicks: 2, impressions: 20, ctr: 0.1, reportedDays: 1 },
      previous: { clicks: 1, impressions: 10, ctr: 0.1, reportedDays: 1 },
    });
    const url = fetchMock.mock.calls[1][0];
    if (!(url instanceof URL)) throw new Error("Expected Bing URL");
    expect(url.searchParams.get("siteUrl")).toBe("https://flowgrammers.ca/");
  });
  it("distinguishes a verified empty report from zero observed traffic", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(sites))
        .mockResolvedValueOnce(Response.json({ d: [] })),
    );
    await expect(
      getBingDomainPerformance("project", range, previous),
    ).resolves.toEqual({
      status: "connected",
      siteUrl: "https://flowgrammers.ca/",
      current: null,
      previous: null,
    });
  });
  it("does not query a different or unverified property", async () => {
    mocks.connection.mockResolvedValue({
      siteUrl: "sc-domain:unknown.example",
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json(sites));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      getBingDomainPerformance("project", range, previous),
    ).resolves.toEqual({ status: "not_verified" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("handles provider errors without returning credential-bearing URLs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("secret-bearing request URL")),
    );
    await expect(
      getBingDomainPerformance("project", range, previous),
    ).resolves.toEqual({ status: "unavailable" });
  });
});
