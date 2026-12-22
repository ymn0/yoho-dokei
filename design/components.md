# コンポーネント仕様

- 値は `tokens.json` を正とし、`node design/build-tokens.mjs` で `src/ui/tokens.css` を生成する。
- 部品は `src/ui/` にある。動作はアプリ本体で確認する。
- Tailwindは使わない構成のため、対応表は作成していない。CSS変数を直接参照する。

## デザインの考え方

| 項目 | 内容 |
| --- | --- |
| 時刻 | 直立した独自の7セグメント数字。画面内で最も大きく表示する |
| 予報 | 数字用の表示器を模さず、通常の文字で読みやすくする |
| 今日・明日・明後日 | 1日ごとにカードへまとめ、天気、気温、降水確率を近くに置く |
| 週間 | 気温の幅を共通の目盛りの帯で示し、日ごとの寒暖差を比べやすくする |
| 補助情報 | 予報の状態、時刻の同期状態、出典を最下段にまとめる |

## 配色

| ID | 名称 | 用途 |
| --- | --- | --- |
| `ai` | 藍 | 既定。紺の背景に生成りの数字 |
| `sumi` | 墨 | 黒背景。有機ELや暗い部屋向け |
| `kami` | 紙 | 明るい部屋向け |
| `tomoshibi` | 灯 | 寝室向け。青みを抑えた暖色 |
| `wakatake` | 若竹 | 明るい緑 |

役割名は5配色で共通。文字は4.5:1以上、天気マークと入力欄の枠は3:1以上とする。
消灯セグメント（`segment-off`）と区切り線（`border`）は情報を持たない装飾のため、検査の対象外とする。

## 画面の基準

`--u` は表示領域の幅の1/100。`src/core/stage-fit.ts` の結果から設定し、時計画面の寸法はすべてこの単位で決める。

| レイアウト | 比率 | 時刻の高さ | 構成 |
| --- | --- | --- | --- |
| `wide54-weekly` | 5:4 | 22u | 時刻、3日間、週間（横並び） |
| `wide54-weekly-alt` | 5:4 | 22u | 時刻、左に3日間、右に週間の一覧 |
| `wide54-short` | 5:4 | 25u | 時刻、3日間を大きく表示 |
| `wide169-short` | 16:9 | 25u | 時刻、3日間 |
| `phone-landscape` | 844:390 | 21u | 時刻、3日間（余白を縮小） |

スマホ横長（幅844）の最小文字は約12.7px。設定画面は最大幅720px、文字は16pxを基本とする。

## 時計画面の部品

```
SegmentDigits  digits(text)
  variants  時刻（text色）、秒（accent色）
  states    点灯、消灯。先頭ゼロなしは空白（全消灯）
  a11y      図形は読み上げ対象外。時刻は <time> の文字で提供

Colon  colon(lit)
  states    点灯、消灯、常時点灯
  a11y      動きを減らす設定では常時点灯

ClockButton  時、コロン、時刻表記、秒、予報の状態、時刻の状態
  states    default、focus-visible（accentの枠）
  size      見た目より広く、最小44×44pxを押せる範囲とする
  a11y      <button>。操作内容をラベルに記載

WeatherMark  weatherMark(mark)
  variants  晴、曇、雨、雪、雨か雪
  join      のち: 矢印で並べる / 時々・一時: 副天気を小さくする
  states    値あり、なし
  a11y      図形は読み上げ対象外。「晴のち曇」などの文字を必ず添える

DayCard
  states    通常、降水確率が1日分のみ（明後日）、値なし（--）
  content   日付、天気、最高・最低気温、降水確率

RainBars  rainBars(values)
  states    0〜100%、時間帯の経過後（点線と --）
  variants  棒あり、数値のみ（横長と一覧のレイアウト）

WeekStrip
  variants  縦の帯、横の帯
  states    値あり、気温なし（帯を描かず --）

StatusLine
  予報      予報を取得済み / 前回の予報を表示中 / 予報の取得を停止中
  時刻      GitHubの時刻に同期 / Cloudflareの時刻に同期 / 端末の時計を表示中
  shape     正常は塗りの丸、注意は白抜きの丸、停止は四角。色だけに頼らない
  出典      出典：気象庁ホームページ（加工して作成）
```

同期先の名称は、実際に同期できた場合だけ表示する（`syncLabel`）。GitHubやCloudflareのロゴは使わない。

## 設定画面の部品

```
Select
  states    default、focus-visible、error（枠と説明文）、disabled
  size      高さ48px
  a11y      <label>、aria-invalid、aria-describedby
  use       都道府県で絞り込んでから地域を選ぶ

RadioCard
  states    default、checked（accentの枠と太字）、focus-visible
  a11y      <fieldset> と <legend>。矢印キーで移動

CheckRow
  states    on、off、focus-visible
  size      行全体を押せる範囲とする

Button
  variants  primary、secondary
  states    default、hover（下線）、active、focus-visible、disabled（破線）
  size      高さ48px

Note
  use       コピー完了などの通知
  a11y      role="status"
```

## 実装時の注意

- 毎秒の更新では、秒とコロンだけを差し替える。画面全体を作り直すと、フォーカスと押下中の操作が失われる。
- 90度回転した状態でも、押せる範囲が見た目と一致することを実機で確認する。
- 日本語フォントは端末ごとに異なるため、文字の幅に余裕を持たせる。
