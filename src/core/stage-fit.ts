// 時計の表示領域の計算。ノッチなどの安全領域を避け、比率を保って最大化する。

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StageFit {
  /** 90度回転して表示するか */
  rotated: boolean;
  /** 回転前の表示サイズ */
  width: number;
  height: number;
  /** 画面上の中心位置 */
  centerX: number;
  centerY: number;
}

export function fitStage(
  viewport: { width: number; height: number },
  insets: Insets,
  aspect: number,
  rotateInPortrait: boolean,
): StageFit {
  const w = Math.max(0, viewport.width - insets.left - insets.right);
  const h = Math.max(0, viewport.height - insets.top - insets.bottom);
  const rotated = rotateInPortrait && h > w && aspect > 1;
  const availW = rotated ? h : w;
  const availH = rotated ? w : h;
  const width = Math.min(availW, availH * aspect);
  return {
    rotated,
    width,
    height: width / aspect,
    centerX: insets.left + w / 2,
    centerY: insets.top + h / 2,
  };
}

export type FullscreenPath = "installed" | "element-fullscreen" | "add-to-home-screen";

/** 全画面にする方法を機能の有無で決める。機種名の判定には頼らない。 */
export function chooseFullscreenPath(env: {
  standalone: boolean;
  elementFullscreen: boolean;
}): FullscreenPath {
  if (env.standalone) return "installed";
  return env.elementFullscreen ? "element-fullscreen" : "add-to-home-screen";
}

/** ホーム画面アプリでは端末の保存値、通常のブラウザではURLを優先する。 */
export function pickConfig<T>(standalone: boolean, fromUrl: T | null, stored: T | null): T | null {
  return standalone ? (stored ?? fromUrl) : (fromUrl ?? stored);
}
