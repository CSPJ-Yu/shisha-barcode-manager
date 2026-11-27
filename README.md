# バーコード読み取りの動作確認

カメラ読み取りには **Scandit Web SDK 8.7.2** と Barcode Capture を利用できる Web 用ライセンスキーが必要です。

1. [Scandit のアカウント](https://ssl.scandit.com/dashboard)で Web SDK のキーを取得します。ドメイン制限付きのキーでは、試す Worker のホスト名を許可してください。
2. Cloudflare Workers の Settings → Variables and Secrets で `SCANDIT_LICENSE_KEY` にそのキーを設定します。ローカルの Wrangler では `.dev.vars` で同じ変数を設定できます。Web SDK がブラウザで使用するキーのため、カメラ起動時に同一オリジンの `GET /api/scandit-license` からブラウザへ渡します。

## iPhone での確認

1. iPhone Safari で画面の HTTPS URL を開き、「カメラを起動」を押してカメラへのアクセスを許可します。
2. EAN-13、EAN-8、UPC-A、UPC-E を横向きにし、左右の白い余白も含めて画面中央の線に合わせます。読み取り後にカメラが停止し、番号と規格が表示されます。
3. 「再読み取り」を押して、別のバーコードを読み取ります。「手動入力」では 8〜14 桁の番号を表示でき、規格は「未判定（手動入力）」と表示されます。

SDK と WebAssembly は jsDelivr から読み込みます。読み取りの確認には GAS や Google Sheets の設定は不要です。ライセンス未設定でも手動入力を利用できます。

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
