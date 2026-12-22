// 時刻同期。サーバ時刻との差を推定し、表示時刻だけを補正する。
// 端末の時計そのものは変更しない（ブラウザからは変更できない）。

export interface Clocks {
  /** 端末の時計（ミリ秒） */
  wall(): number;
  /** 後戻りしない経過時間（ミリ秒） */
  mono(): number;
}

/** サーバ時刻は「from 以上 to 未満」の範囲で表す。秒単位の応答なら幅は1000になる。 */
export interface TimeRange {
  from: number;
  to: number;
}

export interface TimeSource {
  /** 画面に出す提供元の名前 */
  provider: string;
  /** 動作の詳細に出す取得先 */
  name: string;
  read(): Promise<TimeRange>;
}

export interface SyncResult {
  provider: string;
  source: string;
  /** サーバ時刻 - 端末時刻 */
  offsetMs: number;
  /** 推定誤差の上限（サーバ時計が正確な場合） */
  uncertaintyMs: number;
  reads: number;
}

export const browserClocks: Clocks = {
  wall: () => Date.now(),
  mono: () => performance.now(),
};
const sleepFor = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

/**
 * Cloudflareの /cdn-cgi/trace から「ts=」の値だけを読む。
 * 応答にはIPアドレスなども含まれるため、ほかの項目は取り出さない。
 */
export function parseTrace(text: string): TimeRange {
  const m = /^ts=(\d{10})(?:\.(\d{1,3}))?\d*\s*$/m.exec(text);
  if (!m) throw new Error("trace: ts not found");
  const sec = Number(m[1]) * 1000;
  const ms = Number((m[2] ?? "").padEnd(3, "0"));
  // 小数部が 000 のときは、秒に丸められているとみなす
  return ms === 0 ? { from: sec, to: sec + 1000 } : { from: sec + ms, to: sec + ms + 1 };
}

export function traceSource(name: string, url: string, timeoutMs = 5000): TimeSource {
  return {
    provider: "Cloudflare", name,
    async read() {
      const res = await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`trace: ${res.status}`);
      return parseTrace(await res.text());
    },
  };
}

/** HTTPの Date ヘッダー。秒単位の形式と決まっている。 */
export function parseDateHeader(value: string | null): TimeRange {
  const from = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(from)) throw new Error("date header: not found");
  return { from, to: from + 1000 };
}

/**
 * GitHub Pagesで公開しているとき、自サイトの応答の Date ヘッダーを読む。
 * github.com など別サイトのヘッダーは、ブラウザの制限（CORS）で読めない。
 */
export function githubPagesSource(url: string, timeoutMs = 5000): TimeSource {
  return {
    provider: "GitHub", name: "自サイトのDate",
    async read() {
      // クエリは、途中のプロキシが古い応答を返すのを防ぐため
      const res = await fetch(`${url}?_=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (!/github/i.test(res.headers.get("server") ?? "")) throw new Error("date header: not GitHub Pages");
      return parseDateHeader(res.headers.get("date"));
    },
  };
}

/** 公開先に応じて、先頭から順に読める取得先を使う。 */
export const defaultSources = (): TimeSource[] => {
  const trace = traceSource("cloudflare.com", "https://cloudflare.com/cdn-cgi/trace");
  const github = githubPagesSource(new URL("./", location.href).href);
  // github.io には /cdn-cgi/trace がないため、無駄な読み取りを省く
  return location.hostname.endsWith(".github.io") ? [github, trace] : [traceSource("自サイトのtrace", "/cdn-cgi/trace"), github, trace];
};

/**
 * 端末時計とのずれを、あり得る範囲を狭めながら求める。
 * 秒が切り替わる瞬間を狙って読むため、秒単位の応答でも1回ごとに範囲がほぼ半分になる。
 */
export async function measure(
  source: TimeSource, clocks: Clocks = browserClocks, sleep: (ms: number) => Promise<void> = sleepFor,
  maxReads = 14, targetWidthMs = 30,
): Promise<SyncResult | null> {
  const base = clocks.wall() - clocks.mono();
  const local = () => base + clocks.mono();
  let lo = -Infinity;
  let hi = Infinity;
  let trip = 50;
  let failures = 0;
  let reads = 0;
  while (reads < maxReads && !(hi - lo <= Math.max(targetWidthMs, trip * 1.5))) {
    if (hi - lo < Infinity) {
      const phase = (local() + trip / 2 + (lo + hi) / 2) % 1000;
      await sleep((1000 - phase) % 1000);
    }
    reads++;
    const sent = local();
    let r: TimeRange;
    try { r = await source.read(); } catch {
      // 最初から読めない取得先はすぐに諦め、途中の失敗は2回まで許す
      if (hi === Infinity || ++failures > 2) return null;
      continue;
    }
    const got = local();
    trip = (trip + (got - sent)) / 2;
    const low = r.from - got;
    const high = r.to - sent;
    // 応答したサーバの違いなどで矛盾したら、新しい結果からやり直す
    if (low > hi || high < lo) { lo = low; hi = high; } else { lo = Math.max(lo, low); hi = Math.min(hi, high); }
  }
  return hi - lo < Infinity ? { provider: source.provider, source: source.name, offsetMs: (lo + hi) / 2, uncertaintyMs: (hi - lo) / 2, reads } : null;
}

export async function measureFirst(sources: readonly TimeSource[]): Promise<SyncResult | null> {
  for (const s of sources) {
    const r = await measure(s);
    if (r) return r;
  }
  return null;
}

/**
 * 補正済みの時計。
 * 同期後は経過時間で進めるため、OSの時刻変更があっても表示が飛ばない。
 * スリープ中は経過時間が止まる環境があるため、復帰時に reset() して測り直す。
 */
export class SyncedClock {
  private base: { serverMs: number; monoMs: number; provider: string } | null = null;
  private readonly clocks: Clocks;
  constructor(clocks: Clocks = browserClocks) {
    this.clocks = clocks;
  }

  /** 同期中の提供元。未同期なら null */
  get provider(): string | null {
    return this.base?.provider ?? null;
  }

  now(): number {
    if (!this.base) return this.clocks.wall();
    return this.base.serverMs + (this.clocks.mono() - this.base.monoMs);
  }

  /**
   * 計測に成功したら補正する。
   * 通信が遅く、差が誤差に埋もれている場合だけは補正しない。
   */
  apply(r: SyncResult, trustedUncertaintyMs = 250): "synced" | "ignored" {
    if (r.uncertaintyMs > trustedUncertaintyMs && Math.abs(r.offsetMs) < r.uncertaintyMs) return "ignored";
    this.base = { serverMs: this.clocks.wall() + r.offsetMs, monoMs: this.clocks.mono(), provider: r.provider };
    return "synced";
  }

  reset(): void {
    this.base = null;
  }
}

/** 画面に出す同期状態。実際に同期できたときだけサービス名を出す。 */
export function syncLabel(provider: string | null): string {
  return provider ? `${provider}の時刻に同期` : "端末の時計を表示中";
}

/** 次の0.5秒の境目までの待ち時間 */
export function delayToNextHalfSecond(nowMs: number): number {
  return 500 - (((nowMs % 500) + 500) % 500);
}
