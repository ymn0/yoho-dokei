// 設定画面
import "./ui/tokens.css";
import "./ui/settings.css";
import type { ClockConfig, LayoutId, ThemeId } from "./types.ts";
import { AREA_POINTS, PREFECTURES } from "./core/areas.ts";
import { DEFAULTS, HOURS, LAYOUTS, THEMES, parseConfig, toSearch } from "./core/config.ts";
import { linkManifest, setupUpdates, store } from "./platform/env.ts";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = $<HTMLFormElement>("form");
const pref = $<HTMLSelectElement>("#pref");
const area = $<HTMLSelectElement>("#area");
const url = $<HTMLInputElement>("#url");
const open = $<HTMLAnchorElement>("#open");
const message = $("#message");

const LAYOUT_TEXT: Record<LayoutId, string> = {
  "wide54-weekly": "3日間と週間（5:4）", "wide54-weekly-alt": "3日間と週間の一覧（5:4）", "wide54-short": "3日間を大きく（5:4）",
  "wide169-short": "3日間（16:9）", "phone-landscape": "3日間（スマホ横向き）",
};
const THEME_TEXT: Record<ThemeId, string> = { ai: "藍", sumi: "墨", kami: "紙", tomoshibi: "灯（寝室向け）", wakatake: "若竹" };
const HOUR_TEXT = { h24: "24時間（13:05、0:05）", "h12-noon12": "12時間（正午は12:00）", "h12-noon0": "12時間（正午は0:00）" };
const box = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1"/>`;
const three = (y: number, h: number) => [4, 18, 32].map((x) => box(x, y, 12, h)).join("");
const SHAPE: Record<LayoutId, string> = {
  "wide54-weekly": box(4, 4, 40, 11) + three(17, 8) + box(4, 27, 40, 7),
  "wide54-weekly-alt": box(4, 4, 40, 11) + [17, 23, 29].map((y) => box(4, y, 18, 5)).join("") + box(24, 17, 20, 17),
  "wide54-short": box(4, 4, 40, 13) + three(19, 15),
  "wide169-short": box(4, 9, 40, 11) + three(22, 7),
  "phone-landscape": box(4, 11, 40, 9) + three(22, 5),
};
const FRAME: Record<LayoutId, [number, number]> = {
  "wide54-weekly": [1, 36], "wide54-weekly-alt": [1, 36], "wide54-short": [1, 36], "wide169-short": [6, 26], "phone-landscape": [8, 22],
};
const radio = (name: string, value: string, body: string) =>
  `<label class="opt"><input type="radio" name="${name}" value="${value}">${body}</label>`;
$("#layouts").innerHTML = LAYOUTS.map((l) => radio("layout", l,
  `<svg class="shape" viewBox="0 0 48 38" aria-hidden="true"><rect class="frame" x="1" y="${FRAME[l][0]}" width="46" height="${FRAME[l][1]}" rx="2"/>${SHAPE[l]}</svg>${LAYOUT_TEXT[l]}`)).join("");
$("#themes").innerHTML = THEMES.map((t) => radio("theme", t,
  `<span class="sw" data-theme="${t}" style="background:var(--c-bg);color:var(--c-text)" aria-hidden="true">12</span>${THEME_TEXT[t]}`)).join("");
$("#hours").innerHTML = HOURS.map((h) => radio("hourFormat", h, HOUR_TEXT[h])).join("");

const option = (value: string, text: string) => new Option(text, value);
pref.append(...PREFECTURES.map((p) => option(p, p)));
function fillAreas() {
  const list = AREA_POINTS.filter((a) => a.prefecture === pref.value);
  area.replaceChildren(option("", pref.value ? "選択してください" : "先に都道府県を選んでください"),
    ...list.map((a) => option(`${a.areaCode}/${a.pointCode}`, a.areaName === a.prefecture ? a.pointName : `${a.areaName}（${a.pointName}）`)));
  area.disabled = !pref.value;
  if (list.length === 1) area.selectedIndex = 1;
}

const FLAGS = ["colonBlink", "leadingZero", "rotate", "debug"] as const;
const field = (name: string) => form.elements.namedItem(name);
function read(): ClockConfig | null {
  const [areaCode = "", pointCode = ""] = area.value.split("/");
  if (!pointCode) return null;
  const v = (n: string) => (field(n) as RadioNodeList).value;
  const flags = Object.fromEntries(FLAGS.map((f) => [f, (field(f) as HTMLInputElement).checked])) as Pick<ClockConfig, (typeof FLAGS)[number]>;
  return { version: 1, areaCode, pointCode, layout: v("layout") as LayoutId, theme: v("theme") as ThemeId, hourFormat: v("hourFormat") as ClockConfig["hourFormat"], ...flags };
}
function update() {
  document.documentElement.dataset["theme"] = (field("theme") as RadioNodeList).value;
  const c = read();
  const link = c ? new URL(`clock/${toSearch(c)}`, document.baseURI).href : "";
  if (c) store.set("config", toSearch(c));
  url.value = link;
  $("#result").hidden = !c;
  $("#need-area").hidden = !!c;
  if (link) open.href = link;
  message.textContent = "";
}

const saved = parseConfig(store.get("config") ?? "");
const init = saved ?? DEFAULTS;
if (saved) pref.value = AREA_POINTS.find((a) => a.pointCode === saved.pointCode)?.prefecture ?? "";
fillAreas();
if (saved) area.value = `${saved.areaCode}/${saved.pointCode}`;
for (const n of ["layout", "theme", "hourFormat"] as const) (field(n) as RadioNodeList).value = init[n];
for (const f of FLAGS) (field(f) as HTMLInputElement).checked = init[f];
if (new URLSearchParams(location.search).has("from")) $("#from-clock").hidden = !!saved;
update();

pref.addEventListener("change", fillAreas);
form.addEventListener("change", update);
form.addEventListener("submit", (e) => e.preventDefault());
$("#copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(url.value);
    message.textContent = "URLをコピーしました。";
  } catch {
    url.focus();
    url.select();
    message.textContent = "自動でコピーできませんでした。選択されたURLをコピーしてください。";
  }
});
const share = $<HTMLButtonElement>("#share");
share.hidden = typeof navigator.share !== "function";
share.addEventListener("click", () => void navigator.share({ title: "予報どけい", url: url.value }).catch(() => {}));

linkManifest("manifest.webmanifest");
const applyUpdate = setupUpdates("sw.js");
setTimeout(() => applyUpdate(-1), 3000);
