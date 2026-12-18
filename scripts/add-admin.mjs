#!/usr/bin/env node
// Adds an administrator (email + name) to the D1 database.
//   npm run admin:add -- vos@ejemplo.com "Tu Nombre"            (local)
//   npm run admin:add -- vos@ejemplo.com "Tu Nombre" --remote   (Cloudflare)
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const [email, ...nameParts] = args.filter((a) => !a.startsWith("--"));
const name = nameParts.join(" ").trim() || email?.split("@")[0];

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: npm run admin:add -- email@ejemplo.com "Nombre" [--remote]');
  process.exit(1);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const id = randomBytes(16).toString("base64url");
const now = Date.now();
const sql = `INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (${q(id)}, ${q(name)}, ${q(email.toLowerCase())}, 1, ${now}, ${now});`;

execFileSync("npx", ["wrangler", "d1", "execute", "DB", remote ? "--remote" : "--local", "--command", sql], {
  stdio: "inherit",
});
console.log(`\nListo: ${email} ya puede entrar al panel con un código por mail.`);
