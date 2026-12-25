import { test } from "node:test";
import assert from "node:assert/strict";
import { AREA_POINTS, BUNDLED_WEEK_DEFS as DEFS, PREFECTURES, findPoint, parseWeekDefs } from "../src/core/areas.ts";
import { FormatError, toSnapshot, viewForecast, type Snapshot } from "../src/core/forecast.ts";
import { ForecastService, type ServiceDeps } from "../src/core/forecast-service.ts";
import { expectedIssue, nextRegular } from "../src/core/schedule.ts";
import { markOf } from "../src/core/weather-codes.ts";
import { DEFAULTS, parseConfig, toSearch } from "../src/core/config.ts";
import { doto, kochi, tokyo } from "./fixtures.ts";

const at = (s: string) => Date.parse(`2026-12-${s}:00+09:00`);
const pt = (a: string, p: string) => findPoint(a, p)!;
const TOKYO = pt("130010", "44132");

test("地域一覧: 47都道府県・171地点。全地点に週間予報区と気温地点がある", () => {
  assert.equal(AREA_POINTS.length, 171);
  assert.equal(new Set(AREA_POINTS.map((a) => a.pointCode)).size, 171);
  assert.equal(PREFECTURES.length, 47);
  for (const a of AREA_POINTS) for (const w of DEFS.candidates[a.areaCode] ?? assert.fail(a.areaCode)) assert.ok(DEFS.points[w], w);
  assert.equal(pt("014030", "20432").fileCode, "014100");
  assert.equal(pt("130010", "99999").pointCode, "44132");
  assert.equal(findPoint("x", "44132"), null);
});
test("東京: 11時発表を13時に表示", () => {
  const v = viewForecast(toSnapshot(tokyo(), TOKYO, DEFS, at("22T13:00"), null), at("22T13:00"));
  assert.deepEqual(v.short.map((d) => [d.date, d.rainChance, d.tempMin, d.tempMax]), [
    ["2026-12-22", [null, null, 0, 0], null, 11],
    ["2026-12-23", [0, 0, 0, 10], 3, 13],
    ["2026-12-24", [null, null, null, null], 5, 13]]);
  assert.equal(v.short[2]!.dayRain, 50);
  assert.deepEqual(v.weekly[0], { date: "2026-12-23", weather: { main: "clear", join: "then", sub: "cloudy" }, rainChance: null, tempMin: 3, tempMax: 13 });
  assert.equal(v.weekly.length, 7);
});
test("18時になると12-18時の枠を閉じる。0時に日付がずれ、不足は週間予報で補う", () => {
  const s = toSnapshot(tokyo(), TOKYO, DEFS, at("22T13:00"), null);
  assert.deepEqual(viewForecast(s, at("22T18:00")).short[0]!.rainChance, [null, null, null, 0]);
  const v = viewForecast(s, at("23T00:01"));
  assert.deepEqual(v.short.map((d) => d.date), ["2026-12-23", "2026-12-24", "2026-12-25"]);
  assert.deepEqual([v.short[0]!.tempMin, v.short[2]!.tempMax, v.short[2]!.weather], [3, 13, { main: "cloudy", join: "briefly", sub: "rain" }]);
  assert.equal(v.weekly[0]!.date, "2026-12-23");
  // 数日放置しても7列を保ち、範囲外は空
  const old = viewForecast(s, at("27T09:00"));
  assert.equal(old.weekly.length, 7); assert.equal(old.weekly[6]!.tempMax, null);
});
test("気温地点が週間と異なる室戸岬は、明後日の気温を出さない", () => {
  const v = viewForecast(toSnapshot(kochi(), pt("390020", "74372"), DEFS, at("22T13:00"), null), at("22T13:00"));
  assert.deepEqual([v.short[1]!.tempMin, v.short[2]!.tempMin, v.short[2]!.dayRain], [11, null, 20]);
  assert.deepEqual([v.weekly[0]!.tempMin, v.weekly[0]!.tempMax], [8, 17]); // 週間は高知の値
});
test("十勝: 別単位のファイル、氷点下、雨か雪", () => {
  const v = viewForecast(toSnapshot(doto(), pt("014030", "20432"), DEFS, at("22T13:00"), null), at("22T13:00"));
  assert.deepEqual([v.short[0]!.tempMax, v.short[1]!.tempMin, v.short[1]!.tempMax], [0, -13, 0]);
  assert.deepEqual(v.weekly[6]!.weather, { main: "cloudy", join: "briefly", sub: "mixed" });
});
test("地点番号が切り替わっても、名称で追従する", () => {
  const j = JSON.parse(JSON.stringify(tokyo()).replaceAll("44132", "44999"));
  const v = viewForecast(toSnapshot(j, TOKYO, DEFS, at("22T13:00"), null), at("22T13:00"));
  assert.equal(v.short[1]!.tempMax, 13);
  assert.equal(parseWeekDefs({}, {}), null);
});
test("壊れた応答は FormatError。値の異常は空にする", () => {
  for (const bad of [null, {}, [], [{}, {}], [tokyo()[0]], [{ ...tokyo()[0], timeSeries: [] }, tokyo()[1]]])
    assert.throws(() => toSnapshot(bad, TOKYO, DEFS, 0, null), FormatError);
  const j = JSON.parse(JSON.stringify(tokyo()).replace('"11","11","3","13"', '"11","11","","999"').replace('"0","0","0","0","0","10"', '"0","0","x","0","0","300"'));
  const v = viewForecast(toSnapshot(j, TOKYO, DEFS, at("22T13:00"), null), at("22T13:00"));
  assert.deepEqual([v.short[1]!.tempMin, v.short[1]!.tempMax, v.short[1]!.rainChance], [null, null, [null, 0, 0, null]]);
});
test("天気コード: 実際に使われていたコードはすべて既知。未知は百の位", () => {
  for (const c of "100 101 102 110 111 112 115 181 200 201 202 203 204 205 206 207 211 212 213 214 215 218 260 270 281".split(" ")) assert.ok(markOf(c));
  assert.deepEqual(markOf("399"), { main: "rain" });
  assert.equal(markOf("999"), null); assert.equal(markOf(""), null);
});
test("取得時刻と発表時刻", () => {
  assert.equal(nextRegular(at("22T13:00"), 1000), at("22T17:00") + 1000);
  assert.equal(nextRegular(at("22T23:00"), 0), at("23T00:00"));
  assert.equal(expectedIssue(at("23T04:59")), at("22T17:00"));
  assert.equal(expectedIssue(at("23T05:00")), at("23T05:00"));
});
test("設定とURLの往復。不正な値は既定値、地域不明は null", () => {
  const c = { ...DEFAULTS, areaCode: "130010", pointCode: "44132", theme: "kami", rotate: false, debug: true } as const;
  assert.deepEqual(parseConfig(toSearch(c)), c);
  assert.equal(parseConfig("?area=130010&theme=<x>&hour=9")!.theme, "ai");
  assert.equal(parseConfig("?area=1"), null); assert.equal(parseConfig(""), null);
});

function rig(start: string, reply: () => unknown, load: Snapshot | null = null) {
  const st = { t: at(start), online: true, calls: 0, saved: load, reply };
  const deps: ServiceDeps = {
    now: () => st.t, online: () => st.online, random: () => 0, weekDefs: () => DEFS, load: () => st.saved, save: (s) => { st.saved = s; }, onChange: () => {},
    fetchForecast: async () => { st.calls++; const r = st.reply(); if (r instanceof Error) throw r; return r; },
  };
  return { st, deps, svc: new ForecastService(TOKYO, deps) };
}
test("取得: 初回、60秒制限、次の定期時刻、同時実行は1回", async () => {
  const { st, svc } = rig("22T13:00", tokyo);
  await Promise.all([svc.tick(), svc.refresh()]);
  assert.equal(st.calls, 1); assert.equal(svc.status.kind, "ok"); assert.equal(svc.nextAt, at("22T17:00"));
  assert.equal(await svc.refresh(), "too-soon"); st.t += 61_000; assert.equal(await svc.refresh(), "done"); assert.equal(st.calls, 2);
  st.t = at("22T16:59"); assert.equal(svc.tick(), null); st.t = at("22T17:00"); await svc.tick(); assert.equal(st.calls, 3);
});
test("発表が遅れたら5・15・30分後に再確認し、その後は次の定期取得", async () => {
  const { st, svc } = rig("22T17:00", tokyo);
  const waits: number[] = [];
  for (let i = 0; i < 4; i++) { await svc.tick(); waits.push((svc.nextAt - st.t) / 60_000); st.t = svc.nextAt; }
  assert.deepEqual(waits.slice(0, 3), [5, 15, 30]); assert.ok(waits[3]! > 300);
});
test("失敗: 1・5・15・60分。24回で停止し、手動で再開。前回の予報は残す", async () => {
  const { st, svc } = rig("22T13:00", tokyo);
  await svc.tick(); st.reply = () => new Error("x"); st.t = at("22T17:00");
  const waits: number[] = [];
  while (svc.status.kind !== "stopped") { await svc.tick(); waits.push((svc.nextAt - st.t) / 60_000); st.t = svc.nextAt; }
  assert.deepEqual(waits.slice(0, 5), [1, 5, 15, 60, 60]); assert.equal(waits.length, 24);
  assert.equal(svc.tick(), null); assert.ok(svc.snapshot);
  st.reply = tokyo; await svc.refresh(); assert.equal(svc.status.kind, "ok");
});
test("通信断は失敗に数えず、復帰後すぐ取得。形式異常は別扱い", async () => {
  const { st, svc } = rig("22T13:00", () => ({}));
  await svc.tick(); assert.equal(svc.status.kind as string, "format-error");
  st.online = false; st.t += 120_000; svc.tick(); assert.equal(svc.status.kind, "offline"); assert.equal(svc.failures, 1);
  st.online = true; st.reply = tokyo; await svc.tick(); assert.equal(svc.status.kind, "ok");
});
test("再起動: 最新の保存があれば取得しない。地点が違う保存は使わない", async () => {
  const a = rig("22T13:00", tokyo); await a.svc.tick();
  const b = rig("22T13:10", tokyo, a.st.saved); assert.equal(b.svc.tick(), null); assert.equal(b.svc.status.kind, "ok");
  const c = rig("22T13:10", tokyo, { ...a.st.saved!, pointCode: "1" }); assert.equal(c.svc.snapshot, null);
  const d = rig("23T06:00", tokyo, a.st.saved); assert.ok(d.svc.snapshot); await d.svc.tick(); assert.equal(d.st.calls, 1);
});
test("天気コード: 朝の霧、雷を伴う雨、みぞれ", () => {
  assert.deepEqual(markOf("130"), { main: "clear" }); assert.deepEqual(markOf("131"), { main: "clear" });
  assert.deepEqual(markOf("218"), { main: "cloudy", join: "then", sub: "mixed" });
  assert.deepEqual(markOf("240"), { main: "cloudy", join: "sometimes", sub: "rain" });
  assert.deepEqual(markOf("329"), { main: "rain", join: "briefly", sub: "mixed" });
  assert.deepEqual(markOf("426"), { main: "snow", join: "then", sub: "mixed" });
  assert.deepEqual(markOf("427"), { main: "snow", join: "briefly", sub: "mixed" });
});
