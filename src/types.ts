// アプリ全体で使うデータの型

export type LayoutId =
  | "wide54-weekly"
  | "wide54-weekly-alt"
  | "wide54-short"
  | "wide169-short"
  | "phone-landscape";

/** 藍・墨・紙・灯・若竹 */
export type ThemeId = "ai" | "sumi" | "kami" | "tomoshibi" | "wakatake";
export type HourFormat = "h24" | "h12-noon12" | "h12-noon0";

/** 時計の設定。URLを正とし、端末にも控えを保存する。 */
export interface ClockConfig {
  version: 1;
  /** 一次細分区域コード（例: 130010）。地点番号が変わった場合の復旧に使う */
  areaCode: string;
  /** 気温地点の番号（例: 44132） */
  pointCode: string;
  layout: LayoutId;
  theme: ThemeId;
  hourFormat: HourFormat;
  colonBlink: boolean;
  leadingZero: boolean;
  /** 縦向きのとき90度回転する */
  rotate: boolean;
  debug: boolean;
}

/** 地域一覧の1行。ビルド時に気象庁の定義ファイルから生成する。 */
export interface AreaPoint {
  prefecture: string;
  /** 予報の発表単位 */
  officeCode: string;
  /** 実際に取得するファイルのコード。通常は officeCode と同じ */
  fileCode: string;
  areaCode: string;
  areaName: string;
  pointCode: string;
  pointName: string;
}

export type WeatherKind = "clear" | "cloudy" | "rain" | "snow" | "mixed";
/** then = のち、sometimes = 時々、briefly = 一時 */
export type WeatherJoin = "then" | "sometimes" | "briefly";

export type WeatherMark =
  | { main: WeatherKind }
  | { main: WeatherKind; join: WeatherJoin; sub: WeatherKind };

/** null は画面で「--」と表示する。0 と区別すること。 */
export type Reading = number | null;

export interface ShortForecastDay {
  /** 日本時間の日付（YYYY-MM-DD） */
  date: string;
  weather: WeatherMark | null;
  /** 0-6、6-12、12-18、18-24時 */
  rainChance: readonly [Reading, Reading, Reading, Reading];
  /** 週間予報による1日を通した降水確率。時間帯別の値がない日に使う */
  dayRain: Reading;
  tempMin: Reading;
  tempMax: Reading;
}

export interface WeeklyForecastDay {
  date: string;
  weather: WeatherMark | null;
  /** 1日を通した降水確率 */
  rainChance: Reading;
  tempMin: Reading;
  tempMax: Reading;
}

export interface Forecast {
  areaCode: string;
  pointCode: string;
  /** ISO 8601、+09:00 */
  shortReportedAt: string;
  weeklyReportedAt: string;
  short: ShortForecastDay[];
  weekly: WeeklyForecastDay[];
}

export type FetchStatus =
  | { kind: "loading" }
  | { kind: "error"; failures: number }
  | { kind: "ok"; fetchedAt: number }
  | { kind: "stale"; fetchedAt: number; failures: number }
  | { kind: "offline"; fetchedAt: number | null }
  | { kind: "format-error"; fetchedAt: number | null }
  | { kind: "stopped"; fetchedAt: number | null; failures: number };
