// 予報の取得を制御する。時刻は外から渡し、timer を持たないため、スリープや時刻補正の影響を受けにくい。
import type { AreaPoint, FetchStatus } from "../types.ts";
import type { WeekDefs } from "./areas.ts";
import { FormatError, toSnapshot, type Snapshot } from "./forecast.ts";
import { JITTER_MS, MAX_FAILURES, MIN_INTERVAL_MS, expectedIssue, nextRegular, recheckDelay, retryDelay } from "./schedule.ts";

export interface ServiceDeps {
  now(): number;
  online(): boolean;
  random(): number;
  fetchForecast(fileCode: string): Promise<unknown>;
  weekDefs(): WeekDefs;
  load(): Snapshot | null;
  save(s: Snapshot): void;
  onChange(): void;
}

export class ForecastService {
  snapshot: Snapshot | null;
  status: FetchStatus = { kind: "loading" };
  failures = 0;
  nextAt = 0;
  private lastTry = -Infinity;
  private rechecks = 0;
  private running: Promise<void> | null = null;
  private readonly jitter: number;
  private readonly point: AreaPoint;
  private readonly d: ServiceDeps;

  constructor(point: AreaPoint, deps: ServiceDeps) {
    this.point = point;
    this.d = deps;
    this.jitter = Math.floor(deps.random() * JITTER_MS);
    const s = deps.load();
    this.snapshot = s && s.areaCode === point.areaCode && s.pointCode === point.pointCode ? s : null;
    if (this.snapshot && Date.parse(this.snapshot.shortReportedAt) >= expectedIssue(deps.now())) {
      this.status = { kind: "ok", fetchedAt: this.snapshot.fetchedAt };
      this.lastTry = this.snapshot.fetchedAt;
      this.nextAt = nextRegular(deps.now(), this.jitter);
    }
  }

  /** 定期的に呼ぶ。予定時刻を過ぎていれば取得する。 */
  tick(): Promise<void> | null {
    if (this.status.kind === "stopped") return null;
    if (!this.d.online()) {
      if (this.status.kind !== "offline") this.set({ kind: "offline", fetchedAt: this.snapshot?.fetchedAt ?? null });
      return null;
    }
    if (this.status.kind === "offline") this.nextAt = 0;
    return this.d.now() >= this.nextAt && this.d.now() - this.lastTry >= MIN_INTERVAL_MS ? this.run() : null;
  }

  /** 手動更新。直前に取得していれば何もしない。 */
  async refresh(): Promise<"done" | "too-soon" | "offline"> {
    if (this.running) { await this.running; return "done"; }
    if (!this.d.online()) return "offline";
    if (this.d.now() - this.lastTry < MIN_INTERVAL_MS) return "too-soon";
    if (this.status.kind === "stopped") this.failures = 0;
    await this.run();
    return "done";
  }

  private set(s: FetchStatus) {
    this.status = s;
    this.d.onChange();
  }

  private run(): Promise<void> {
    return (this.running ??= this.attempt().finally(() => { this.running = null; }));
  }

  private async attempt(): Promise<void> {
    this.lastTry = this.d.now();
    try {
      const json = await this.d.fetchForecast(this.point.fileCode);
      const now = this.d.now();
      const next = toSnapshot(json, this.point, this.d.weekDefs(), now, this.snapshot);
      // 配信の揺れで古い発表が返っても、表示を巻き戻さない
      if (!this.snapshot || Date.parse(next.shortReportedAt) >= Date.parse(this.snapshot.shortReportedAt)) {
        this.snapshot = next;
        this.d.save(next);
      }
      this.failures = 0;
      const delay = Date.parse(next.shortReportedAt) < expectedIssue(now) ? recheckDelay(this.rechecks) : null;
      this.rechecks = delay === null ? 0 : this.rechecks + 1;
      const regular = nextRegular(now, this.jitter);
      this.nextAt = delay === null ? regular : Math.min(now + delay, regular);
      this.set({ kind: "ok", fetchedAt: now });
    } catch (e) {
      const at = this.snapshot?.fetchedAt ?? null;
      if (!this.d.online()) return this.set({ kind: "offline", fetchedAt: at });
      this.failures++;
      this.nextAt = this.d.now() + retryDelay(this.failures);
      if (this.failures >= MAX_FAILURES) this.set({ kind: "stopped", fetchedAt: at, failures: this.failures });
      else if (e instanceof FormatError) this.set({ kind: "format-error", fetchedAt: at });
      else if (at !== null) this.set({ kind: "stale", fetchedAt: at, failures: this.failures });
      else this.set({ kind: "error", failures: this.failures });
    }
  }
}
