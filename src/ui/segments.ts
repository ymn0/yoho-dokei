// 独自の7セグメント数字。直立、六角の画、消灯部分は薄く表示する。
const T = 11; // 画の太さ
const W = 58;
const H = 100;
const G = 1.6; // 画と画の隙間

const horizontal = (y: number): string => {
  const h = T / 2;
  const a = h + G;
  const b = W - h - G;
  return `M${a} ${y}L${a + h} ${y - h}H${b - h}L${b} ${y}L${b - h} ${y + h}H${a + h}Z`;
};
const vertical = (x: number, y0: number, y1: number): string => {
  const h = T / 2;
  const a = y0 + G;
  const b = y1 - G;
  return `M${x} ${a}L${x + h} ${a + h}V${b - h}L${x} ${b}L${x - h} ${b - h}V${a + h}Z`;
};
const t = T / 2;
const m = H / 2;
const SHAPES = {
  a: horizontal(t), b: vertical(W - t, t, m), c: vertical(W - t, m, H - t),
  d: horizontal(H - t), e: vertical(t, m, H - t), f: vertical(t, t, m), g: horizontal(m),
} as const;
type Segment = keyof typeof SHAPES;

const LIT: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc",
  "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", " ": "",
};

export function litSegments(char: string): string {
  const lit = LIT[char];
  if (lit === undefined) throw new Error(`segment: unsupported "${char}"`);
  return lit;
}

/** 文字列を数字の並びとして描く。読み上げは親要素のラベルに任せる。 */
export function digits(text: string): string {
  const step = W + 14;
  const glyphs = [...text].map((ch, i) => {
    const lit = litSegments(ch);
    const paths = (Object.keys(SHAPES) as Segment[])
      .map((s) => `<path class="${lit.includes(s) ? "on" : "off"}" d="${SHAPES[s]}"/>`)
      .join("");
    return `<g transform="translate(${i * step} 0)">${paths}</g>`;
  }).join("");
  return `<svg class="seg" viewBox="0 0 ${step * text.length - 14} ${H}" aria-hidden="true">${glyphs}</svg>`;
}

export function colon(lit: boolean): string {
  const c = lit ? "on" : "off";
  return `<svg class="seg" viewBox="0 0 14 ${H}" aria-hidden="true"><rect class="${c}" x="1" y="27" width="12" height="12" rx="2"/><rect class="${c}" x="1" y="61" width="12" height="12" rx="2"/></svg>`;
}
