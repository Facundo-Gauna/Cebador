import { describe, expect, it } from "vitest";
import { parseDevice } from "@/lib/device";

describe("device parser", () => {
  it("reads iPhone Safari", () => {
    const d = parseDevice(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
    );
    expect(d).toEqual({ browser: "Safari 17.4", os: "iOS 17.4", type: "celular" });
  });
  it("reads Android Chrome", () => {
    const d = parseDevice(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    );
    expect(d).toEqual({ browser: "Chrome 131", os: "Android 14", type: "celular" });
  });
  it("reads desktop Edge on Windows", () => {
    const d = parseDevice(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    );
    expect(d).toEqual({ browser: "Edge 131", os: "Windows", type: "computadora" });
  });
  it("handles a missing user agent", () => {
    expect(parseDevice(null).os).toBe("Desconocido");
  });
});
