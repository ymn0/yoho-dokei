// 画面の自動確認。使い方: npm run build && npm run test:e2e
// 気象庁と時刻の応答は、保存済みの実データで置き換える。
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import * as pw from "playwright-core";
import { doto, kochi, tokyo } from "./fixtures.ts";

const NOW = Date.parse("2026-12-22T13:08:36+09:00");
// GitHub Pagesと同じく、サブフォルダの下で配信する
const PREFIX = "/yoho-dokei/";
const DIST = new URL("../dist/", import.meta.url).pathname;
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json" };
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  let file = pathname.startsWith(PREFIX) && !pathname.includes("..") ? DIST + pathname.slice(PREFIX.length) : "";
  if (file && existsSync(file) && statSync(file).isDirectory()) file = `${file.replace(/\/?$/, "/")}index.html`;
  if (!file || !existsSync(file)) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": TYPES[file.split(".").pop()] ?? "text/plain", vary: "Origin", "cache-control": "max-age=600" }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(4179, ok));
const ORIGIN = "http://localhost:4179/";
const BASE = ORIGIN.slice(0, -1) + PREFIX;
const engine = process.env.ENGINE ?? "chromium";
const browser = await pw[engine].launch(engine === "chromium" ? { executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] } : {});
const SHOTS = new URL("./screens/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const FILES = { 130000: tokyo, 390000: kochi, "014100": doto };
let passed = 0;

async function open({ size = [1000, 800], jma = "ok", time = 3000, sw = false, now = NOW, reduced = false, touch = false, realClock = false, host = "github", init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, timezoneId: "Asia/Tokyo", locale: "ja-JP", serviceWorkers: sw ? "allow" : "block", reducedMotion: reduced ? "reduce" : "no-preference", hasTouch: touch, isMobile: touch });
  const st = { jma, time, calls: 0, sync: { github: 0, own: 0, fallback: 0 }, errors: [], urls: new Set(), ctx };
  await ctx.route("https://www.jma.go.jp/**", (r) => {
    const u = r.request().url();
    if (u.includes("/const/")) return r.fulfill({ json: {}, headers: { "access-control-allow-origin": "*" } });
    st.calls++;
    if (st.jma === "fail") return r.abort();
    const f = FILES[u.match(/(\d{6})\.json/)[1]];
    return r.fulfill({ json: st.jma === "broken" ? { x: 1 } : f(), headers: { "access-control-allow-origin": "*" } });
  });
  const page = await ctx.newPage();
  // host: 公開先の模擬。github / cloudflare / other
  const reply = (key) => async (r) => {
    if (key === "github" && r.request().method() !== "HEAD") return r.fallback();
    if (st.time === null) return r.abort();
    if (key === "own" && host !== "cloudflare") return r.fulfill({ body: "<!DOCTYPE html>", contentType: "text/html" });
    const t = await page.evaluate(() => Date.now()).catch(() => null);
    if (t === null) return r.abort().catch(() => {});
    if (key === "github" && host !== "github") return r.fulfill({ body: "", headers: { server: "other", date: "Tue, 01 Jan 2030 00:00:00 GMT" } });
    st.sync[key]++; st.urls.add(r.request().url());
    const sec = Math.floor((t + st.time) / 1000);
    if (key === "github") return r.fulfill({ body: "", headers: { server: "GitHub.com", date: new Date(sec * 1000).toUTCString() } });
    return r.fulfill({ body: `fl=1\nh=x\nip=203.0.113.5\nts=${sec}.000\ncolo=NRT\n`, contentType: "text/plain", headers: { "access-control-allow-origin": "*" } });
  };
  await ctx.route((u) => u.href.startsWith(BASE), reply("github"));
  await ctx.route(`${ORIGIN}cdn-cgi/trace`, reply("own"));
  await ctx.route("https://cloudflare.com/**", reply("fallback"));
  page.on("pageerror", (e) => st.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/net::ERR_(FAILED|INTERNET)/.test(m.text())) st.errors.push(m.text()); });
  if (!realClock) { await page.clock.install({ time: now }); }
  if (init) await page.addInitScript(init);
  return { page, st, close: async () => { assert.deepEqual(st.errors, []); await ctx.close(); } };
}
const q = (o = {}) => `clock/?${new URLSearchParams({ area: "130010", point: "44132", ...o })}`;
const footer = (p) => p.locator("footer").innerText();
const only = process.argv[2];
const test = async (name, fn) => { if (only && !name.includes(only)) return; try { await fn(); passed++; console.log("✔", name); } catch (e) { console.log("✖", name, "\n  ", e.message.split("\n").slice(0, 12).join("\n   ")); process.exitCode = 1; } };

/** 重なり、はみ出し、横スクロールの検査 */
const inspect = (page) => page.evaluate(() => {
  const s = document.querySelector(".stage"), bad = [];
  const R = (e) => e.getBoundingClientRect(), r = R(s);
  if (r.left < -3 || r.top < -3 || r.right > innerWidth + 3 || r.bottom > innerHeight + 3) bad.push("stage outside");
  const inside = (e, b, tag) => { const x = R(e); if (x.width && (x.right > b.right + 1.5 || x.bottom > b.bottom + 1.5 || x.left < b.left - 1.5 || x.top < b.top - 4)) bad.push(`${tag} ${e.className} ${e.textContent.slice(0, 12)}`); };
  const sel = "*:not(.sr):not(svg *)";
  for (const e of s.querySelectorAll(sel)) inside(e, r, "stage<");
  for (const c of s.querySelectorAll(".day,.week li")) for (const e of c.querySelectorAll(sel)) inside(e, R(c), "card<");
  for (const p of [s, ...s.querySelectorAll(".day,.week li,footer,.time,header,.sky")]) {
    const k = [...p.children].filter((e) => !e.classList.contains("sr"));
    for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) { const a = R(k[i]), b = R(k[j]); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5) bad.push(`overlap ${k[i].className || k[i].tagName}/${k[j].className || k[j].tagName}`); }
  }
  return [...new Set(bad)];
});

await test("F01 設定から時計まで。キーボードだけで完了できる", async () => {
  const { page, st, close } = await open();
  await page.goto(BASE);
  assert.ok(await page.locator("#need-area").isVisible()); assert.ok(!(await page.locator("#open").isVisible())); assert.ok(await page.locator("#area").isDisabled());
  await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => document.activeElement.id), "pref");
  await page.locator("#pref").selectOption("東京都"); await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "area");
  await page.locator("#area").selectOption("130010/44132");
  await page.locator("#open").focus(); await page.keyboard.press("Enter");
  await page.waitForURL(/clock\//); await page.waitForSelector(".st.ok");
  await page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み"));
  assert.match(await footer(page), /予報を取得済み　22日11時発表/); assert.equal(st.calls, 1);
  assert.match(await page.locator(".days").innerText(), /晴のち曇/);
  await close();
});
await test("設定の復元、別の地域への変更、1地点だけの府県、URLのコピー", async () => {
  const { page, close } = await open();
  await page.goto(BASE + "?from=clock"); assert.ok(await page.locator("#from-clock").isVisible());
  await page.locator("#pref").selectOption("大阪府"); assert.equal(await page.locator("#area").inputValue(), "270000/62078");
  await page.locator('input[value="kami"]').check(); await page.locator('input[name="rotate"]').uncheck();
  const u = await page.locator("#url").inputValue(); assert.match(u, /area=270000&point=62078.*theme=kami.*rotate=0/);
  await page.locator("#copy").click(); await page.waitForFunction(() => document.querySelector("#message").textContent !== "");
  await page.reload(); assert.equal(await page.locator("#url").inputValue(), u); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "kami");
  await page.locator("#pref").selectOption("北海道"); assert.equal(await page.locator("#area option").count(), 17); assert.ok(!(await page.locator("#result").isVisible()));
  await close();
});
await test("設定がない時計は、設定画面へ案内する", async () => {
  const { page, close } = await open(); await page.goto(BASE + "clock/"); await page.waitForURL(/\?from=clock/); await close();
});
await test("時刻同期: 3秒の遅れを補正。GitHub Pages、Cloudflare Pages、その他の公開先、どれも読めない場合", async () => {
  for (const [host, key, provider, name] of [["github", "github", "GitHub", "自サイトのDate"], ["cloudflare", "own", "Cloudflare", "自サイトのtrace"], ["other", "fallback", "Cloudflare", "cloudflare.com"]]) {
    const { page, st, close } = await open({ host }); await page.goto(BASE + q({ debug: "1" }));
    await page.waitForFunction((p) => document.querySelector("footer").innerText.includes(`${p}の時刻に同期`), provider);
    if (key === "github") assert.ok(st.urls.size === st.sync.github, "毎回異なるURL"); assert.deepEqual(Object.entries(st.sync).filter(([, n]) => n).map(([k]) => k), [key]);
    const m = (await page.locator(".debug").innerText()).match(/差(-?\d+)ms ±(\d+)ms (\S+)/); assert.ok(Math.abs(m[1] - 3000) <= 80, m[0]); assert.equal(m[3], name);
    const [lit, sec] = await page.evaluate(async () => { while (((Date.now() + 3000) % 1000) < 300 || ((Date.now() + 3000) % 1000) > 700) await new Promise((r) => setTimeout(r, 20)); return [document.querySelectorAll(".sec .on").length, new Date(Date.now() + 3000).getSeconds()]; });
    const N = [6, 2, 5, 5, 4, 5, 6, 3, 7, 6]; assert.equal(lit, N[Math.floor(sec / 10)] + N[sec % 10]); await close();
  }
  const b = await open({ time: null }); await b.page.goto(BASE + q()); await b.page.waitForTimeout(500); assert.match(await footer(b.page), /端末の時計を表示中/); await b.close();
});
await test("F03 タップで切り替え、再読込しても残る", async () => {
  const { page, close } = await open({ time: 0 }); await page.goto(BASE + q()); await page.waitForSelector(".st.ok");
  await page.locator("[data-act=hour]").click(); assert.equal(await page.locator("[data-act=hour]").innerText(), "午後");
  await page.locator("[data-act=zero]").click(); await page.locator("[data-act=blink]").click(); await page.locator("[data-act=theme]").click();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.act), "theme");
  await page.reload(); assert.equal(await page.locator("time").innerText(), "午後1時08分"); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "sumi");
  await page.clock.runFor(3000); assert.equal(await page.locator(".colon .on").count(), 2);
  await close();
});
await test("F04 手動更新は60秒以上の間隔をあける", async () => {
  const { page, st, close } = await open({ time: 0 }); await page.goto(BASE + q()); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み"));
  await page.locator("[data-act=refresh]").click(); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("1分以内")); assert.equal(st.calls, 1);
  await page.clock.runFor(61_000); await page.locator("[data-act=refresh]").click(); await page.waitForTimeout(200); assert.equal(st.calls, 2);
  await close();
});
await test("F05 17時に自動取得し、0時に日付が変わる", async () => {
  const { page, st, close } = await open({ time: 0, now: Date.parse("2026-12-22T16:59:50+09:00") }); await page.goto(BASE + q()); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み"));
  assert.equal(st.calls, 1); await page.clock.runFor(5.5 * 60_000); await page.waitForTimeout(200); assert.ok(st.calls === 2 || st.calls === 3, `calls ${st.calls}`); // 発表待ちの再確認を含む
  await page.clock.fastForward(7 * 3_600_000); await page.waitForTimeout(300);
  assert.match(await page.locator(".day").first().innerText(), /今日 23日/); await close();
});
await test("異常: 取得失敗、形式変更、前回の予報、古い予報、オフライン", async () => {
  const a = await open({ jma: "fail" }); await a.page.goto(BASE + q()); await a.page.waitForSelector(".st.stopped"); assert.match(await footer(a.page), /予報を取得できません/);
  assert.match(await a.page.locator(".days").innerText(), /--/); await a.page.screenshot({ path: SHOTS + "S04_error.png" }); assert.deepEqual(await inspect(a.page), []);
  a.st.jma = "ok"; await a.page.clock.runFor(62_000); await a.page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み"));
  a.st.jma = "broken"; await a.page.clock.runFor(61_000); await a.page.locator("[data-act=refresh]").click(); await a.page.waitForFunction(() => document.querySelector("footer").innerText.includes("前回の予報")); assert.match(await a.page.locator(".days").innerText(), /晴のち曇/);
  await a.page.screenshot({ path: SHOTS + "S04_previous.png" });
  await a.st.ctx.setOffline(true); await a.page.clock.runFor(1500); await a.page.waitForFunction(() => document.querySelector("footer").innerText.includes("オフライン")); await a.st.ctx.setOffline(false);
  await a.close();
  const b = await open({ now: Date.parse("2026-12-23T12:00:00+09:00") }); await b.page.goto(BASE + q()); await b.page.waitForFunction(() => document.querySelector("footer").innerText.includes("古い予報")); await b.close();
  const c = await open({ jma: "broken" }); await c.page.goto(BASE + q()); await c.page.waitForFunction(() => document.querySelector("footer").innerText.includes("予報を読み取れません")); await c.close();
});
await test("保存領域が使えなくても、URLの設定で動く", async () => {
  const { page, close } = await open({ init: () => Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }) });
  await page.goto(BASE + q()); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み")); await page.goto(BASE); await page.waitForSelector("#need-area"); await close();
});
await test("Safari系は manifest を使わず、ホーム画面アプリでは保存した設定を優先する", async () => {
  const has = (p) => p.locator("link[rel=manifest]").count();
  const a = await open(); await a.page.goto(BASE + q()); assert.equal(await has(a.page), 1); await a.close();
  const b = await open({ init: () => { Object.defineProperty(navigator, "standalone", { value: true }); } }); await b.page.goto(BASE + q()); assert.equal(await has(b.page), 0);
  await b.page.locator("[data-act=theme]").click(); await b.page.goto(BASE + q({ theme: "ai" })); assert.equal(await b.page.evaluate(() => document.documentElement.dataset.theme), "sumi"); await b.close();
});
await test("操作バーは触れると出て4秒で消える。全画面にできる", async () => {
  const { page, close } = await open(); await page.goto(BASE + q()); assert.ok(!(await page.locator(".bar").isVisible()));
  await page.mouse.move(400, 300); await page.waitForTimeout(500); assert.ok(await page.locator(".bar").isVisible()); await page.locator(".bar button").click(); await page.waitForFunction(() => !!document.fullscreenElement); assert.equal(await page.locator(".bar button").innerText(), "全画面を終了");
  await page.locator(".bar button").click(); await page.evaluate(() => document.activeElement.blur()); await page.clock.runFor(5000); await page.waitForTimeout(400); assert.ok(!(await page.locator(".bar").isVisible())); await close();
});
await test("動きを減らす設定では、コロンを点滅させない", async () => {
  const { page, close } = await open({ reduced: true }); await page.goto(BASE + q()); for (let i = 0; i < 4; i++) { await page.clock.runFor(500); assert.equal(await page.locator(".colon .on").count(), 2); } await close();
});
const L = { "wide54-short": "S02", "wide54-weekly-alt": "S03", "wide54-weekly": "S04", "wide169-short": "S05", "phone-landscape": "S06" };
const AREAS = [{ area: "130010", point: "44132" }, { area: "014030", point: "20432" }, { area: "390020", point: "74372" }];
await test("全レイアウト × 10画面サイズ × 3地域 × PC・タッチ端末で、向きが正しく、重なりとはみ出しがない", async () => {
  const sizes = [[1024, 768], [1440, 900], [1920, 1080], [390, 844], [844, 390], [360, 640], [1180, 820], [820, 1180], [932, 371], [1225, 1345]];
  let n = 0;
  for (const touch of [false, true]) {
    const { page, close } = await open({ touch });
    for (const layout of Object.keys(L)) for (const a of AREAS) {
      await page.goto(BASE + q({ layout, ...a })); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み"));
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height }); await page.waitForTimeout(30); n++;
        const at = `${touch ? "touch" : "pc"} ${layout} ${a.area} ${width}x${height}`;
        const b = await page.locator(".stage").boundingBox();
        assert.ok(b.x >= -3 && b.y >= -3 && b.x + b.width <= width + 3 && b.y + b.height <= height + 3, at);
        const rotated = touch && width < height;
        assert.equal(b.height > b.width, rotated, `rotation ${at}`); // PCでは縦長でも回転しない
        if (!rotated) assert.deepEqual(await inspect(page), [], at);
      }
    }
    await close();
  }
  console.log("   確認した組み合わせ:", n);
});
await test("回転中のタップ位置が、見た目と一致する", async () => {
  const { page, close } = await open({ size: [390, 844], touch: true, time: 0 }); await page.goto(BASE + q({ layout: "phone-landscape" })); await page.waitForFunction(() => document.querySelectorAll(".st.ok").length === 2);
  const b = await page.locator("[data-act=hour]").boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); assert.equal(await page.locator("[data-act=hour]").innerText(), "午後"); await close();
});
await test("比較用の画面を保存", async () => {
  for (const [layout, id] of Object.entries(L)) { const { page, close } = await open({ size: id === "S06" ? [844, 390] : [1024, 768] }); await page.goto(BASE + q({ layout })); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("GitHubの時刻") && document.querySelector("footer").innerText.includes("取得済み")); await page.screenshot({ path: `${SHOTS}${id}.png` }); await close(); }
  for (const [size, n] of [[[1024, 768], "S01"], [[390, 844], "S01_mobile"], [[1440, 900], "S01_wide"]]) { const { page, close } = await open({ size }); await page.goto(BASE); await page.locator("#pref").selectOption("東京都"); await page.locator("#area").selectOption("130010/44132"); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); await page.screenshot({ path: `${SHOTS}${n}.png`, fullPage: n !== "S01" }); await close(); }
  for (const [o, size, n, touch] of [[{ layout: "phone-landscape" }, [390, 844], "S06_portrait", true], [{}, [1225, 1345], "PC_tall"], [{ layout: "phone-landscape", debug: "1" }, [1024, 768], "S06_debug"], [{ area: "014030", point: "20432" }, [1024, 768], "S04_snow"]]) { const { page, close } = await open({ size, touch }); await page.goto(BASE + q(o)); await page.waitForFunction(() => document.querySelector("footer").innerText.includes("取得済み")); await page.screenshot({ path: `${SHOTS}${n}.png` }); await close(); }
});
await test("オフラインでも起動し、前回の予報を表示する", async () => {
  const { page, st, close } = await open({ sw: true, realClock: true }); await page.goto(BASE + q());
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => /取得済み|古い予報/.test(document.querySelector("footer").innerText));
  await page.reload(); await st.ctx.setOffline(true); await page.reload(); await page.waitForFunction(() => document.querySelector("footer")?.innerText.includes("オフライン")); assert.ok(await page.locator(".day").count() === 3);
  await page.goto(BASE); assert.match(await page.locator("h1").innerText(), /予報どけい/); st.errors.length = 0; await st.ctx.setOffline(false); await close();
});
console.log(`${passed}件合格`);
await browser.close(); server.close(); process.exit();
