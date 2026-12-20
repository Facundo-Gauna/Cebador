import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

/**
 * A small D1 stand-in on top of node:sqlite, enough for drizzle's d1 driver:
 * prepare().bind().all()/raw()/run(), and batch() as one transaction.
 */
class FakeStatement {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private params: unknown[] = [],
  ) {}

  bind(...params: unknown[]) {
    return new FakeStatement(this.db, this.sql, params);
  }

  private args(): SQLInputValue[] {
    return this.params.map((p) => (typeof p === "boolean" ? Number(p) : p)) as SQLInputValue[];
  }

  private stmt() {
    return this.db.prepare(this.sql);
  }

  async all() {
    return { results: this.stmt().all(...this.args()), success: true, meta: {} };
  }

  async raw() {
    const s = this.stmt();
    s.setReturnArrays(true);
    return s.all(...this.args());
  }

  async first() {
    return this.stmt().get(...this.args()) ?? null;
  }

  async run() {
    const s = this.stmt();
    if (s.columns().length) return { results: s.all(...this.args()), success: true, meta: {} };
    const r = s.run(...this.args());
    return { results: [], success: true, meta: { changes: Number(r.changes) } };
  }
}

export class FakeD1 {
  db = new DatabaseSync(":memory:");

  constructor() {
    this.db.exec("PRAGMA foreign_keys = ON");
    for (const f of readdirSync("migrations").filter((n) => n.endsWith(".sql")).sort()) {
      for (const stmt of readFileSync(`migrations/${f}`, "utf8").split("--> statement-breakpoint")) {
        if (stmt.trim()) this.db.exec(stmt);
      }
    }
  }

  prepare(sql: string) {
    return new FakeStatement(this.db, sql);
  }

  async batch(stmts: FakeStatement[]) {
    this.db.exec("BEGIN");
    try {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async exec(sql: string) {
    this.db.exec(sql);
  }
}

/** R2 in memory: get, put, head and delete. */
export class FakeR2 {
  objects = new Map<string, { body: Uint8Array; contentType?: string }>();

  async put(key: string, value: Blob | ArrayBuffer | Uint8Array | string, opts?: { httpMetadata?: { contentType?: string } }) {
    const body =
      value instanceof Blob
        ? new Uint8Array(await value.arrayBuffer())
        : typeof value === "string"
          ? new TextEncoder().encode(value)
          : new Uint8Array(value as ArrayBuffer);
    this.objects.set(key, { body, contentType: opts?.httpMetadata?.contentType });
    return { key, size: body.byteLength };
  }

  async get(key: string) {
    const o = this.objects.get(key);
    if (!o) return null;
    return { size: o.body.byteLength, arrayBuffer: async () => o.body.slice().buffer };
  }

  async head(key: string) {
    const o = this.objects.get(key);
    return o ? { size: o.body.byteLength } : null;
  }

  async delete(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.objects.delete(k);
  }
}

const KEY = Buffer.alloc(32, 7).toString("base64");

export function fakeEnv() {
  const DB = new FakeD1();
  const FILES = new FakeR2();
  return {
    DB,
    FILES,
    APP_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "a-test-secret-that-is-long-enough",
    CODE_ENCRYPTION_KEY: KEY,
    CODE_HMAC_KEY: KEY,
    SESSION_SIGNING_KEY: KEY,
  } as unknown as CloudflareEnv & { DB: FakeD1; FILES: FakeR2 };
}
