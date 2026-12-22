// 独自の天気マークと予報の部品。色だけに頼らず、形と文字でも区別する。
import type { Reading, WeatherKind, WeatherMark, WeeklyForecastDay } from "../types.ts";

export const KIND: Record<WeatherKind, string> = { clear: "晴", cloudy: "曇", rain: "雨", snow: "雪", mixed: "雨か雪" };
const JOIN = { then: "のち", sometimes: "時々", briefly: "一時" } as const;

const rays = Array.from({ length: 8 }, (_, i) =>
  `<path d="M24 4.5v5" transform="rotate(${i * 45} 24 24)"/>`).join("");
const cloud = (dy: number) =>
  `<path class="w-cloud" d="M14 ${35 + dy}a8 8 0 0 1-.6-16 11.5 11.5 0 0 1 22-1.2A8.7 8.7 0 0 1 34.500 ${35 + dy}Z"/>`;
const SHAPE: Record<WeatherKind, string> = {
  clear: `<g class="w-sun"><circle cx="24" cy="24" r="8.500"/>${rays}</g>`,
  cloudy: cloud(0),
  rain: `${cloud(-7)}<g class="w-rain"><path d="M16 34l-2.500 7M25 34l-2.500 7M34 34l-2.500 7"/></g>`,
  snow: `${cloud(-7)}<g class="w-snow"><circle cx="15" cy="37" r="2"/><circle cx="24" cy="41" r="2"/><circle cx="33" cy="37" r="2"/></g>`,
  mixed: `${cloud(-7)}<g class="w-rain"><path d="M18 34l-2.500 7"/></g><g class="w-snow"><circle cx="26" cy="40" r="2"/><circle cx="34" cy="36" r="2"/></g>`,
};

const icon = (k: WeatherKind, cls = "") => `<svg class="wi ${cls}" viewBox="0 0 48 48" aria-hidden="true">${SHAPE[k]}</svg>`;

export function weatherText(w: WeatherMark | null): string {
  if (!w) return "--";
  return "join" in w ? `${KIND[w.main]}${JOIN[w.join]}${KIND[w.sub]}` : KIND[w.main];
}

/** 「のち」は同じ大きさで並べ、「時々・一時」は副天気を小さくする。 */
export function weatherMark(w: WeatherMark | null): string {
  if (!w) return `<span class="wm"></span>`;
  if (!("join" in w)) return `<span class="wm">${icon(w.main)}</span>`;
  const then = w.join === "then";
  const arrow = then ? `<svg class="wa" viewBox="0 0 10 20" aria-hidden="true"><path d="M2 3l6 7-6 7"/></svg>` : "";
  return `<span class="wm">${icon(w.main)}${arrow}${icon(w.sub, then ? "" : "sub")}</span>`;
}

export const reading = (v: Reading, unit = ""): string => (v === null ? "--" : `${v}${unit}`);

const SLOTS = ["0-6", "6-12", "12-18", "18-24"] as const;
export function rainBars(values: readonly Reading[]): string {
  return `<ol class="rain" aria-label="降水確率">${values.map((v, i) =>
    `<li class="${v === null ? "none" : ""}"><b>${reading(v, "%")}</b><i aria-hidden="true"><s style="height:${v ?? 0}%"></s></i><span>${SLOTS[i]}</span></li>`).join("")}</ol>`;
}

/** 時間帯別の値がない日に、1日を通した降水確率を出す */
export const rainDay = (v: Reading): string =>
  `<p class="rain-day"><small>1日の降水確率</small><b>${reading(v, "%")}</b></p>`;

export function temps(min: Reading, max: Reading): string {
  return `<span class="temps"><span class="tmax"><small>最高</small>${reading(max, "°")}</span><span class="tmin"><small>最低</small>${reading(min, "°")}</span></span>`;
}

/** 週間の気温を共通の目盛りに置く。値がない日は帯を描かない。 */
export function rangeScale(days: readonly WeeklyForecastDay[]): (v: number) => number {
  const all = days.flatMap((d) => [d.tempMin, d.tempMax]).filter((v): v is number => v !== null);
  const lo = Math.min(...all);
  const span = Math.max(...all) - lo;
  return (v) => (span > 0 ? (v - lo) / span : 0.5);
}
