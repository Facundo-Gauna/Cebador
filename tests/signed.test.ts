import { describe, expect, it } from "vitest";
import { signToken, verifyToken } from "@/server/signed";

const KEY = btoa("s".repeat(32));

describe("signed tokens", () => {
  it("round trips and rejects tampering or expiry", async () => {
    const t = await signToken({ a: "abc", exp: Date.now() + 1000 }, KEY);
    expect(await verifyToken<{ a: string; exp: number }>(t, KEY)).toMatchObject({ a: "abc" });
    const [body, sig] = t.split(".");
    const forged = btoa(JSON.stringify({ a: "other", exp: Date.now() + 1000 })).replace(/=+$/, "");
    expect(await verifyToken(`${forged}.${sig}`, KEY)).toBeNull();
    expect(await verifyToken(`${body}.${sig}x`, KEY)).toBeNull();
    expect(await verifyToken(t, btoa("z".repeat(32)))).toBeNull();
    const old = await signToken({ a: "abc", exp: Date.now() - 1 }, KEY);
    expect(await verifyToken(old, KEY)).toBeNull();
  });
});
