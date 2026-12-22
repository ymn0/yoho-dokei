// アイコンを作る。使い方: node scripts/icons.mjs（Chromeの場所は環境変数 CHROME で変更できる）
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { digits } from "../src/ui/segments.ts";
const art = digits("12").replace(/<svg[^>]*>|<\/svg>/g, "");
const svg = (r, k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><style>.on{fill:#f4efe2}.off{fill:#26345a}</style><rect width="512" height="512" rx="${r}" fill="#111a30"/><g transform="translate(256 256) scale(${k}) translate(-256 -256)"><g transform="translate(82 176) scale(2.68)">${art}</g><path d="M96 124H416" stroke="#ffc05c" stroke-width="24" stroke-linecap="round"/></g></svg>`;
mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon.svg", svg(96, 1));
const b = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const [name, size, r, k] of [["icon-192", 192, 96, 1], ["icon-512", 512, 96, 1], ["maskable-512", 512, 0, 0.8], ["apple-180", 180, 0, 0.92]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<body style="margin:0">${svg(r, k).replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `)}`);
  await p.screenshot({ path: `public/icons/${name}.png`, omitBackground: true });
  await p.close();
}
await b.close();
