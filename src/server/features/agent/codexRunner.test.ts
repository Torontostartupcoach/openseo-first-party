import { afterEach, expect, it, vi } from "vitest";
import { codexStep } from "./codexRunner";

afterEach(() => vi.unstubAllGlobals());

it("sends one authenticated model step and validates the returned decision", async () => {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      answer: "",
      recommended_skill: "",
      calls: [{ name: "list_saved_keywords", input_json: "{}" }],
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const config = {
    url: "http://127.0.0.1:18974",
    secret: "test-runner-secret",
  };
  const result = await codexStep(
    config,
    "Current project request",
    new AbortController().signal,
  );
  expect(result.calls).toEqual([
    { name: "list_saved_keywords", input_json: "{}" },
  ]);
  const [url, init] = fetchMock.mock.calls[0];
  if (!(url instanceof URL)) throw new Error("Expected URL");
  expect(url.href).toBe("http://127.0.0.1:18974/step");
  expect(new Headers(init?.headers).get("Authorization")).toBe(
    "Bearer test-runner-secret",
  );
  expect(init?.body).toBe(
    JSON.stringify({ prompt: "Current project request" }),
  );
});

it("rejects a failing executor without retrying or falling back to another model", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response("unavailable", { status: 502 }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(
    codexStep(
      { url: "http://127.0.0.1:18974", secret: "test-runner-secret" },
      "request",
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("classifies a rate-limited Codex runner without retrying", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(
    codexStep(
      { url: "http://127.0.0.1:18974", secret: "test-runner-secret" },
      "request",
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
