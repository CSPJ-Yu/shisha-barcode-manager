# OakBar フレーバー在庫

シーシャフレーバーと備品の在庫を、iPhone のブラウザで管理するアプリです。
Cloudflare Workers で動き、在庫データは Cloudflare D1 に保存します。公開先は `https://sfdb.cs-pj.com` です。

- `pages/` 画面 (index.html と app.js)。バーコードは写真から ZXing で読み取ります
- `src/worker.js` API (`/api/items`、`/api/logs`)
- `migrations/` D1 のテーブル定義
- `data/seed-data.json` claude.ai 版から移した在庫と履歴 (2026-12-08 時点)
- `scripts/make-seed.py` 上のデータから D1 に入れる SQL を作るスクリプト

ログインやパスワードはありません。URL を知っている人は誰でも在庫を見て変更できます。

## 最初のセットアップ (Mac)

```sh
npm install
npx wrangler login                      # ブラウザで Cloudflare にログイン
npx wrangler d1 create shisha-stock     # 表示された database_id を wrangler.jsonc に書く
npm run db:migrate                      # テーブルを作る
npm run db:seed                         # 今の在庫と履歴を入れる (既存のデータは消えます)
npm run deploy                          # 公開。sfdb.cs-pj.com も自動で接続されます
```

`sfdb.cs-pj.com` を接続するには、`cs-pj.com` が同じ Cloudflare アカウントで管理されている必要があります。

## 更新するとき

```sh
npm run deploy
```

## ローカルで試す

```sh
npx wrangler d1 migrations apply shisha-stock --local
npm run dev
```

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/items` | 在庫一覧 |
| GET | `/api/logs?limit=50` | 入出庫の履歴 (新しい順) |
| POST | `/api/items` | 新規登録 `{jan, brand, name, stock, type}` |
| POST | `/api/items/:id/move` | 使用・入荷 `{kind: "in" \| "out", qty}` |
| POST | `/api/items/:id/edit` | 在庫数の修正・種類変更・JAN 紐付け `{stock?, type?, jan?}` |

`type` は `1` (ニコチンあり)、`0` (ノンニコチン)、`dark` (ダークリーフ)、`sup` (備品) のどれかです。
