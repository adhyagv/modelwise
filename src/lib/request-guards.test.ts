import { describe, expect, it } from "vitest";
import { readJsonBody } from "./request-guards";

describe("readJsonBody", () => {
  it("reads valid JSON within the byte limit", async () => {
    const result = await readJsonBody(new Request("http://localhost", { method: "POST", body: JSON.stringify({ ok: true }) }), 64);
    expect(result).toEqual({ success: true, data: { ok: true } });
  });

  it("rejects declared oversized bodies before reading", async () => {
    const request = new Request("http://localhost", { method: "POST", headers: { "content-length": "1000" }, body: "{}" });
    expect(await readJsonBody(request, 32)).toEqual({ success: false, reason: "too-large" });
  });

  it("rejects chunked or undeclared oversized bodies", async () => {
    const result = await readJsonBody(new Request("http://localhost", { method: "POST", body: "x".repeat(100) }), 16);
    expect(result).toEqual({ success: false, reason: "too-large" });
  });

  it("rejects malformed JSON", async () => {
    const result = await readJsonBody(new Request("http://localhost", { method: "POST", body: "{invalid" }), 64);
    expect(result).toEqual({ success: false, reason: "invalid-json" });
  });
});
