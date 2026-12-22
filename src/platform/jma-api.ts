import { BUNDLED_WEEK_DEFS, parseWeekDefs, type WeekDefs } from "../core/areas.ts";
import { store } from "./env.ts";

const BASE = "https://www.jma.go.jp/bosai/forecast/";
async function getJson(path: string): Promise<unknown> {
  const res = await fetch(BASE + path, { cache: "no-cache", credentials: "omit", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`jma: ${res.status}`);
  return res.json();
}
export const fetchForecast = (fileCode: string) => getJson(`data/forecast/${fileCode}.json`);

/** 週間予報区の定義。1日1回更新し、失敗時は保存版、なければ同梱版を使う。 */
export class WeekDefsStore {
  current: WeekDefs;
  private at: number;
  constructor() {
    const s = store.json<{ at: number; defs: WeekDefs }>("weekdefs");
    const usable = !!s?.defs?.candidates && !!s.defs.points && typeof s.at === "number";
    this.current = usable ? s.defs : BUNDLED_WEEK_DEFS;
    this.at = usable ? s.at : 0;
  }
  async update(now: number): Promise<void> {
    if (Math.abs(now - this.at) < 86_400_000) return;
    try {
      const defs = parseWeekDefs(await getJson("const/week_area05.json"), await getJson("const/week_area.json"));
      if (!defs) return;
      this.current = defs;
      this.at = now;
      store.set("weekdefs", JSON.stringify({ at: now, defs }));
    } catch { /* 次回の取得時に再試行 */ }
  }
}
