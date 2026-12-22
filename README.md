# 予報どけい（仮称）

時刻と気象庁の天気予報を表示し続ける、静的なWebアプリ（PWA）です。

## GitHub Pagesで公開する

1. このフォルダの中身を、GitHubのリポジトリの `main` ブランチに登録します。
2. リポジトリの **Settings** → **Pages** を開き、**Source** で **GitHub Actions** を選びます。
3. **Actions** タブで `Test and deploy` を実行します（以後は `main` の更新時に自動で実行されます）。
4. `https://ユーザー名.github.io/リポジトリ名/` を開きます。

テストに失敗した場合は公開されず、前の版がそのまま残ります。
確認用のため、検索避け（noindex）を設定しています。正式公開時は `vite.config.ts` の `robots` の行を削除してください。

Cloudflare Pagesなど、HTTPSで配信できるほかの場所でも、`dist/` の中身を置けば動作します。`public/_headers` はCloudflare Pages用の設定で、GitHub Pagesでは使われません。

## 開発

Node.js 22.18以降が必要です。

```bash
npm ci
npm run dev        # 開発用サーバ
npm test           # 単体テスト
npm run build      # dist/ に出力
npm run test:e2e   # 画面テスト（build後。Chromeの場所は環境変数 CHROME で指定）
```

配色や寸法は `design/tokens.json` で変更し、`npm run tokens` で反映します。

## 接続先

| 接続先 | 用途 |
| --- | --- |
| www.jma.go.jp | 天気予報、週間予報区の定義 |
| 公開先の自サイト | 時刻の同期（GitHub Pagesは `Date` ヘッダー、Cloudflare Pagesは `/cdn-cgi/trace`） |
| cloudflare.com | 時刻の同期の予備 |

時刻の取得方法と検討の経緯は [docs/time-sync.md](docs/time-sync.md) にあります。

## 注意

- 予報は気象庁ホームページのデータを加工して表示しています。公式のAPIではなく、形式が予告なく変わる可能性があります。
- 防災の判断には、気象庁の最新の発表を確認してください。
- GitHub Pagesは、オンライン事業や商用サービスの運営を主な目的とするサイトには使えません。
- ライセンスは未設定です。ほかの人に利用を許可する場合は、`LICENSE` を追加してください。

## 構成

| 場所 | 内容 |
| --- | --- |
| `src/core` | 画面に依存しない処理 |
| `src/ui` | 数字、天気マーク、画面の部品とCSS |
| `src/platform` | ブラウザの機能、データの取得 |
| `design` | 配色・寸法の設定、部品の仕様 |
| `test` | 単体テスト、画面テスト、保存済みの実データ |

天気コードの意味は https://github.com/ciscorn/jma-weather-images （CC0）と照合しました。
