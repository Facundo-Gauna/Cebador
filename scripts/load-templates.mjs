#!/usr/bin/env node
// Loads the example templates from plantillas/ into the D1 database as drafts.
//   npm run plantillas:cargar                          (all, local)
//   npm run plantillas:cargar -- --remote              (all, Cloudflare)
//   npm run plantillas:cargar -- pedido-de-cambios     (just one)
// Every run creates new copies with fresh ids, so it is safe to run twice.
// Open them in the panel, adjust what you want and publish.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, rmSync, writeFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const wanted = args.filter((a) => !a.startsWith("--"));
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "plantillas");

const files = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .filter((f) => wanted.length === 0 || wanted.includes(basename(f, ".json")));
if (files.length === 0) {
  console.error(`No encontré plantillas${wanted.length ? ` llamadas ${wanted.join(", ")}` : ""} en plantillas/.`);
  process.exit(1);
}

const newId = (bytes = 9) => randomBytes(bytes).toString("base64url");
const q = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const j = (v) => (v === null || v === undefined ? "NULL" : q(JSON.stringify(v)));

/** Accepts a single rule (old format) or { match, rules } and points rules at the new ids. */
function remap(condition, qIds, where) {
  if (!condition) return null;
  const c = Array.isArray(condition.rules) ? condition : { match: "all", rules: [condition] };
  const rules = c.rules.map((r) => {
    const questionId = qIds.get(r.questionId);
    if (!questionId) {
      console.error(`${where} depende de ${r.questionId}, que no está en la plantilla.`);
      process.exit(1);
    }
    return { ...r, questionId };
  });
  return { match: c.match === "any" ? "any" : "all", rules };
}

const statements = [];
for (const file of files) {
  const tree = JSON.parse(readFileSync(join(dir, file), "utf8"));
  const templateId = newId(16);
  // Fresh ids for parts and questions; conditions are pointed at the new question ids.
  const qIds = new Map();
  for (const s of tree.sections) for (const qu of s.questions) qIds.set(qu.id, newId());
  statements.push(
    `INSERT INTO templates (id, title, description, consent_text) VALUES (${q(templateId)}, ${q(tree.title)}, ${q(tree.description ?? "")}, ${q(tree.consentText ?? "")});`,
  );
  tree.sections.forEach((s, si) => {
    const sectionId = newId();
    statements.push(
      `INSERT INTO sections (id, template_id, title, description, content, condition, position) VALUES (${q(sectionId)}, ${q(templateId)}, ${q(s.title ?? "")}, ${q(s.description ?? "")}, ${j(s.content)}, ${j(remap(s.condition, qIds, `${file}: la parte "${s.title}"`))}, ${si});`,
    );
    s.questions.forEach((qu, qi) => {
      const condition = remap(qu.condition, qIds, `${file}: la pregunta ${qu.id}`);
      statements.push(
        `INSERT INTO questions (id, section_id, type, prompt, help, required, config, content, condition, position) VALUES (${q(qIds.get(qu.id))}, ${q(sectionId)}, ${q(qu.type)}, ${q(qu.prompt ?? "")}, ${q(qu.help ?? "")}, ${qu.required ? 1 : 0}, ${j(qu.config ?? {})}, ${j(qu.content)}, ${j(condition)}, ${qi});`,
      );
    });
  });
  console.log(`· ${tree.title}`);
}

const tmp = mkdtempSync(join(tmpdir(), "cebador-"));
const sqlFile = join(tmp, "plantillas.sql");
writeFileSync(sqlFile, statements.join("\n"));
try {
  // Run the project's own wrangler with the current Node binary, so nothing is looked up in PATH.
  const require = createRequire(import.meta.url);
  const wranglerBin = join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
  execFileSync(process.execPath, [wranglerBin, "d1", "execute", "DB", remote ? "--remote" : "--local", "--file", sqlFile], {
    stdio: "inherit",
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log("\nListo: están en Plantillas como borrador. Revisalas y publicalas desde el panel.");
