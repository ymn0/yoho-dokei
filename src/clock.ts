// 時計画面
import "./ui/tokens.css";
import "./ui/clock.css";
import type { ClockConfig, FetchStatus } from "./types.ts";
import { areaLabel, findPoint } from "./core/areas.ts";
import { HOURS, THEMES, parseConfig, toSearch } from "./core/config.ts";
import { ForecastService } from "./core/forecast-service.ts";
import { viewForecast, type Snapshot } from "./core/forecast.ts";
import { jstParts } from "./core/jma-temps.ts";
import { OLD_AFTER_MS } from "./core/schedule.ts";
import { chooseFullscreenPath, fitStage, pickConfig } from "./core/stage-fit.ts";
import { SyncedClock, defaultSources, delayToNextHalfSecond, measureFirst, type SyncResult } from "./core/time-sync.ts";
import { ScreenAwake, isHandheld, isStandalone, linkManifest, setupUpdates, store } from "./platform/env.ts";
import { WeekDefsStore, fetchForecast } from "./platform/jma-api.ts";
import { ASPECT, clockHtml, issuedAt, timeParts, type Tone } from "./ui/clock.ts";
import { colon, digits } from "./ui/segments.ts";

const HOUR = 3_600_000;
const found = pickConfig(isStandalone(), parseConfig(location.search), parseConfig(store.get("config") ?? ""));
if (found) start(found);
else location.replace("../?from=clock");

function start(config: ClockConfig) {
  linkManifest("../manifest.webmanifest");
  const point = findPoint(config.areaCode, config.pointCode)!;
  const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const [rig, stage, bar, debug, insets] = [$(".rig"), $(".stage"), $(".bar"), $(".debug"), $(".insets")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // ---- 時刻
  const clock = new SyncedClock();
  let lastSync: SyncResult | null = null;
  let syncedAt = Date.now();
  let syncing = false;
  async function sync(discard = false) {
    if (syncing) return;
    syncing = true;
    syncedAt = Date.now();
    if (discard) clock.reset();
    const r = navigator.onLine ? await measureFirst(defaultSources()) : null;
    if (r) { lastSync = r; clock.apply(r); }
    syncing = false;
    render();
  }

  // ---- 予報
  const defs = new WeekDefsStore();
  const service = new ForecastService(point, {
    now: () => clock.now(), online: () => navigator.onLine, random: Math.random, weekDefs: () => defs.current,
    fetchForecast: async (code) => { void defs.update(clock.now()); return fetchForecast(code); },
    load: () => { const s = store.json<Snapshot>("forecast"); return s?.v === 2 ? s : null; },
    save: (s) => store.set("forecast", JSON.stringify(s)),
    onChange: () => render(),
  });

  let notice = "";
  let noticeTimer = 0;
  function say(text: string) {
    notice = text;
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { notice = ""; render(); }, 3000);
    render();
  }
  function status(s: FetchStatus): { label: string; tone: Tone } {
    const snap = service.snapshot;
    const issued = snap ? `　${issuedAt(snap.shortReportedAt)}` : "";
    if (notice) return { label: notice, tone: s.kind === "stopped" ? "stopped" : "stale" };
    if (s.kind === "stopped") return { label: "取得を停止中（押すと再開）", tone: "stopped" };
    if (s.kind === "loading" || (s.kind === "error" && s.failures === 0)) return { label: snap ? `予報を更新中${issued}` : "予報を取得中", tone: "stale" };
    if (s.kind === "offline") return { label: `オフライン${issued}`, tone: "stale" };
    if (!snap) return { label: s.kind === "format-error" ? "予報を読み取れません" : "予報を取得できません", tone: "stopped" };
    if (clock.now() - Date.parse(snap.shortReportedAt) > OLD_AFTER_MS) return { label: `古い予報です${issued}`, tone: "stopped" };
    return s.kind === "ok" ? { label: `予報を取得済み${issued}`, tone: "ok" } : { label: `前回の予報を表示中${issued}`, tone: "stale" };
  }

  // ---- 描画
  const awake = new ScreenAwake();
  let shift = 0;
  function layout() {
    const cs = getComputedStyle(insets);
    const px = (k: "paddingTop" | "paddingRight" | "paddingBottom" | "paddingLeft") => parseFloat(cs[k]) || 0;
    const fit = fitStage({ width: innerWidth, height: innerHeight },
      { top: px("paddingTop"), right: px("paddingRight"), bottom: px("paddingBottom"), left: px("paddingLeft") }, ASPECT[config.layout], config.rotate && isHandheld());
    stage.style.setProperty("--u", `${fit.width / 100}px`);
    // 焼き付きを減らすため、1分ごとに数pxの範囲で動かす
    const dx = [0, 2, 2, 0, -2, -2][shift % 6]!;
    const dy = [-2, -1, 1, 2, 1, -1][shift % 6]!;
    rig.style.left = `${fit.centerX + dx}px`;
    rig.style.top = `${fit.centerY + dy}px`;
    rig.style.transform = `translate(-50%, -50%)${fit.rotated ? " rotate(90deg)" : ""}`;
  }
  const colonLit = (d: Date) => !config.colonBlink || calm.matches || d.getMilliseconds() < 500;
  function render() {
    const act = (document.activeElement as HTMLElement | null)?.dataset?.["act"];
    const now = new Date(clock.now());
    document.documentElement.dataset["theme"] = config.theme;
    stage.dataset["layout"] = config.layout;
    stage.innerHTML = clockHtml({
      config: calm.matches ? { ...config, colonBlink: false } : config, now,
      forecast: viewForecast(service.snapshot, now.getTime()), areaLabel: areaLabel(point), provider: clock.provider, status: status(service.status),
    });
    $<HTMLMetaElement>('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--c-bg").trim();
    if (act) stage.querySelector<HTMLElement>(`[data-act="${act}"]`)?.focus();
    debug.hidden = !config.debug;
    if (config.debug) {
      const f = service.snapshot;
      const hm = (t: number) => (Number.isFinite(t) && t > 0 ? new Date(t).toLocaleTimeString("ja-JP") : "--");
      debug.textContent = [
        `予報 ${service.status.kind} 失敗${service.failures} 取得${hm(f?.fetchedAt ?? 0)} 次回${hm(service.nextAt)}`,
        `時刻 ${lastSync ? `差${Math.round(lastSync.offsetMs)}ms ±${Math.ceil(lastSync.uncertaintyMs)}ms ${lastSync.source}` : "未同期"}`,
        `画面 ${innerWidth}×${innerHeight} 消灯防止 ${awake.state}${f?.unknownCodes.length ? ` 未知の天気 ${f.unknownCodes.join()}` : ""}`,
      ].join(" / ");
    }
    layout();
  }

  let shownMinute = -1;
  let lastWall = Date.now();
  const applyUpdate = setupUpdates("../sw.js");
  function tick() {
    const wall = Date.now();
    // 0.5秒ごとの処理が大きく空いたら、スリープからの復帰とみなす
    if (Math.abs(wall - lastWall) > 30_000) void sync(true);
    else if (wall - syncedAt > HOUR) void sync();
    lastWall = wall;
    void service.tick();
    const now = new Date(clock.now());
    const minute = Math.floor(now.getTime() / 60_000);
    if (minute !== shownMinute) {
      shownMinute = minute;
      shift++;
      applyUpdate(jstParts(now.getTime()).hour);
      render();
    } else {
      const sec = stage.querySelector(".sec");
      const col = stage.querySelector(".colon");
      if (sec) sec.innerHTML = digits(timeParts(now, config).second);
      if (col) col.innerHTML = colon(colonLit(now));
    }
    setTimeout(tick, delayToNextHalfSecond(clock.now()) + 1);
  }

  // ---- 操作
  function persist() {
    const search = toSearch(config);
    store.set("config", search);
    history.replaceState(null, "", search);
    $<HTMLAnchorElement>(".bar a").href = "../";
  }
  const next = <T>(list: readonly T[], v: T): T => list[(list.indexOf(v) + 1) % list.length]!;
  stage.addEventListener("click", (e) => {
    switch ((e.target as Element).closest<HTMLElement>("[data-act]")?.dataset["act"]) {
      case "zero": config.leadingZero = !config.leadingZero; break;
      case "blink": config.colonBlink = !config.colonBlink; break;
      case "hour": config.hourFormat = next(HOURS, config.hourFormat); break;
      case "theme": config.theme = next(THEMES, config.theme); break;
      case "refresh":
        void service.refresh().then((r) => { if (r === "too-soon") say("1分以内に取得済みです"); if (r === "offline") say("オフラインです"); });
        return;
      case "sync": void sync(); return;
      default: return;
    }
    persist();
    render();
  });

  const path = chooseFullscreenPath({ standalone: isStandalone(), elementFullscreen: document.fullscreenEnabled === true });
  const full = $<HTMLButtonElement>(".bar button");
  full.hidden = path !== "element-fullscreen";
  $(".bar span").hidden = path !== "add-to-home-screen";
  full.addEventListener("click", () => {
    void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => say("全画面にできませんでした"));
  });
  document.addEventListener("fullscreenchange", () => { full.textContent = document.fullscreenElement ? "全画面を終了" : "全画面"; layout(); });
  let barTimer = 0;
  const showBar = () => {
    bar.classList.add("open");
    clearTimeout(barTimer);
    barTimer = window.setTimeout(() => bar.classList.remove("open"), 4000);
  };
  for (const ev of ["pointermove", "pointerdown", "keydown"] as const) document.addEventListener(ev, showBar);
  document.addEventListener("pointerdown", () => void awake.keep());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void awake.keep();
    void sync(true);
    render();
  });
  addEventListener("online", () => { void sync(); void service.tick(); });
  addEventListener("offline", () => void service.tick());
  for (const ev of ["resize", "orientationchange", "pageshow"] as const) addEventListener(ev, () => { layout(); setTimeout(layout, 300); });

  persist();
  tick();
  void sync();
  void awake.keep();
}
