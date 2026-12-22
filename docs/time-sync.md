# 時刻同期の設計

端末の時計のずれを、サーバの時刻との差で補正します。取得先は公開先に応じて、上から順に試します。

| 公開先 | 1番目 | 2番目 | 3番目 |
| --- | --- | --- | --- |
| `*.github.io` | 自サイトの `Date` ヘッダー | `cloudflare.com/cdn-cgi/trace` | 端末の時計 |
| その他（Cloudflare Pages、独自ドメインなど） | 自サイトの `/cdn-cgi/trace` | 自サイトの `Date` ヘッダー（GitHub Pagesの場合のみ） | `cloudflare.com/cdn-cgi/trace` |

どれも読めない場合は、直近の同期結果か端末の時計で動作を続けます。

## 計測方法

どちらも秒単位の値です。単純に読むと最大約1秒ずれるため、秒が切り替わる瞬間を狙って7〜9回読み、あり得る範囲を狭めます。
`Date` の読み取りは、自サイトへの `HEAD` リクエストで行います。古い応答を避けるため、`cache: "no-store"` と毎回変わるクエリ（`?_=時刻`）を付けます。GitHubのCDNはクエリを付けてもキャッシュから応答する場合がありますが、`Date` は応答した時点の時刻になることを確認しました。
同期は起動時、画面の再表示時、オンライン復帰時、1時間ごとに行います。

## 計測結果（2026-12-22、PC1台のブラウザ）

| 取得先 | 端末時計との差 | 推定誤差 | 所要時間 |
| --- | --- | --- | --- |
| GitHub Pagesの `Date`（既存サイト1件、3回） | 0.538〜0.543秒 | ±0.010〜0.012秒 | 1〜3.3秒 |
| `cloudflare.com`（同時に3回） | 0.537〜0.545秒 | ±0.013〜0.021秒 | 1.1〜4秒 |

## 検討して採用しなかった方法

| 方法 | 理由 |
| --- | --- |
| `github.com` の `x-ratelimit-reset` | 回数制限が解除される予定時刻で、現在時刻ではない。`api.github.com` では約22分先の値だった |
| `github.com` の `Date` | curlでは読めるが、ブラウザ内のアプリからは読めない（CORSにより `Failed to fetch`） |
| `api.github.com` | ログインなしでは60回が上限。1回の同期で7〜9回使うため足りない |
| NICTのHTTP/HTTPS時刻配信 | 2022年3月31日に終了 |
| 公開NTPへの直接接続 | ブラウザからはNTPの通信を行えない |

## 代替案: Akamaiの公開時刻サービス

ミリ秒単位で、1秒未満に同期できます。利用条件と稼働保証を確認できていないため、代替案としています。
使用する場合は利用条件を確認し、次の変更を行います。

1. `src/core/time-sync.ts` に取得先を追加し、`defaultSources` の先頭に加える。

```ts
export const akamaiSource = (): TimeSource => ({
  provider: "Akamai", name: "time.akamai.com",
  async read() {
    const res = await fetch("https://time.akamai.com/?iso&ms", { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(5000) });
    const from = Date.parse((await res.text()).trim());
    if (!res.ok || !Number.isFinite(from)) throw new Error("akamai: invalid response");
    return { from, to: from + 1 };
  },
});
```

2. `vite.config.ts` の `connect-src` に `https://time.akamai.com` を加える。
3. `index.html` と `README.md` の接続先の説明を書き換える。
