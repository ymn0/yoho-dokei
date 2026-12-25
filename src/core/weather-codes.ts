// 天気コードを「主・区切り・副」に変換する。
// コードの意味は公開されている一覧（CC0）と照合した。雷・霧・強弱は4区分に丸め、みぞれは「雨か雪」とする。
// https://github.com/ciscorn/jma-weather-images
import type { WeatherKind, WeatherMark } from "../types.ts";

// 記号: 晴 S / 曇 C / 雨 R / 雪 W / 雨か雪 M、のち > / 時々 ~ / 一時 -
const TABLE = `
S:100,123,124,130,131 S~C:101,132 S-R:102,108,120,121,122 S~R:103,140 S-W:104 S~W:105 S-M:106,160 S~M:107,170
S>C:110,111 S>R:112,113,114,119,125,126,127,128,129 S>W:115,116,117 S>M:118,181
C:200,209,231 C~S:201,223 C-R:202,208,220,221,222 C~R:203,240 C-W:204 C~W:205,250 C-M:206,260 C~M:207,270
C>S:210,211 C>R:212,213,214,219,224,225,226,227 C>W:215,216,217,228,229,230 C>M:218,281
R:300,306,307,308,328,350 R~S:301 R~C:302 R~W:303 M:304,340 R-W:309,322 R-M:329 R>S:311,320,323,324,325 R>C:313,321
R>W:314,315,326,327 M>S:316,361 M>C:317,371
W:400,405,406,407,425,450 W~S:401 W~C:402 W~R:403 W-R:409 W-M:427 W>S:411,420 W>C:413,421 W>R:414,422,423,424 W>M:426`;
const KIND: Record<string, WeatherKind> = { S: "clear", C: "cloudy", R: "rain", W: "snow", M: "mixed" };
const JOIN = { ">": "then", "~": "sometimes", "-": "briefly" } as const;

const MARKS = new Map<string, WeatherMark>();
for (const entry of TABLE.trim().split(/\s+/)) {
  const [sign = "", codes = ""] = entry.split(":");
  const main = KIND[sign[0]!]!;
  const mark: WeatherMark = sign.length === 1 ? { main } : { main, join: JOIN[sign[1] as keyof typeof JOIN], sub: KIND[sign[2]!]! };
  for (const c of codes.split(",")) MARKS.set(c, mark);
}
const FALLBACK: Record<string, WeatherKind> = { "1": "clear", "2": "cloudy", "3": "rain", "4": "snow" };

export const isKnownCode = (code: string): boolean => MARKS.has(code);
/** 未知のコードは百の位から主天気だけを出す。 */
export function markOf(code: string | undefined): WeatherMark | null {
  if (!code) return null;
  const main = FALLBACK[code[0]!];
  return MARKS.get(code) ?? (/^\d{3}$/.test(code) && main ? { main } : null);
}
