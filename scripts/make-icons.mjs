#!/usr/bin/env node
// Renders the PNG icons and favicon from brand/*.svg (needs the sharp dev dependency).
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";

const mark = readFileSync("brand/logo-mark.svg");
const app = readFileSync("brand/app-icon.svg");

const png = (svg, size) => sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();

for (const size of [192, 512]) writeFileSync(`public/icons/icon-${size}.png`, await png(app, size));
writeFileSync("public/icons/apple-touch-icon.png", await png(app, 180));
writeFileSync("public/icons/logo-256.png", await png(mark, 256));

// favicon.ico with a 32 px and a 16 px PNG inside.
const sizes = [32, 16];
const images = await Promise.all(sizes.map((s) => png(mark, s)));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach((img, i) => {
  const e = 6 + i * 16;
  header.writeUInt8(sizes[i], e);
  header.writeUInt8(sizes[i], e + 1);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(img.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += img.length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([header, ...images]));
console.log("Icons written.");
