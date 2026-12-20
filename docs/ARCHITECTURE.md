# 構成の説明

## 全体像

```
 スマホ（ブラウザ） ──(1) ページ取得 GET /──────────▶ ┐
        ▲   │                                         │  server/server.js
        │   └─(2) 操作 POST /write, /cmd ───────────▶ │  ・データ置き場（メモリ＋ data/state.json）
        │                                              │  ・ゲーム進行役（src/game/index.html の
        └──(3) 更新の配信 SSE GET /events ◀─────────── ┘     スクリプトをそのまま実行）
```

- **ゲーム本体**は `src/game/index.html` の1ファイルです。ルール、進行、CPU、画面がすべて入っています。
  claude.ai のアーティファクトと同じファイルで、環境の違いは `client/shim.js` が吸収します。
- **サーバー**は、そのページのスクリプトを Node.js 上で「進行役」として動かします（画面描画は無効化）。
  ブラウザ側は、データの読み書きを `client/shim.js` 経由でサーバーに送ります。
- **データ**は、パスごとの文書（`game/tourney`、`tables/t1…`、`players/{id}`、`hands/{id}`、`actions/{id}`）です。
  - 誰でも読める: `game/*`、`tables/*`、`players/*`
  - 本人だけ読める: `hands/{自分のid}`（手札）
  - 誰も読めない（サーバーだけ）: `actions/*`
  - 書き込める: 本人の `players/{id}` と `actions/{id}` だけ（内容はサーバーが検査して整形）
- **通信**: 配信は SSE（gzip圧縮）。15秒ごとに `ping` を送り、ブラウザ側（`client/shim.js`）が40秒無通信で再接続する。
- **本人確認**は、ブラウザが作る「id＋秘密トークン」の組です（最初に使った組をサーバーが記憶）。
- **進行役の操作**（開始、設定、CPU、休憩など）は、`?admin=合言葉` 付きのURLで開いた人だけが `POST /cmd` で送れます。

## ファイル一覧

| パス | 役割 |
|---|---|
| `src/game/index.html` | ゲーム本体（画面・ルール・進行・CPU）。 |
| `client/shim.js` | ブラウザ側の通信部分（claude.ai の代わり）。 |
| `server/server.js` | サーバー本体（配信・データ・進行役）。 |
| `tools/extract-engine.js` | テスト用に、ゲームのスクリプトだけを取り出す。 |
| `tools/build-single.js` | スマホだけで置く用に、1ファイル版を作る（`deploy/single-file/`）。 |
| `test/*.js` | 試験運転（全員CPU・参加率・タイムバンク・ブラウザ通し）。 |
| `backup/` | 変更前のゲームの保存コピー（v32）。 |
| `Dockerfile` / `render.yaml` / `.env.example` | 置き場所用の設定の例。 |

## 環境変数

| 名前 | 意味 | 既定 |
|---|---|---|
| `PORT` | 待ち受けポート | 3000 |
| `MAX_CLIENTS` | 同時接続の上限 | 400 |
| `MAX_PER_IP` | 同じIPからの接続の上限 | 60 |
| `ADMIN_KEY` | 進行役の合言葉（未設定なら自動で作って `data/admin.key` に保存） | 自動 |
| `DATA_DIR` | 保存先フォルダ | `./data` |
