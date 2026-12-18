import { describe, expect, it } from "vitest";
import { badSecrets, isLocal, secretsMessage } from "@/server/secrets";

const key = btoa("k".repeat(32));

describe("secrets check", () => {
  it("names each missing or short key", () => {
    expect(
      badSecrets({ BETTER_AUTH_SECRET: "x".repeat(32), CODE_ENCRYPTION_KEY: key, CODE_HMAC_KEY: "", SESSION_SIGNING_KEY: btoa("short") }),
    ).toEqual(["CODE_HMAC_KEY", "SESSION_SIGNING_KEY"]);
    expect(badSecrets({ BETTER_AUTH_SECRET: "x".repeat(32), CODE_ENCRYPTION_KEY: key, CODE_HMAC_KEY: key, SESSION_SIGNING_KEY: key })).toEqual([]);
    expect(badSecrets({ BETTER_AUTH_SECRET: "x".repeat(32), CODE_ENCRYPTION_KEY: "not base64!", CODE_HMAC_KEY: key, SESSION_SIGNING_KEY: key })).toEqual([
      "CODE_ENCRYPTION_KEY",
    ]);
  });

  it("points to .dev.vars locally and to wrangler on Cloudflare", () => {
    expect(isLocal({ APP_URL: "http://localhost:8787" } as never)).toBe(true);
    expect(isLocal({ APP_URL: "http://192.168.0.15:3000" } as never)).toBe(true);
    expect(isLocal({ APP_URL: "https://cebador.example.workers.dev" } as never)).toBe(false);
    expect(secretsMessage(["CODE_HMAC_KEY"], true)).toContain("CODE_HMAC_KEY=");
    expect(secretsMessage(["CODE_HMAC_KEY"], true)).toContain("npm run claves");
    expect(secretsMessage(["CODE_HMAC_KEY"], false)).toContain("wrangler secret put");
  });
});
