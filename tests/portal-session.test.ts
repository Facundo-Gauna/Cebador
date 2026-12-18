import { describe, expect, it } from "vitest";
import type { Env } from "@/server/env";
import { HttpError } from "@/server/http";
import { codeTag, portalCookie, requirePortal } from "@/server/portal-session";
import { signToken } from "@/server/signed";

const env = { SESSION_SIGNING_KEY: btoa("s".repeat(32)) } as Env;
const req = (cookie?: string) => new Request("https://example.test/api/portal/state", { headers: cookie ? { cookie } : {} });

describe("portal session", () => {
  it("ties the session to the code it was opened with", async () => {
    const setCookie = await portalCookie(env, req(), "a1", "f".repeat(64));
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    const cookie = setCookie.split(";")[0];
    expect(await requirePortal(env, req(cookie))).toEqual({ id: "a1", tag: codeTag("f".repeat(64)) });
    expect(codeTag("f".repeat(64))).not.toBe(codeTag("e".repeat(64)));
  });

  it("rejects sessions without a code tag or without a cookie", async () => {
    const old = await signToken({ a: "a1", exp: Date.now() + 60_000 }, env.SESSION_SIGNING_KEY);
    await expect(requirePortal(env, req(`cebador_portal=${old}`))).rejects.toBeInstanceOf(HttpError);
    await expect(requirePortal(env, req())).rejects.toBeInstanceOf(HttpError);
  });
});
