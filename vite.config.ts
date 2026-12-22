import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const CSP = [
  "default-src 'self'", "connect-src 'self' https://www.jma.go.jp https://cloudflare.com",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
].join("; ");

/** 出力されたファイルの一覧と内容から、Service Workerを生成する。 */
function appShell(): Plugin {
  let out = "";
  return {
    name: "app-shell", apply: "build",
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
      // 正式に公開するときは、次の行を削除する
      { tag: "meta", attrs: { name: "robots", content: "noindex" }, injectTo: "head" }],
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
        .map((f) => relative(out, join(f.parentPath, f.name)).replaceAll("\\", "/")).filter((f) => f !== "sw.js" && f !== "_headers").sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const list = files.map((f) => `./${f.replace(/index\.html$/, "")}`);
      const src = readFileSync(resolve("src/sw.js"), "utf8").replace('"yoho-__VERSION__"', `"yoho-${hash.digest("hex").slice(0, 12)}"`).replace("= __FILES__", `= ${JSON.stringify(list)}`);
      writeFileSync(join(out, "sw.js"), src);
    },
  };
}

export default defineConfig({
  base: "./", // どの階層に置いても動くよう相対パスにする
  plugins: [appShell()],
  build: { target: ["safari16.4", "chrome111", "firefox115"], rolldownOptions: { input: ["index.html", "clock/index.html"] }, modulePreload: { polyfill: false } },
});
