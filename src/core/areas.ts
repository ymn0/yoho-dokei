import type { AreaPoint } from "../types.ts";
import { AREA_ROWS, WEEK_CANDIDATES, WEEK_POINTS } from "./areas.data.ts";

/** 単独の予報ファイルがなく、別の発表単位に含まれる地域 */
const FILE_ALIAS: Record<string, string> = { "014030": "014100", "460040": "460100" };

export const AREA_POINTS: readonly AreaPoint[] = AREA_ROWS.trim().split("\n").flatMap((row) => {
  const [officeCode = "", prefecture = "", areaCode = "", areaName = "", points = ""] = row.split("|");
  return points.split(",").map((p) => {
    const [pointCode = "", pointName = ""] = p.split(":");
    return { prefecture, officeCode, fileCode: FILE_ALIAS[officeCode] ?? officeCode, areaCode, areaName, pointCode, pointName };
  });
});

export const PREFECTURES: readonly string[] = [...new Set(AREA_POINTS.map((a) => a.prefecture))];

/** 地点番号が一覧から消えていても、区域が分かれば同じ区域の先頭地点で復旧する。 */
export function findPoint(areaCode: string, pointCode: string): AreaPoint | null {
  return AREA_POINTS.find((a) => a.pointCode === pointCode && a.areaCode === areaCode)
    ?? AREA_POINTS.find((a) => a.areaCode === areaCode) ?? null;
}

export const areaLabel = (a: AreaPoint): string =>
  `${a.prefecture === a.areaName ? a.prefecture : `${a.prefecture} ${a.areaName}`}（気温：${a.pointName}）`;

/** 週間予報の区域は季節で変わるため、候補だけを持ち、応答に実在するものを選ぶ。 */
export interface WeekDefs {
  candidates: Record<string, string[]>;
  points: Record<string, string>;
}
const pairs = (s: string) => s.split(" ").map((x) => x.split(":") as [string, string]);
export const BUNDLED_WEEK_DEFS: WeekDefs = {
  candidates: Object.fromEntries(pairs(WEEK_CANDIDATES).map(([k, v]) => [k, v.split("/")])),
  points: Object.fromEntries(pairs(WEEK_POINTS)),
};

const CODE = /^\d{5,6}$/;
/** 気象庁の week_area05.json と week_area.json を検査して読み込む。形が違えば null。 */
export function parseWeekDefs(w05: unknown, wa: unknown): WeekDefs | null {
  if (!w05 || !wa || typeof w05 !== "object" || typeof wa !== "object") return null;
  const candidates: WeekDefs["candidates"] = {};
  for (const [k, v] of Object.entries(w05)) {
    if (CODE.test(k) && Array.isArray(v) && v.every((x) => typeof x === "string" && CODE.test(x))) candidates[k] = v;
  }
  const points: WeekDefs["points"] = {};
  for (const list of Object.values(wa)) {
    if (!Array.isArray(list)) continue;
    for (const x of list as Array<{ week?: unknown; amedas?: unknown }>) {
      if (typeof x?.week === "string" && typeof x.amedas === "string" && CODE.test(x.week) && CODE.test(x.amedas)) points[x.week] = x.amedas;
    }
  }
  return Object.keys(candidates).length >= 100 && Object.keys(points).length >= 50 ? { candidates, points } : null;
}
