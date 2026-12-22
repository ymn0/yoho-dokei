// 時計画面の組み立て。5つのレイアウトは同じ部品を使い、配置だけをCSSで変える。
import type { ClockConfig, Forecast, LayoutId } from "../types.ts";
import { syncLabel } from "../core/time-sync.ts";
import { colon, digits } from "./segments.ts";
import { rainBars, rainDay, rangeScale, reading, temps, weatherMark, weatherText } from "./weather.ts";

export const ASPECT: Record<LayoutId, number> = {
  "wide54-weekly": 100 / 80, "wide54-weekly-alt": 100 / 80, "wide54-short": 100 / 80,
  "wide169-short": 16 / 9, "phone-landscape": 844 / 390,
};
const DOW = "日月火水木金土";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** 日付だけの文字列をUTCとして曜日を求め、端末の地方時の影響を避ける */
const dow = (date: string) => DOW[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
const dayNo = (date: string) => Number(date.slice(8, 10));

export interface TimeParts { hour: string; minute: string; second: string; period: string }
export function timeParts(d: Date, c: Pick<ClockConfig, "hourFormat" | "leadingZero">): TimeParts {
  const h = d.getHours();
  let shown = h;
  if (c.hourFormat !== "h24") shown = h % 12 || (c.hourFormat === "h12-noon12" ? 12 : 0);
  return {
    hour: String(shown).padStart(2, c.leadingZero ? "0" : " "),
    minute: String(d.getMinutes()).padStart(2, "0"),
    second: String(d.getSeconds()).padStart(2, "0"),
    period: c.hourFormat === "h24" ? "24時制" : h < 12 ? "午前" : "午後",
  };
}

export type Tone = "ok" | "stale" | "stopped";
export interface ClockView {
  config: ClockConfig; now: Date; forecast: Forecast; areaLabel: string;
  provider: string | null; status: { label: string; tone: Tone };
}

/** 発表時刻は応答の文字列（+09:00）を日本時間としてそのまま読む */
export const issuedAt = (iso: string): string => (iso ? `${dayNo(iso)}日${Number(iso.slice(11, 13))}時発表` : "");

export function clockHtml(v: ClockView): string {
  const { config: c, forecast: f } = v;
  const t = timeParts(v.now, c);
  const lit = !c.colonBlink || v.now.getMilliseconds() < 500;
  const weekly = c.layout.includes("weekly");
  const names = ["今日", "明日", "明後日"];
  const days = f.short.map((d, i) => {
    const rain = i < 2 || d.rainChance.some((x) => x !== null) ? rainBars(d.rainChance) : rainDay(d.dayRain);
    return `<li class="day"><h3><b>${names[i]}</b> ${dayNo(d.date)}日（${dow(d.date)}）</h3><div class="sky">${weatherMark(d.weather)}<span>${weatherText(d.weather)}</span></div>${temps(d.tempMin, d.tempMax)}${rain}</li>`;
  }).join("");
  const y = rangeScale(f.weekly);
  const week = f.weekly.map((d) => {
    const has = d.tempMin !== null && d.tempMax !== null;
    const bar = has ? `<s style="--lo:${y(d.tempMin!).toFixed(3)};--hi:${y(d.tempMax!).toFixed(3)}"></s>` : "";
    return `<li><h3>${dayNo(d.date)}<small>${dow(d.date)}</small></h3>${weatherMark(d.weather)}<span class="sr">${weatherText(d.weather)}</span><span class="tmin"><span class="sr">最低</span>${reading(d.tempMin, "°")}</span><i class="range" aria-hidden="true">${bar}</i><span class="tmax"><span class="sr">最高</span>${reading(d.tempMax, "°")}</span></li>`;
  }).join("");
  return `<header><p class="date">${v.now.getMonth() + 1}月${v.now.getDate()}日<small>${DOW[v.now.getDay()]}曜日</small></p><p class="area">${esc(v.areaLabel)}</p></header>
<div class="time"><button data-act="zero" aria-label="先頭のゼロを切り替える">${digits(t.hour)}</button><button data-act="blink" class="colon" aria-label="コロンの点滅を切り替える">${colon(lit)}</button><span class="min">${digits(t.minute)}</span><span class="side"><button data-act="hour" aria-label="時刻の表記を切り替える">${t.period}</button><button data-act="theme" class="sec" aria-label="配色を切り替える">${digits(t.second)}</button></span><time class="sr">${c.hourFormat === "h24" ? "" : t.period}${t.hour.trim()}時${t.minute}分</time></div>
<ol class="days" aria-label="3日間の予報">${days}</ol>
${weekly ? `<ol class="week" aria-label="週間予報">${week}</ol>` : ""}
<footer><button data-act="refresh" class="st ${v.status.tone}">${esc(v.status.label)}</button><button data-act="sync" class="st ${v.provider ? "ok" : "stale"}">${syncLabel(v.provider)}</button><small>出典：気象庁ホームページ（加工して作成）</small></footer>`;
}
