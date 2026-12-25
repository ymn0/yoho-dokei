// 気象庁の予報JSONを検査し、保存用のスナップショットと表示用の予報へ変換する。
// 公式に文書化された形式ではないため、想定と違えば FormatError とし、壊れた値を画面に出さない。
import type { AreaPoint, Forecast, Reading, WeatherMark, WeeklyForecastDay } from "../types.ts";
import type { WeekDefs } from "./areas.ts";
import { carryOver, jstParts, readTemps, type TempsByDate } from "./jma-temps.ts";
import { isKnownCode, markOf } from "./weather-codes.ts";

export class FormatError extends Error {}

type Row = Record<string, unknown> & { area: { name: string; code: string } };
interface Series { times: string[]; rows: Row[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const need = <T>(v: T | null | undefined, what: string): T => {
  if (v === null || v === undefined) throw new FormatError(what);
  return v;
};
function readReport(v: unknown): { at: string; series: Series[] } {
  if (!isObj(v) || typeof v["reportDatetime"] !== "string" || !Number.isFinite(Date.parse(v["reportDatetime"]))) throw new FormatError("report");
  if (!Array.isArray(v["timeSeries"])) throw new FormatError("timeSeries");
  const series = v["timeSeries"].map((s): Series => {
    if (!isObj(s) || !Array.isArray(s["timeDefines"]) || !Array.isArray(s["areas"])) throw new FormatError("series");
    const times = s["timeDefines"] as unknown[];
    if (!times.every((t): t is string => typeof t === "string" && Number.isFinite(Date.parse(t)))) throw new FormatError("timeDefines");
    const rows = s["areas"].filter((a): a is Row => isObj(a) && isObj(a["area"]) && typeof a["area"]["code"] === "string");
    return { times, rows };
  });
  return { at: v["reportDatetime"], series };
}
const withKey = (list: Series[], key: string): Series | undefined => list.find((s) => s.rows.some((r) => Array.isArray(r[key])));
const col = (row: Row | undefined, key: string, len: number): string[] => {
  const v = row?.[key];
  if (!Array.isArray(v) || v.length !== len) throw new FormatError(key);
  return v.map((x) => (typeof x === "string" ? x : ""));
};
const percent = (s: string): Reading => (/^\d{1,3}$/.test(s) && Number(s) <= 100 ? Number(s) : null);
const degrees = (s: string): Reading => (/^-?\d{1,2}$/.test(s) ? Number(s) : null);

/** 端末に保存する単位。表示日が変わっても読み直せるよう、日付で引ける形にする。 */
export interface Snapshot {
  v: 2;
  areaCode: string;
  pointCode: string;
  shortReportedAt: string;
  weeklyReportedAt: string;
  weather: Record<string, WeatherMark | null>;
  /** キーは「日付/枠番号」 */
  pops: Record<string, Reading>;
  temps: TempsByDate;
  weekly: WeeklyForecastDay[];
  /** 週間予報の気温地点が、選んだ地点と同じか */
  weekSamePoint: boolean;
  unknownCodes: string[];
  fetchedAt: number;
}

export function toSnapshot(json: unknown, point: AreaPoint, defs: WeekDefs, now: number, previous: Snapshot | null): Snapshot {
  if (!Array.isArray(json) || json.length < 2) throw new FormatError("root");
  const short = readReport(json[0]);
  const week = readReport(json[1]);
  const unknown = new Set<string>();
  const mark = (code: string) => {
    if (code && !isKnownCode(code)) unknown.add(code);
    return markOf(code);
  };

  const ws = need(withKey(short.series, "weatherCodes"), "short weather");
  const wRow = need(ws.rows.find((r) => r.area.code === point.areaCode), "short area");
  const weather: Snapshot["weather"] = {};
  col(wRow, "weatherCodes", ws.times.length).forEach((c, i) => { weather[jstParts(ws.times[i]!).date] = mark(c); });

  const pops: Snapshot["pops"] = {};
  const ps = withKey(short.series, "pops");
  const pRow = ps?.rows.find((r) => r.area.code === point.areaCode);
  if (ps && pRow) col(pRow, "pops", ps.times.length).forEach((p, i) => {
    const { date, hour } = jstParts(ps.times[i]!);
    pops[`${date}/${Math.floor(hour / 6)}`] = percent(p);
  });

  // 地点番号が切り替わっても、名称が同じ地点を使う
  const ts = withKey(short.series, "temps");
  const tempsFor = (code: string, name?: string): TempsByDate => {
    const row = ts?.rows.find((r) => r.area.code === code) ?? ts?.rows.find((r) => name !== undefined && r.area.name === name);
    if (!ts || !row) return {};
    return readTemps(short.at, ts.times, col(row, "temps", ts.times.length).map((x) => (degrees(x) === null ? "" : x)));
  };
  const today = jstParts(now).date;
  const same = previous && previous.areaCode === point.areaCode && previous.pointCode === point.pointCode ? previous : null;
  const temps = carryOver(tempsFor(point.pointCode, point.pointName), same?.temps ?? {}, today);

  const wcs = need(withKey(week.series, "weatherCodes"), "week weather");
  const cand = defs.candidates[point.areaCode] ?? [];
  const region = need(wcs.rows.find((r) => cand.includes(r.area.code)) ?? (wcs.rows.length === 1 ? wcs.rows[0] : null), "week area");
  const codes = col(region, "weatherCodes", wcs.times.length);
  const wpops = Array.isArray(region["pops"]) ? col(region, "pops", wcs.times.length) : [];
  const wts = need(withKey(week.series, "tempsMin"), "week temps");
  const weekPoint = defs.points[region.area.code];
  const tRow = wts.rows.find((r) => r.area.code === weekPoint) ?? (wts.rows.length === 1 ? wts.rows[0] : undefined);
  const mins = tRow ? col(tRow, "tempsMin", wts.times.length) : [];
  const maxs = tRow ? col(tRow, "tempsMax", wts.times.length) : [];
  const tDates = wts.times.map((t) => jstParts(t).date);
  // 先頭日は週間側が空になるため、同じ地点の短期予報から補う
  const fill = tRow ? tempsFor(tRow.area.code, tRow.area.name) : {};
  const weekly = wcs.times.map((t, i): WeeklyForecastDay => {
    const date = jstParts(t).date;
    const j = tDates.indexOf(date);
    return {
      date, weather: mark(codes[i]!), rainChance: percent(wpops[i] ?? ""),
      tempMin: degrees(mins[j] ?? "") ?? fill[date]?.min ?? null,
      tempMax: degrees(maxs[j] ?? "") ?? fill[date]?.max ?? null,
    };
  });
  return {
    v: 2, areaCode: point.areaCode, pointCode: point.pointCode, shortReportedAt: short.at, weeklyReportedAt: week.at,
    weather, pops, temps, weekly, unknownCodes: [...unknown], fetchedAt: now,
    weekSamePoint: !!tRow && (tRow.area.code === point.pointCode || tRow.area.name === point.pointName),
  };
}

export const addDays = (date: string, n: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 保存した予報を、いまの日本時間に合わせて表示用へ並べ直す。予報がなければ全項目を空にする。 */
export function viewForecast(s: Snapshot | null, now: number): Forecast {
  const { date: today, hour } = jstParts(now);
  const slots = [0, 1, 2, 3] as const;
  const short = [0, 1, 2].map((n) => {
    const date = addDays(today, n);
    const w = s?.weekly.find((x) => x.date === date);
    const t = s?.temps[date];
    const useWeek = n === 2 && s?.weekSamePoint;
    const rain = slots.map((k) => (n === 0 && (k + 1) * 6 <= hour ? null : (s?.pops[`${date}/${k}`] ?? null)));
    return {
      date, weather: s?.weather[date] ?? w?.weather ?? null,
      rainChance: rain as [Reading, Reading, Reading, Reading],
      dayRain: w?.rainChance ?? null,
      tempMin: t?.min ?? (useWeek ? w?.tempMin : null) ?? null,
      tempMax: t?.max ?? (useWeek ? w?.tempMax : null) ?? null,
    };
  });
  const blank = (n: number): WeeklyForecastDay => ({ date: addDays(today, n + 1), weather: null, rainChance: null, tempMin: null, tempMax: null });
  const weekly = s ? s.weekly.filter((d) => d.date >= today).slice(0, 7) : [];
  while (weekly.length < 7) {
    const last = weekly.at(-1);
    weekly.push(last ? { ...blank(0), date: addDays(last.date, 1) } : blank(0));
  }
  return {
    areaCode: s?.areaCode ?? "", pointCode: s?.pointCode ?? "",
    shortReportedAt: s?.shortReportedAt ?? "", weeklyReportedAt: s?.weeklyReportedAt ?? "", short, weekly,
  };
}
