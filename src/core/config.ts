// 設定とURLの相互変換。不正な値は項目ごとに既定値へ戻す。
import type { ClockConfig, HourFormat, LayoutId, ThemeId } from "../types.ts";
import { findPoint } from "./areas.ts";

export const LAYOUTS = ["wide54-weekly", "wide54-weekly-alt", "wide54-short", "wide169-short", "phone-landscape"] as const satisfies readonly LayoutId[];
export const THEMES = ["ai", "sumi", "kami", "tomoshibi", "wakatake"] as const satisfies readonly ThemeId[];
export const HOURS = ["h24", "h12-noon12", "h12-noon0"] as const satisfies readonly HourFormat[];

export const DEFAULTS: Omit<ClockConfig, "areaCode" | "pointCode"> = {
  version: 1, layout: "wide54-weekly", theme: "ai", hourFormat: "h24", colonBlink: true, leadingZero: true, rotate: true, debug: false,
};
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);
const flag = (v: string | null, d: boolean) => (v === "1" ? true : v === "0" ? false : d);

/** 地域が有効なときだけ設定を返す。 */
export function parseConfig(search: string): ClockConfig | null {
  const q = new URLSearchParams(search);
  const p = findPoint(q.get("area") ?? "", q.get("point") ?? "");
  if (!p) return null;
  return {
    version: 1, areaCode: p.areaCode, pointCode: p.pointCode,
    layout: pick(LAYOUTS, q.get("layout"), DEFAULTS.layout), theme: pick(THEMES, q.get("theme"), DEFAULTS.theme),
    hourFormat: pick(HOURS, q.get("hour"), DEFAULTS.hourFormat),
    colonBlink: flag(q.get("blink"), DEFAULTS.colonBlink), leadingZero: flag(q.get("zero"), DEFAULTS.leadingZero),
    rotate: flag(q.get("rotate"), DEFAULTS.rotate), debug: flag(q.get("debug"), DEFAULTS.debug),
  };
}
export function toSearch(c: ClockConfig): string {
  const b = (v: boolean) => (v ? "1" : "0");
  return `?${new URLSearchParams({
    v: "1", area: c.areaCode, point: c.pointCode, layout: c.layout, theme: c.theme, hour: c.hourFormat,
    blink: b(c.colonBlink), zero: b(c.leadingZero), rotate: b(c.rotate), ...(c.debug ? { debug: "1" } : {}),
  })}`;
}
