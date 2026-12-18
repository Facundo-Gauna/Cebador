import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  codeFingerprint,
  decryptCode,
  encryptCode,
  formatCode,
  generateCode,
  normalizeCode,
} from "@/lib/codes";

const KEY = btoa("k".repeat(32));
const KEY2 = btoa("x".repeat(32));

describe("access codes", () => {
  it("generates 12 characters from the safe alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateCode();
      expect(c).toHaveLength(12);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
      expect(c).not.toMatch(/[01OIL]/);
    }
  });

  it("does not repeat in practice", () => {
    const seen = new Set(Array.from({ length: 2000 }, () => generateCode()));
    expect(seen.size).toBe(2000);
  });

  it("rejects bytes that would bias the distribution", () => {
    // 248 is >= 256 - 256 % 31 and must be skipped.
    let calls = 0;
    const fake = (n: number) => {
      calls++;
      return new Uint8Array(n).fill(calls === 1 ? 248 : 0);
    };
    expect(generateCode(fake)).toBe("222222222222");
    expect(calls).toBe(2);
  });

  it("formats and normalizes", () => {
    expect(formatCode("K7QM9XRT4HWD")).toBe("K7QM-9XRT-4HWD");
    expect(normalizeCode(" k7qm-9xrt 4hwd ")).toBe("K7QM9XRT4HWD");
    expect(normalizeCode("K7QM-9XRT-4HW")).toBeNull();
    expect(normalizeCode("O7QM-9XRT-4HWD")).toBeNull();
  });

  it("encrypts so the panel can show the code again", async () => {
    const ct = await encryptCode("K7QM9XRT4HWD", KEY);
    expect(ct).not.toContain("K7QM");
    expect(await decryptCode(ct, KEY)).toBe("K7QM9XRT4HWD");
    // Random IV: two encryptions differ.
    expect(await encryptCode("K7QM9XRT4HWD", KEY)).not.toBe(ct);
    await expect(decryptCode(ct, KEY2)).rejects.toThrow();
  });

  it("fingerprints deterministically with the key", async () => {
    const a = await codeFingerprint("K7QM9XRT4HWD", KEY);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await codeFingerprint("K7QM9XRT4HWD", KEY)).toBe(a);
    expect(await codeFingerprint("K7QM9XRT4HWD", KEY2)).not.toBe(a);
  });
});
