# バーコード読み取りの動作確認

1. iPhone Safari で画面の HTTPS URL を開き、「カメラを起動」を押してカメラへのアクセスを許可します。
2. EAN-13、EAN-8、UPC-A、UPC-E を枠内に映し、読み取り後にカメラが停止して番号と規格が表示されることを確認します。
3. 「再読み取り」を押して、別のバーコードを読み取ります。「手動入力」では 8〜14 桁の番号を表示でき、規格は「未判定（手動入力）」と表示されます。

読み取りの確認には GAS や Google Sheets の設定は不要です。html5-qrcode 2.3.8 は CDN から読み込みます。

## DB 連携を再開する場合

次の設定を行い、`pages/index.html` の `DATABASE_ENABLED` を `true`、`wrangler.jsonc` の同名の変数を文字列の `"true"` に切り替えます。

1. 既存の Google Sheets の ID を `Code.gs` の `SPREADSHEET_ID` に設定します。フレーバーDBとバーコードDBは既存のシートを使用します。
2. GAS のプロジェクト設定でスクリプト プロパティ `API_SHARED_SECRET` に長いランダム文字列を設定します。
3. GAS をウェブアプリとして公開する際は、実行ユーザーを自分、アクセス権を「全員」に設定し、`/exec` で終わる URL を控えます。GAS は POST API として使います。
4. Cloudflare Workers にリポジトリルートの `wrangler.jsonc` を使用し、`GAS_URL` と `API_SHARED_SECRET` を Secrets に設定します。後者は GAS の値と揃えます。移行中の既存設定では `GAS_SHARED_SECRET` も利用でき、両方ある場合は `API_SHARED_SECRET` が優先されます。
5. Cloudflare Access で Worker の公開ホスト全体を本人のメールアドレスだけに許可します。カスタムドメインを使う場合は、保護されていない `workers.dev` やプレビュー URL を無効化します。Worker 側の API にアクセスできる利用者は DB を閲覧・変更できます。
6. iPhone Safari で保護された Worker の HTTPS URL を開き、カメラを起動して権限を許可します。読み取りと手動検索を確認します。

## API

`POST /api/barcodes` に JSON を送ります。`action` は `list`、`lookup`、`register`、`systemCheck` のいずれかです。`lookup` と `register` では `barcode` を文字列で指定し、`register` では `flavorId` も指定します。

成功時は `{"ok":true,"data":...}`、失敗時は `{"ok":false,"error":"..."}` です。GAS のレスポンスは ContentService のリダイレクト先から Workers が取得します。画面のリクエストに共有シークレットは不要です。
