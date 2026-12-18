import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { templateInputSchema } from "@/lib/questions";

const dir = join(process.cwd(), "plantillas");

describe("example templates in plantillas/", () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    it(`${file} is a valid template`, () => {
      const tree = JSON.parse(readFileSync(join(dir, file), "utf8"));
      const parsed = templateInputSchema.safeParse(tree);
      expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    });
  }
});
