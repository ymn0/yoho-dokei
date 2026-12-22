// 予報の取得時刻の計算。すべて日本時間で考える。日本には夏時間がない。
const HOUR = 3_600_000;
const JST = 9 * HOUR;
const DAY = 24 * HOUR;
export const MINUTE = 60_000;
export const JITTER_MS = 300_000;
export const MIN_INTERVAL_MS = 60_000;
export const MAX_FAILURES = 24;
export const OLD_AFTER_MS = DAY;

const FETCH_HOURS = [0, 5, 11, 17];
const ISSUE_HOURS = [5, 11, 17];
const dayStart = (now: number) => Math.floor((now + JST) / DAY) * DAY - JST;

/** 次の定期取得。端末ごとに jitter を変えて集中を避ける。 */
export function nextRegular(now: number, jitterMs: number): number {
  const start = dayStart(now);
  for (const base of [start, start + DAY]) {
    for (const h of FETCH_HOURS) {
      const t = base + h * HOUR + jitterMs;
      if (t > now) return t;
    }
  }
  return start + 2 * DAY;
}
/** いま発表されているはずの、最も新しい定時発表の時刻 */
export function expectedIssue(now: number): number {
  const start = dayStart(now);
  const past = ISSUE_HOURS.map((h) => start + h * HOUR).filter((t) => t <= now);
  return past.at(-1) ?? start - DAY + 17 * HOUR;
}
/** 発表が遅れているときの再確認。3回で打ち切り、次の定期取得を待つ。 */
export const recheckDelay = (tries: number): number | null => [5, 15, 30].map((m) => m * MINUTE)[tries] ?? null;
/** 失敗後の再試行 */
export const retryDelay = (failures: number): number => ([1, 5, 15][failures - 1] ?? 60) * MINUTE;
