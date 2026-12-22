// tokens.json を正として src/ui/tokens.css を生成する。使い方: node design/build-tokens.mjs
import { readFileSync, writeFileSync } from "node:fs";
const dir = new URL("./", import.meta.url);
const t = JSON.parse(readFileSync(new URL("tokens.json", dir), "utf8"));
const vars = (o, p) => Object.entries(o).map(([k, v]) => `  --${p}${k}: ${v};`).join("\n");
const themes = Object.entries(t.color).map(([id, c], i) =>
  `${i === 0 ? ":root,\n" : ""}[data-theme="${id}"] {\n  color-scheme: ${t.scheme[id]};\n${vars(c, "c-")}\n}`);
const type = Object.entries(t.type).map(([k, v]) => `  --t-${k}: ${v.weight} ${v.size / 16}rem/${v.line / v.size} var(--font);`).join("\n");
const clock = vars(Object.fromEntries(Object.entries(t.clockType).map(([k, v]) => [k, `calc(var(--u) * ${v})`])), "k-");
writeFileSync(new URL("../src/ui/tokens.css", dir), `/* 自動生成。直接編集せず tokens.json を変更する。 */
${themes.join("\n")}
:root {
  --font: ${t.font.sans};
${type}
${t.space.map((v, i) => `  --s-${i}: ${v / 16}rem;`).join("\n")}
${vars(Object.fromEntries(Object.entries(t.radius).map(([k, v]) => [k, `${v}px`])), "r-")}
${vars(t.motion, "m-")}
}
/* 時計画面の単位。--u は表示領域の幅の1/100 */
.stage {
${clock}
}
`);
