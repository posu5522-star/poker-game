# holdem-online

テキサスホールデム・トーナメント（最大36人・6人卓）のオンライン版プロジェクトです。
参加者はスマホのブラウザでURLを開くだけで遊べます（ログイン不要）。進行はサーバーが行います。

- 公開チェックリスト: `docs/DEPLOY-CHECKLIST.md`（最初にここを読んでください）
- 構成の説明: `docs/ARCHITECTURE.md`
- 残りの作業: `docs/ONLINE-TODO.md`
- 変更前の保存コピー: `backup/`（ゲーム本体 v32 と SHA-256）

## 動かす

```
node server/server.js          # または npm start
```

起動すると、進行役用のURL（`?admin=…` 付き）が表示されます。**他の人には教えないでください。**
視聴者に配るのは、`?admin=…` を除いたURLです。

インターネットに公開する手軽な方法（自分のパソコンで動かす場合）:
`cloudflared tunnel --url http://localhost:3000`

## スマホだけで置く

`npm run build:single` で `deploy/single-file/` に `server.js` と `package.json` を作ります
（すでに作成済みのものが入っています）。この2ファイルを GitHub にアップロードして、
Render などの「Node の Web サービス」で `node server.js` を開始コマンドにして置きます。
環境変数 `ADMIN_KEY` に長い合言葉を設定してください。

## 環境変数

`PORT`（既定 3000）／`ADMIN_KEY`（進行役の合言葉）／`DATA_DIR`（保存先、既定 `./data`）／`MAX_CLIENTS`（同時接続の上限、既定 400）／`MAX_PER_IP`（同じIPからの接続の上限、既定 60）。
`.env.example` は一覧の例です（このサーバーは .env を自動では読みません。置き場所の画面で環境変数として設定してください）。

## テスト

```
npm run test:engine     # 36人の大会を最後まで通す（CPU）
npm run test:vpip       # CPUの参加率・3ベット率
node test/tb.js         # タイムバンク（先に node tools/extract-engine.js）
node test/e2e.js        # ブラウザ2台の通し（サーバーを PORT=3111 ADMIN_KEY=testadmin で起動し、Playwright が必要）
node test/load36.js     # 36台同時接続の負荷試験（サーバーを PORT=3777 ADMIN_KEY=loadtest で起動）
node test/reconnect.js  # サーバー再起動からの再接続（Playwright が必要）
```

## ライセンス

未設定です（公開する場合は `LICENSE` を追加してください）。
