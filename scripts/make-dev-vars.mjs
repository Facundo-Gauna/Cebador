#!/usr/bin/env node
// Fills in the secret keys that are empty in .dev.vars (local development only).
//   npm run claves
// Creates .dev.vars from .env.example if it does not exist. Never changes a key
// that already has a value: codes created with it would stop working.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const FILE = ".dev.vars";
const KEYS = ["BETTER_AUTH_SECRET", "CODE_ENCRYPTION_KEY", "CODE_HMAC_KEY", "SESSION_SIGNING_KEY"];

const created = !existsSync(FILE);
let text = readFileSync(created ? ".env.example" : FILE, "utf8");
const filled = [];

for (const key of KEYS) {
  const value = randomBytes(32).toString("base64");
  // Windows editors end lines with \r\n: keep the \r where it was.
  const line = new RegExp(`^${key}=[ \\t]*(\\r?)$`, "m");
  if (line.test(text)) {
    text = text.replace(line, `${key}=${value}$1`);
    filled.push(key);
  } else if (!new RegExp(`^${key}=`, "m").test(text)) {
    text += `${text.endsWith("\n") ? "" : "\n"}${key}=${value}\n`;
    filled.push(key);
  }
}

writeFileSync(FILE, text);
if (created) console.log(`Creé ${FILE} a partir de .env.example.`);
console.log(
  filled.length
    ? `Completé en ${FILE}: ${filled.join(", ")}. Reiniciá el servidor para que las use.`
    : `Las claves de ${FILE} ya estaban completas; no cambié nada.`,
);
