// ブラウザの機能の差を吸収する。機種名では判定しない。
export const isStandalone = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches && !document.fullscreenElement;

/** 保存領域が使えない環境でも、URLの設定だけで動作を続ける。 */
export const store = {
  get(key: string): string | null { try { return localStorage.getItem(`yoho.${key}`); } catch { return null; } },
  set(key: string, value: string): void { try { localStorage.setItem(`yoho.${key}`, value); } catch { /* 保存できなくても続行 */ } },
  json<T>(key: string): T | null { try { return JSON.parse(this.get(key) ?? "null") as T | null; } catch { return null; } },
};

/**
 * Safari系では manifest を使わず、開いているURL（地域と表示設定つき）をホーム画面に残す。
 * それ以外のブラウザには、全画面と横向きを指定した manifest を渡す。
 */
export function linkManifest(href: string): void {
  if ("standalone" in navigator) return;
  const l = document.createElement("link");
  l.rel = "manifest";
  l.href = href;
  document.head.append(l);
}

/** 画面の自動消灯を防ぐ。画面を離れると解除されるため、戻るたびに取り直す。 */
export class ScreenAwake {
  state: "on" | "off" | "unsupported" = "wakeLock" in navigator ? "off" : "unsupported";
  private lock: WakeLockSentinel | null = null;
  async keep(): Promise<void> {
    if (this.state === "unsupported" || document.visibilityState !== "visible" || (this.lock && !this.lock.released)) return;
    try {
      this.lock = await navigator.wakeLock.request("screen");
      this.state = "on";
      this.lock.addEventListener("release", () => { this.state = "off"; });
    } catch { this.state = "off"; }
  }
}

/** アプリ本体の更新を1日1回確認する。適用は起動直後か午前3時台に限る。 */
export function setupUpdates(swUrl: string): (jstHour: number) => void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return () => {};
  let reg: ServiceWorkerRegistration | undefined;
  const hadController = !!navigator.serviceWorker.controller;
  const startedAt = Date.now();
  let checkedAt = Date.now();
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
  void navigator.serviceWorker.register(swUrl).then((r) => { reg = r; }).catch(() => {});
  return (jstHour) => {
    if (Date.now() - checkedAt > 86_400_000) { checkedAt = Date.now(); void reg?.update().catch(() => {}); }
    if (reg?.waiting && (jstHour === 3 || Date.now() - startedAt < 10_000)) reg.waiting.postMessage("activate");
  };
}
