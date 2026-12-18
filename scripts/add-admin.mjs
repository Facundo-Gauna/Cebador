#!/usr/bin/env node
// Adds an administrator (email + name) to the D1 database.
//   npm run admin:add -- vos@ejemplo.com "Tu Nombre"            (local)
//   npm run admin:add -- vos@ejemplo.com "Tu Nombre" --remote   (Cloudflare)
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const [email, ...nameParts] = args.filter((a) => !a.startsWith("--"));
const name = nameParts.join(" ").trim() || email?.split("@")[0];

function isEmail(value) {
  if (!value || value.length > 254 || /\s/.test(value)) return false;
  const at = value.indexOf("@");
  if (at < 1 || at !== value.lastIndexOf("@")) return false;
  const domain = value.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  return dot > 0 && dot < domain.length - 1;
}

if (!isEmail(email)) {
  console.error('Uso: npm run admin:add -- email@ejemplo.com "Nombre" [--remote]');
  process.exit(1);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const id = randomBytes(16).toString("base64url");
const now = Date.now();
const sql = `INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (${q(id)}, ${q(name)}, ${q(email.toLowerCase())}, 1, ${now}, ${now});`;

// Run the project's own wrangler with the current Node binary, so nothing is looked up in PATH.
const require = createRequire(import.meta.url);
const wranglerBin = join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
execFileSync(process.execPath, [wranglerBin, "d1", "execute", "DB", remote ? "--remote" : "--local", "--command", sql], {
  stdio: "inherit",
});
console.log(`\nListo: ${email} ya puede entrar al panel con un código por mail.`);
