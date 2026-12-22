// 気温の読み取り。5時・11時・17時・臨時の各発表に同じ規則を使う。

export interface DayTemps {
  min: number | null;
  max: number | null;
}
export type TempsByDate = Record<string, DayTemps>;

const jst = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

export function jstParts(iso: string | number): { date: string; hour: number } {
  const [date = "", hour = ""] = jst.format(new Date(iso)).split(" ");
  return { date, hour: Number(hour) };
}

function toNumber(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * 00時の値は最低気温、09時の値は最高気温。
 * 対象日が始まった後の発表では、当日00時の欄に最高気温と同じ値が入るため捨てる。
 */
export function readTemps(
  reportDatetime: string,
  timeDefines: readonly string[],
  temps: readonly string[],
): TempsByDate {
  const reported = Date.parse(reportDatetime);
  const out: TempsByDate = {};
  timeDefines.forEach((t, i) => {
    const { date, hour } = jstParts(t);
    const day = (out[date] ??= { min: null, max: null });
    const value = toNumber(temps[i]);
    if (hour === 0 && reported < Date.parse(t)) day.min = value;
    if (hour === 9) day.max = value;
  });
  return out;
}

/** 新しい発表にない値だけを、保存済みの以前の発表から補う。 */
export function carryOver(current: TempsByDate, previous: TempsByDate, today: string): TempsByDate {
  const out: TempsByDate = {};
  for (const date of new Set([...Object.keys(previous), ...Object.keys(current)])) {
    if (date < today) continue;
    const c = current[date];
    const p = previous[date];
    out[date] = { min: c?.min ?? p?.min ?? null, max: c?.max ?? p?.max ?? null };
  }
  return out;
}
