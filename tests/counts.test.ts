import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/d1";
import { clients, templates } from "@/db/schema";
import { assignmentCount } from "@/server/counts";

// Only builds SQL text; the d1 client is never called.
const builder = drizzle({} as never);

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF");
  const migration = readFileSync("migrations/0000_init.sql", "utf8");
  for (const stmt of migration.split("--> statement-breakpoint")) if (stmt.trim()) db.exec(stmt);
  return db;
}

function insert(db: DatabaseSync, table: string, row: Record<string, unknown>) {
  const cols = Object.keys(row);
  db.prepare(`insert into "${table}" (${cols.map((c) => `"${c}"`).join(",")}) values (${cols.map(() => "?").join(",")})`).run(
    ...(Object.values(row) as never[]),
  );
}

/** Runs a drizzle query and returns each row as [id, count]. */
function run(db: DatabaseSync, q: { sql: string; params: unknown[] }) {
  return db.prepare(q.sql).all(...(q.params as never[])).map((r) => Object.values(r));
}

function columns(db: DatabaseSync, table: string) {
  return (db.prepare(`pragma table_info("${table}")`).all() as { name: string; notnull: number; dflt_value: unknown }[]).filter(
    (c) => c.notnull && c.dflt_value === null,
  );
}

/** Fills every required column with a dummy value, then applies overrides. */
function row(db: DatabaseSync, table: string, overrides: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const c of columns(db, table)) out[c.name] = c.name.endsWith("_at") ? 1 : `${table}-${c.name}`;
  return { ...out, ...overrides };
}

describe("assignmentCount", () => {
  it("counts per client and per template, not per assignment id", () => {
    const db = freshDb();
    insert(db, "clients", row(db, "clients", { id: "c1" }));
    insert(db, "clients", row(db, "clients", { id: "c2" }));
    insert(db, "clients", row(db, "clients", { id: "c3" }));
    insert(db, "templates", row(db, "templates", { id: "t1" }));
    insert(db, "templates", row(db, "templates", { id: "t2" }));
    const links = [
      ["a1", "c1", "t1"],
      ["a2", "c2", "t1"],
      ["a3", "c2", "t2"],
    ];
    for (const [id, client, template] of links) {
      insert(db, "assignments", row(db, "assignments", { id, client_id: client, template_id: template, code_hash: `h-${id}` }));
    }

    const byClient = builder.select({ id: clients.id, n: assignmentCount("clients") }).from(clients).orderBy(clients.id).toSQL();
    expect(run(db, byClient)).toEqual([
      ["c1", 1],
      ["c2", 2],
      ["c3", 0],
    ]);

    const byTemplate = builder.select({ id: templates.id, n: assignmentCount("templates") }).from(templates).orderBy(templates.id).toSQL();
    expect(run(db, byTemplate)).toEqual([
      ["t1", 2],
      ["t2", 1],
    ]);
  });
});
