import { describe, expect, it } from "vitest";
import { trustedOrigins } from "@/server/origins";

const req = (origin?: string) => new Request("http://localhost:3000/api/auth/x", { headers: origin ? { origin } : {} });

describe("trusted origins for the panel sign-in", () => {
  it("only trusts APP_URL on Cloudflare", () => {
    expect(trustedOrigins({ APP_URL: "https://cebador.example.workers.dev/" } as never)).toEqual([
      "https://cebador.example.workers.dev",
    ]);
  });

  it("also trusts the local network while testing on this computer", () => {
    const list = trustedOrigins({ APP_URL: "http://localhost:3000" } as never);
    if (typeof list !== "function") throw new Error("expected a function");
    expect(list(req("http://192.168.120.70:3000"))).toEqual(["http://localhost:3000", "http://192.168.120.70:3000"]);
    expect(list(req("http://localhost:3000"))).toEqual(["http://localhost:3000"]);
    expect(list(req("https://evil.example"))).toEqual(["http://localhost:3000"]);
    expect(list(req("javascript:alert(1)"))).toEqual(["http://localhost:3000"]);
    expect(list(req())).toEqual(["http://localhost:3000"]);
    expect(list(undefined)).toEqual(["http://localhost:3000"]);
  });
});
