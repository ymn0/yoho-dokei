import { test } from "node:test";
import assert from "node:assert/strict";
import { SyncedClock, delayToNextHalfSecond, measure, parseDateHeader, parseTrace, syncLabel, type Clocks } from "../src/core/time-sync.ts";
import { carryOver, jstParts, readTemps } from "../src/core/jma-temps.ts";
import { chooseFullscreenPath, fitStage, pickConfig } from "../src/core/stage-fit.ts";

// ---- 気温（東京・44132）
// 5時: 2022-06-13発表。公開記事に掲載されたデータ
const am5 = readTemps("2022-06-13T05:00:00+09:00",
  ["2022-06-13T09:00:00+09:00", "2022-06-13T00:00:00+09:00", "2022-06-14T00:00:00+09:00", "2022-06-14T09:00:00+09:00"],
  ["27", "27", "17", "21"]);
// 17時: 2026-12-21発表。気象庁の実データ
const pm5 = readTemps("2026-12-21T17:00:00+09:00",
  ["2026-12-22T00:00:00+09:00", "2026-12-22T09:00:00+09:00"], ["1", "11"]);
// 11時: 2026-12-22発表。気象庁の実データ
const am11 = readTemps("2026-12-22T11:00:00+09:00",
  ["2026-12-22T09:00:00+09:00", "2026-12-22T00:00:00+09:00", "2026-12-23T00:00:00+09:00", "2026-12-23T09:00:00+09:00"],
  ["11", "11", "3", "13"]);

test("5時発表: 当日の最低は無効、最高と翌日は有効", () => {
  assert.deepEqual(am5, { "2022-06-13": { min: null, max: 27 }, "2022-06-14": { min: 17, max: 21 } });
});
test("11時発表: 当日の最低は無効", () => {
  assert.deepEqual(am11, { "2026-12-22": { min: null, max: 11 }, "2026-12-23": { min: 3, max: 13 } });
});
test("17時発表: 翌日の2値のみで、どちらも有効", () => {
  assert.deepEqual(pm5, { "2026-12-22": { min: 1, max: 11 } });
});
test("前日17時の値から当日の最低を補う", () => {
  assert.deepEqual(carryOver(am11, pm5, "2026-12-22"), {
    "2026-12-22": { min: 1, max: 11 }, "2026-12-23": { min: 3, max: 13 } });
});
test("17時発表で消える当日の最高を、11時の値で維持する", () => {
  const next = readTemps("2026-12-22T17:00:00+09:00",
    ["2026-12-23T00:00:00+09:00", "2026-12-23T09:00:00+09:00"], ["2", "12"]); // 仮の値
  assert.deepEqual(carryOver(next, am11, "2026-12-22"), {
    "2026-12-22": { min: null, max: 11 }, "2026-12-23": { min: 2, max: 12 } });
});
test("過去の日付は引き継がない。空文字は0にしない。0℃と氷点下は残す", () => {
  assert.deepEqual(carryOver({}, pm5, "2026-12-23"), {});
  assert.deepEqual(readTemps("2026-12-21T17:00:00+09:00",
    ["2026-12-22T00:00:00+09:00", "2026-12-22T09:00:00+09:00"], ["-3", ""]), { "2026-12-22": { min: -3, max: null } });
  assert.equal(carryOver({ d: { min: 0, max: 0 } }, { d: { min: 5, max: 5 } }, "a").d?.min, 0);
});
test("年をまたぐ日本時間の日付", () => {
  assert.deepEqual(jstParts("2026-12-31T15:00:00Z"), { date: "2027-01-01", hour: 0 });
});

// ---- 時刻同期
const trace = (ts: string) => `fl=1f1\nh=example.pages.dev\nip=203.0.113.5\nts=${ts}\nvisit_scheme=https\nuag=x ts=1\ncolo=NRT\n`;
test("trace: ts の値だけを読む。行の位置、小数の有無、改行コードに依存しない", () => {
  assert.deepEqual(parseTrace(trace("1797921237.000")), { from: 1797921237000, to: 1797921238000 });
  assert.deepEqual(parseTrace(trace("1797921237")), { from: 1797921237000, to: 1797921238000 });
  assert.deepEqual(parseTrace("ts=1797921237.417\r\nip=1"), { from: 1797921237417, to: 1797921237418 });
  for (const bad of ["", "<!DOCTYPE html>", "ts=", "ts=abc", "uag=ts=1797921237.000", "ts=17"]) assert.throws(() => parseTrace(bad));
});
test("Dateヘッダー: 秒単位で読む。ない場合や壊れた場合は失敗", () => {
  assert.deepEqual(parseDateHeader("Tue, 22 Dec 2026 06:44:00 GMT"), { from: 1797921840000, to: 1797921841000 });
  for (const bad of [null, "", "abc"]) assert.throws(() => parseDateHeader(bad));
});
/** 往復時間 [行き, 帰り] を順に使い、秒単位（または1ミリ秒単位）で応答するサーバの模擬 */
function sim(deviceErrorMs: number, trips: Array<[number, number] | "fail">, unit = 1000) {
  let t = 1_800_000_000_123; // 真の時刻
  let jump = 0;
  let i = 0;
  const clocks: Clocks = { wall: () => t + deviceErrorMs + jump, mono: () => t - 1_799_999_000_000 };
  const source = { provider: "P", name: "sim", async read() {
    const trip = trips[i++ % trips.length]!;
    if (trip === "fail") throw new Error("x");
    t += trip[0]; const from = Math.floor(t / unit) * unit; t += trip[1];
    return { from, to: from + unit };
  } };
  return { clocks, source, sleep: async (ms: number) => { t += ms; }, truth: () => t, advance: (ms: number) => { t += ms; }, osJump: (ms: number) => { jump += ms; } };
}
test("秒単位の応答から、±25ミリ秒以内でずれを求める", async () => {
  for (const err of [-3000, -510, -40, 0, 1, 499, 86_400_000 + 777]) {
    const s = sim(err, [[12, 8], [6, 9], [10, 20]]);
    const start = s.truth();
    const r = (await measure(s.source, s.clocks, s.sleep))!;
    assert.ok(Math.abs(r.offsetMs + err) <= r.uncertaintyMs + 1e-6, `${err}: ${r.offsetMs}`);
    assert.ok(r.uncertaintyMs <= 25, `${r.uncertaintyMs}`); assert.ok(r.reads <= 12); assert.ok(s.truth() - start < 12_000);
  }
});
test("通信が遅い場合や、途中で失敗した場合も、誤差の範囲に真の値が入る", async () => {
  for (const trips of [[[300, 40]], [[400, 400]], [[10, 10], [10, 10], "fail", [10, 10]]] as Array<Array<[number, number] | "fail">>) {
    const s = sim(-3000, trips);
    const r = (await measure(s.source, s.clocks, s.sleep))!;
    assert.ok(Math.abs(r.offsetMs - 3000) <= r.uncertaintyMs + 1e-6);
  }
});
test("ミリ秒単位の応答に変わっても使える", async () => {
  const s = sim(-3000, [[10, 10]], 1);
  const r = (await measure(s.source, s.clocks, s.sleep))!;
  assert.equal(r.reads, 1); assert.ok(Math.abs(r.offsetMs - 3000) <= r.uncertaintyMs);
});
test("補正後は経過時間で進め、OSが時刻を直しても二重に補正しない", async () => {
  const s = sim(-3000, [[10, 10]]);
  const r = (await measure(s.source, s.clocks, s.sleep))!;
  const c = new SyncedClock(s.clocks);
  assert.equal(c.apply(r), "synced"); assert.ok(Math.abs(c.now() - s.truth()) <= 25);
  s.advance(60_000); s.osJump(3000);
  assert.ok(Math.abs(c.now() - s.truth()) <= 25);
});
test("ずれが誤差に埋もれる場合は補正しない。読めない取得先は1回で諦める", async () => {
  const s = sim(-100, [[400, 400]]);
  const c = new SyncedClock(s.clocks);
  assert.equal(c.apply({ provider: "P", source: "x", offsetMs: 100, uncertaintyMs: 400, reads: 1 }), "ignored");
  assert.equal(c.now(), s.clocks.wall());
  let calls = 0;
  assert.equal(await measure({ provider: "P", name: "x", read: async () => { calls++; throw new Error("x"); } }, s.clocks, s.sleep), null);
  assert.equal(calls, 1);
  assert.equal(syncLabel(c.provider), "端末の時計を表示中"); assert.equal(syncLabel("GitHub"), "GitHubの時刻に同期");
});
test("0.5秒の境目までの待ち時間", () => {
  assert.equal(delayToNextHalfSecond(1000), 500);
  assert.equal(delayToNextHalfSecond(1499), 1);
});

// ---- 全画面
const none = { top: 0, right: 0, bottom: 0, left: 0 };
test("iPhone横向き: 安全領域の内側に収まる", () => {
  const i = { top: 0, right: 59, bottom: 21, left: 59 };
  const f = fitStage({ width: 932, height: 430 }, i, 844 / 390, false);
  assert.ok(!f.rotated && f.width <= 932 - 118 && f.height <= 430 - 21);
});
test("iPhone縦向き: 90度回転すると、しない場合より大きい", () => {
  const i = { top: 59, right: 0, bottom: 34, left: 0 };
  const a = fitStage({ width: 430, height: 932 }, i, 844 / 390, true);
  const b = fitStage({ width: 430, height: 932 }, i, 844 / 390, false);
  assert.ok(a.rotated && a.width > b.width * 1.8);
  assert.ok(a.width <= 932 - 93 && a.height <= 430);
});
test("iPad横向き 5:4、およびiOS 27.3の高さ不足でも画面内", () => {
  const f = fitStage({ width: 1180, height: 820 }, none, 5 / 4, false);
  assert.equal(f.height, 820);
  assert.ok(fitStage({ width: 932, height: 371 }, none, 844 / 390, false).height <= 371);
});
test("全画面の方法と設定の優先順位", () => {
  assert.equal(chooseFullscreenPath({ standalone: false, elementFullscreen: false }), "add-to-home-screen");
  assert.equal(chooseFullscreenPath({ standalone: false, elementFullscreen: true }), "element-fullscreen");
  assert.equal(chooseFullscreenPath({ standalone: true, elementFullscreen: true }), "installed");
  assert.equal(pickConfig(true, "url", "saved"), "saved");
  assert.equal(pickConfig(true, "url", null), "url");
  assert.equal(pickConfig(false, "url", "saved"), "url");
});
