# 開発環境・CI/CD 設計書：Snap-Redact（MVP）v1.4

最終更新：2026-11-26 ／ 対象要件：`docs/requirements.md` v1.2（4章、6.4、8章） ／ 関連：`docs/03-architecture.md` v1.1、`docs/04-security-design.md` v1.1

* v1.0（2026-11-22）：初版
* v1.1（2026-11-22）：外部レビュー2回目を反映。8章に GitHub の設定手順を追加し、CodeQL の有効化を S1 の後に移した（出力先を `dist/snap-redact/` にしてプレビュー URL と本番のパスをそろえる、`_headers` の配置、型チェックを `tsc -p` 2回に変更、`vite preview` の CSP）

* v1.4（2026-12-03）：公開 URL への E2E を毎日実行するようにした。デプロイ済みの URL への実行だけ、失敗したテストを1回やり直す（5.4）
* v1.3（2026-11-29）：S13 で E2E に Firefox と手動確認の項目を加え、デプロイ済みの URL への E2E（5.4）を追加
* v1.2（2026-11-26）：P4 の後に、WebKit（Safari 系）と Chromium で動かす E2E のワークフローを追加（2章、5.1、5.3）

基本設計の資料 5/6。手元の開発環境、ビルドの設定、CI、デプロイ、ブランチとリリースの運用を定める。

---

## 1. 開発環境

| 項目 | 内容 |
| :--- | :--- |
| Node.js | 実装開始時点の Active LTS。`.nvmrc` と `package.json` の `engines` に書く |
| パッケージ管理 | npm（`package-lock.json` をコミット） |
| エディタ | VS Code（推奨拡張：ESLint、Prettier、Tailwind CSS IntelliSense を `.vscode/extensions.json` に書く） |
| OS | Windows と macOS のどちらでも動くこと（パスの区切り・改行コードに依存しない）。改行は `.gitattributes` で LF に統一 |
| 確認用ブラウザ | Chrome、Edge、Firefox、Safari の最新版。Mac がないため、Safari 系は CI の WebKit（5.3）で毎回確かめ、本物の Safari は公開前に iPad・iPhone またはクラウドの実機サービスで一度確かめる |

---

## 2. npm スクリプト

| スクリプト | 内容 | 用途 |
| :--- | :--- | :--- |
| `dev` | `vite` | 開発サーバー（CSP ヘッダーは付かない） |
| `build` | `vite build && node scripts/copy-deploy-files.mjs && node scripts/copy-licenses.mjs` | 本番ビルド（本体は `dist/snap-redact/`、`_headers`・`_redirects` は `dist/` 直下、第三者のライセンスは `dist/snap-redact/third-party-licenses/`） |
| `preview` | `vite preview` | ビルド結果の確認。`_headers` 相当のヘッダーを付けて CSP を確かめる（2.1） |
| `typecheck` | `tsc -p` を `tsconfig.app` / `core` / `node` / `e2e` の4つで実行 | 型チェック（`lib/core` は DOM なしの設定で別に検査する） |
| `lint` | `eslint . --max-warnings 0 --report-unused-disable-directives` | lint（警告も失敗扱い） |
| `format` / `format:check` | `prettier --write .` / `prettier --check .` | 整形 |
| `test` | `vitest run` | 単体テスト |
| `check:dist` | `node scripts/check-dist.mjs` | ビルド成果物の検査（04 の 4章） |
| `test:e2e` | `playwright test` | ブラウザでの動作確認（5.3）。事前に `build` が必要。手元で Chrome を使うときは `CHROME_PATH` を指定し `--project=chromium` |
| `verify` | `typecheck` → `lint` → `format:check` → `test` → `build` → `check:dist` | CI と同じ確認を手元で一括実行 |

### 2.1 手元で CSP を確かめる

* `vite preview` に `preview.headers` で `_headers` と同じヘッダーを付ける（`vite.config.ts` で `deploy/_headers` を読み込んで設定する。値を二重に持たない）
* CSP には `upgrade-insecure-requests` を入れていないので（04 の 2.2）、LAN 内のスマホから PC の IP アドレスで開いても読み込みは失敗しない
* `vite preview` は `http://localhost:4173/snap-redact/` で開く
* 開発サーバー（`vite dev`）には付けない（Vite の開発用の仕組みがインラインスクリプトや WebSocket を使うため）

---

## 3. ビルドの設定（`vite.config.ts`）

| 設定 | 値 | 理由 |
| :--- | :--- | :--- |
| `base` | `'/snap-redact/'` | サブパスで配信する（6章） |
| `build.outDir` | `'dist/snap-redact'` | 成果物を `dist/snap-redact/` に出す。Pages のプロジェクトのルート（`dist/`）から見て `/snap-redact/` に置かれるので、**プレビュー URL でも本番でも同じパス**になり、`base` と `_headers` を切り替えずに済む（6.1） |
| `build.assetsInlineLimit` | `0` | 小さな画像・フォントを `data:` URI に埋め込ませない（04 の `img-src 'self'` と整合させる） |
| `build.sourcemap` | `true` | Public リポジトリなので隠す理由がなく、利用者がコードを確かめやすくなる（柱A） |
| `build.modulePreload.polyfill` | `false` | 対応ブラウザ（最新版のみ）は modulepreload に対応しているため不要。出力するコードを減らす |
| `build.target` | `'es2022'` | 対応ブラウザは最新版のみ |

* `_headers` と `_redirects` は Pages のプロジェクトのルート（`dist/` 直下）に置く必要がある。`public/` に置くと `dist/snap-redact/` にコピーされてしまうため、`deploy/_headers` と `deploy/_redirects` として別に持ち、ビルド後に `dist/` 直下へコピーする（`build` スクリプトの最後で `node scripts/copy-deploy-files.mjs`）
* `deploy/_redirects` には `/  /snap-redact/  302` を書き、プロジェクトのルートを開いたときにツールへ移動させる
* `index.html` にインラインの `<script>` や `<style>` を書かない

---

## 4. TypeScript・ESLint・Prettier

* tsconfig は3つに分け、`tsc -p` でそれぞれ検査する（Project References と `tsc -b` は使わない。`composite` などの設定が要らず、構成が単純になる）
  * `tsconfig.app.json`：`src/` 全体とテストファイル（`lib: ["ES2022", "DOM", "DOM.Iterable"]`、Vitest の型を含む）
  * `tsconfig.core.json`：`src/lib/core/` の本体だけ（`lib: ["ES2022"]`。DOM の型を使うとエラー、03 の 4章）。**`*.test.ts` は `exclude` する**（テストは Vitest や DOM の型を使うため、app 側で検査する）
  * `tsconfig.node.json`：`vite.config.ts`、`scripts/`、`eslint.config.js`
* ESLint：`typescript-eslint`（型情報を使う推奨設定）、`eslint-plugin-react-hooks`、04 の 3章の禁止ルール、03 の 4章の依存ルール（`no-restricted-imports`）
* Prettier：既存2作の設定に合わせる

---

## 5. CI（GitHub Actions）

### 5.1 ワークフロー

`.github/workflows/ci.yml`：`pull_request` と `main` への `push` で実行する。非常用に、Actions タブから手で動かせる（`workflow_dispatch`）。

| ジョブ | 手順 | ルールセットで必須にするか |
| :--- | :--- | :--- |
| `ci` | checkout → setup-node（`.nvmrc`、npm キャッシュ）→ `npm ci` → `typecheck` → `lint` → `format:check` → `test` → `build` → `check:dist` | 必須 |
| `secrets` | checkout（`fetch-depth: 0`、履歴全体）→ gitleaks CLI で `gitleaks detect` | 必須 |
| `e2e`（`e2e.yml`） | checkout → setup-node → `npm ci` → `build` → `playwright install --with-deps webkit chromium firefox` → `test:e2e` → 画面の保存 | 安定して通ることを数回確かめてから必須にする（5.3） |
| `e2e-deployed`（`e2e-deployed.yml`） | デプロイ済みの URL に対して `test:e2e`（5.4） | しない |

* gitleaks は公式の GitHub Action ではなく CLI を直接実行する（公式 Action は Organization のリポジトリでライセンスキーが必要なため）。CLI のバージョンは固定し、ダウンロードしたファイルのチェックサムを確かめる
* すべての Action はコミットの SHA で固定する（04 の 6章）
* `permissions: contents: read` を既定にし、必要以上の権限を与えない
* 所要時間の目安は数分以内。超える場合はキャッシュを見直す
* 週1回の依存の監査：`dependency-audit.yml` が毎週月曜 09:30（日本時間）に `npm audit --audit-level=moderate` を実行し、moderate 以上の脆弱性で失敗する（`npm outdated` の結果は参考として出すだけ）。手で動かすときは **Actions** タブの **Dependency Security Audit** → **Run workflow**。直す PR は Dependabot が作る（5.2）

### 5.2 CodeQL・Dependabot

* CodeQL：GitHub の Default setup を使う（ワークフローファイルは置かない）
* Dependabot：`.github/dependabot.yml` で `npm` と `github-actions` を毎週月曜 08:30（日本時間）に確認する。CircleNote の各ツールと同じ設定
  * マイナー・パッチはまとめて1つの PR（配信物に入る依存・開発用の依存・GitHub Actions の3つ）、メジャーは個別の PR。同時に開く PR は種類ごとに 5 件まで、公開から 3 日たった版だけを対象にする（`cooldown`）
  * コミットの頭は、配信物に入る依存が `deps:`（パッチリリースになる）、開発用の依存が `chore(deps-dev):`、GitHub Actions が `ci(deps):`（リリースしない）。tailwindcss は開発用の依存だが生成した CSS が配信物に入るため、tailwindcss を含む PR はマージ前に PR のタイトルを `deps:` に直す
  * `@digi-garden/circlenote-tools`（CircleNote のツール一覧。フッターの他のツールに使う、01 の 3.5）は専用のグループで1つだけ届き、`cooldown` の対象外（日曜に公開したツールを月曜に届けるため）。package.json の依存を手で書き換えない
  * TypeScript と `@types/node` のメジャー更新は受けない（typescript-eslint の対応待ち、Node の LTS に合わせる）
  * 脆弱性の修正は、設定画面の Dependabot security updates で随時届く。自動マージは使わない

### 5.3 E2E（WebKit・Chromium・Firefox）

* 目的：1人で開発しているため、自動で確かめられる手動確認の項目（06 の 4章）は E2E で確かめ、人は OS のクリップボード・貼り付け先・本物の Safari・見た目だけを確かめる（S13 で方針を変更。`docs/release-checklist-v0.1.0.md`）
* ブラウザ：WebKit（Safari 系）・Chromium（Chrome・Edge 系）・Firefox
* 配信：`E2E`（`e2e.yml`）は、本番と同じビルドを `vite preview` で配信する（`deploy/_headers` の CSP 付き）
* 内容（`e2e/`）
  * `input.spec.ts`：貼り付け・ドロップ・ファイル選択、非対応の形式、サイズの上限、GIF、差し替えの確認（MT-01〜07、MT-20）
  * `editor.spec.ts`：黒塗り・モザイクの画素、細い範囲、元に戻す・クリア、ドラッグ中の操作、4K の描き直しの時間、文字のコピー、ダウンロード、EXIF（MT-08〜19）。コピーは Chromium だけ（WebKit・Firefox の Playwright にはクリップボードへの書き込みの権限を与えられない）
  * `ui.spec.ts`：DL-02、ダイアログ表示中の入力、キーボード操作、スマホの幅、ページ下部・フッター（MT-24〜26）
  * `security.spec.ts`：CSP、`fetch` のブロック、一連の操作での通信・エラー・ストレージ（MT-21〜23、MT-27）、ファビコンと OSS ライセンス、末尾のスラッシュの移動（デプロイ済みの URL だけ）
  * `screens.spec.ts`：ブラウザごとの画面を `playwright-screens/` に保存する（判定はしない。成果物として人が眺める）
* 貼り付け・ドロップは、OS を通さずブラウザのイベントとして再現する（`e2e/helpers.ts`）。テスト画像は `e2e/fixtures/`（架空のデータ）
* Playwright の WebKit は Safari そのものではない（macOS・iOS の Safari と挙動が違う場合がある）。本物の Safari は公開前に一度確かめる

### 5.4 デプロイ済みの URL への E2E

* `E2E (deployed)`（`e2e-deployed.yml`）は、ビルドせずに `BASE_URL` の URL に対して `e2e/` のテストを流す
* 自動：`main` のコミットの Cloudflare Pages のチェックが成功したら、Pages の本番ホスト `https://snap-redact.pages.dev/snap-redact/` に対して実行する（別名の切り替えを 30 秒待つ）。Cloudflare Pages は GitHub のデプロイ（Deployments）を作らず、チェックとして結果を返すため、`check_run` で受ける
* 手動：Actions タブの **Run workflow** で URL を指定する。公開後（S14）は `https://circle-note.com/snap-redact/` で実行し、ルーター経由でもヘッダーや通信が変わらないことを確かめる
* 毎日：日本時間 06:17 に、公開 URL `https://circle-note.com/snap-redact/` に対して実行する（v0.1.0 の公開後に追加）。ルーターや Cloudflare の設定の変化で CSP が外れるなどの問題に、翌日までに気づくため。失敗の通知は、GitHub の通知の設定（Settings → Notifications → Actions）に従って届く
* GitHub は、Public リポジトリで 60 日間コミットがないと、予定の実行を止める。止まったら Actions タブから有効にし直す
* デプロイ済みの URL への実行（デプロイ後・毎日）だけ、失敗したテストを1回やり直す（`playwright.config.ts` の retries）。WebKit のまれなタイミングの揺れで誤って通知しないため。やり直して通ったテストは結果に flaky と出るので、続くようなら直す。PR の E2E はやり直さない
* 必須チェックにはしない（デプロイの後に動くため、PR のマージ条件にできない）

---

## 6. デプロイ（Cloudflare Pages）

| 項目 | 内容 |
| :--- | :--- |
| 連携 | Cloudflare Pages と GitHub リポジトリを連携する |
| ビルドコマンド | `npm run build`（依存は Pages が lockfile から自動で入れる） |
| 出力先 | `dist`（アプリ本体は `dist/snap-redact/`、`_headers`・`_redirects` は `dist/` 直下） |
| 本番 | `main` へのマージで自動デプロイ |
| プレビュー | PR ごとにプレビュー URL が発行される。手動確認は `https://<プレビューのホスト>/snap-redact/` で行う（本番と同じパス・同じヘッダー） |
| 環境変数 | なし（秘密情報を使わない）。Node は `.nvmrc` の 24 が使われる |
| プロジェクト名・URL | `snap-redact`・`https://snap-redact.pages.dev`（2026-11-24 作成） |

### 6.1 サブパス `/snap-redact/` での配信

本書の方式：**ツールごとに Pages プロジェクトを作り、成果物を `dist/snap-redact/` に出す**。

| 確認する場所 | URL | 配信されるもの |
| :--- | :--- | :--- |
| プレビュー | `https://<プレビューのホスト>/snap-redact/` | `dist/snap-redact/`、ヘッダーは `dist/_headers` の `/snap-redact/*` |
| Pages の本番ホスト | `https://<プロジェクト>.pages.dev/snap-redact/` | 同上 |
| 公開 URL | `https://circle-note.com/snap-redact/` | circle-note.com 側の振り分け（Worker やルーティング）が、パスを変えずに Pages の本番ホストへ渡す |

* `base`・出力先・`_headers` のパスがすべて `/snap-redact/` で一致するので、プレビュー URL で本番と同じ条件（CSP を含む）を確かめられる
* circle-note.com 側の振り分けが、Pages の応答ヘッダー（CSP など）を消したり書き換えたりしないことを確かめる（06 の MT-22 を公開 URL で行う）

**既存2作との突き合わせ（S3 で解消）**：circle-note.com はルーター Worker（`digi-garden/circle-note-router`）が、パスを変えずに（`rewrite: 'preserve'`）ツールごとの Pages へ振り分ける。Mask & Unmask も `/mask-unmask/` の下に出力する同じ方式で、本書の方式と一致している。

| 段階 | ルーターの設定 | 確認結果（2026-11-24） |
| :--- | :--- | :--- |
| Pages 単体 | ― | `/` → `/snap-redact/` の移動、CSP の `connect-src 'none'` が効くこと、通信がページ本体・JS・CSS だけであること |
| ステージング（`staging.circle-note.com`） | `SNAP_REDACT_ORIGIN=https://snap-redact.pages.dev` | `/snap-redact` → `/snap-redact/` の 308、ルーター経由でも CSP が届くこと、Cloudflare による差し込みがないこと |
| 本番（`circle-note.com`） | `DISABLED`（503・no-store） | v0.1.0 の公開時に有効化する（S14） |

## 7. ブランチ・コミット・リリース

### 7.1 ブランチ

| ブランチ | 用途 |
| :--- | :--- |
| `main` | 常にデプロイできる状態。直接 push しない（ルールセット） |
| `feat/<内容>` | 機能の追加（例：`feat/paste-input`） |
| `fix/<内容>` | 不具合の修正 |
| `docs/<内容>` | 資料だけの変更 |
| `chore/<内容>` | 設定・依存の更新 |

* 1つの作業（1.5時間）で1つの PR を目安にする

### 7.2 コミット・PR

* コミットメッセージは Conventional Commits（`feat:`、`fix:`、`docs:`、`chore:`、`test:`、`refactor:`）
* PR は Squash and merge。PR のタイトルが `main` のコミットメッセージになるので、Conventional Commits の形にする
* PR の説明には、関係する要件・機能の ID（`ED-5`、`F-06` など）と、手で確かめた内容を書く

### 7.3 リリース

1. 公開前セルフチェック（06）をプレビュー URL で行う
2. `main` にマージして本番にデプロイする
3. 本番 URL でセルフチェックの「外部通信」「CSP」の項目をもう一度行う
4. バージョン番号・`CHANGELOG.md`・タグ・GitHub Release は、release-please が作る（下記）。手でタグを付けない

* 初回公開は `v0.1.0`。不具合の修正は `0.1.x`、機能の追加は `0.x.0`

release-please（`.github/workflows/release-please.yml`、`release-please-config.json`、`.release-please-manifest.json`）：

* `main` への push のたびに、リリース用 PR（`chore: release vX.Y.Z`）を作成・更新する。マージすると `package.json`・`package-lock.json`・`CHANGELOG.md` が更新され、タグ `vX.Y.Z` と GitHub Release が作られる
* 版の上げ方：`feat:` はマイナー、`fix:` と `deps:` はパッチを上げる（`bump-minor-pre-major: true` のため、0.x の間は破壊的変更でも 1.0.0 にはならない）。`chore:`・`ci:`・`docs:`・`test:`・`style:`・`build:`・`refactor:` だけではリリース用 PR は作られない。版を指定したいときは、コミットの本文に `Release-As: X.Y.Z` を書く
* release-please は GitHub App `digi-garden-release-bot`（CircleNote のツールで共通）の短い期限のトークンで動かす（04 の 7.1）。そのため、リリース用 PR でも通常の PR と同じく CI（`ci`・`secrets`・E2E）が承認なしで動き、必須のチェックが付く。GITHUB_TOKEN で作った PR は CI が人の承認待ちになるため、この形にした
* App の設定と鍵の扱いは 8.4.2 と 04 の 7.1。トークンを作る手順が失敗した場合（鍵の期限切れ・削除など）、`release-please.yml` の実行が失敗するので、Actions タブで気づける
* 万一リリース用 PR の CI が承認待ちになった場合は、PR の画面の **Approve workflows to run** で動かせる
* OSS ライセンス：配信物に含まれるライブラリ（`scripts/copy-licenses.mjs` と同じ基準）が前回のタグから変わった場合、リリース用 PR に「OSSライセンスページの追加が必要です」というコメントが付く（`scripts/check-oss-changes.mjs`）。その場合は、公式サイトに `https://digi-garden.com/licenses/snap-redact/vX.Y.Z/` を追加してからリリース用 PR をマージする。`@digi-garden/circlenote-tools` は自前のデータのパッケージなので、版が変わっただけではページの追加を求めない（加わったとき・外れたときは求める）
* `main` へのマージで本番に配信されるため、依存関係の更新 PR をマージした後は、リリース用 PR も早めにマージする（本番のバージョン表記と配信物をずらさないため）

---

## 8. リポジトリ作成直後にやること

### 8.1 チェックリスト

| # | 作業 | いつ | 担当 | 手順 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `digi-garden/snap-redact` を Public で作成 | P0 | 利用者 | 8.2 |
| 2 | Secret Protection（secret scanning）・push protection・Dependabot alerts を有効化 | P0 | 利用者 | 8.3 |
| 3 | マージ方法を Squash のみにし、マージ後のブランチ自動削除を有効化 | P0 | 利用者 | 8.4 |
| 3a | GitHub Actions が PR を作れるようにする（release-please のため） | release-please の導入時 | 利用者 | 8.4.1 |
| 3b | リリース用の GitHub App を作り、snap-redact に登録する | release-please の導入時 | 利用者 | 8.4.2 |
| 4 | CodeQL の Default setup を有効化 | P0 | 利用者 | 8.5 |
| 5 | ルールセット（`main`）を設定 | P0 | 利用者 | 8.6 |
| 6 | 雛形（本書の設定一式、CI、`_headers`、`docs/`）の PR を作成 | S1〜S2 | Claude | ― |
| 7 | Cloudflare Pages と連携し、プレビュー URL を確認 | S3 | 利用者 | S3 で用意する |

* CodeQL（#4）は、対応言語のコードがまだなくても有効にできる。既定ブランチに TypeScript のコードが入った時点で、最初のスキャンが自動で行われる
* ルールセット（#5）の必須チェック `ci` と `secrets` は、CI が動く前でも名前を入力して追加できる。その場合、**最初の PR（S1）に CI のワークフローを含めないとマージできない**ので、S1 で CI を入れる（07 の S1）。ジョブ名は必須チェックの名前と完全に一致させる（`ci`、`secrets`）
* GitHub の画面の名前は変わることがある。手順どおりの名前が見つからない場合は、近い名前の項目を探すか、画面の内容を伝えてもらえれば Claude が案内する

### 8.2 リポジトリを作る（#1）

1. GitHub の digi-garden の Organization のページを開き、**Repositories** タブ → **New repository** をクリックする
2. 次のとおり入力する

| 項目 | 値 |
| :--- | :--- |
| Owner | `digi-garden` |
| Repository name | `snap-redact` |
| Description | `スクショを貼る前の5秒前処理。画像を外に送らず、ブラウザ内で黒塗り・モザイクする` |
| 公開範囲 | **Public** |
| Add a README file | **チェックする**（`main` ブランチを作っておくため。中身は S1 で書き直す） |
| Add .gitignore | なし（S1 で追加する） |
| Choose a license | Mask & Unmask と同じライセンスを選ぶ。迷う場合はなしにして、S1 で決める |

3. **Create repository** をクリックする

### 8.3 秘密情報の検出と依存の警告を有効にする（#2）

1. リポジトリのページで **Settings** タブを開く
2. 左のサイドバーを下にスクロールし、「Security and quality」の中にある **Advanced Security** をクリックする
3. 次の項目を、それぞれ右側の **Enable** で有効にする（Public リポジトリは最初から有効になっている項目もある。有効なら何もしない）

| 項目 | 場所 |
| :--- | :--- |
| Secret Protection | 「Secret Protection」の右側 |
| Push protection | 「Secret Protection」の中の「Push protection」の右側 |
| Dependabot alerts | 「Dependabot」の中の「Dependabot alerts」の右側 |

* Dependabot security updates（脆弱性の修正 PR を自動で作る機能）も有効にしてよい。バージョン更新の PR は S2 で入れる `dependabot.yml` で設定する

### 8.4 マージ方法を設定する（#3）

1. **Settings** タブ → 左のサイドバーの **General**（最初に開くページ）
2. 下にスクロールして「Pull Requests」の欄で、次のとおりにする

| 項目 | 設定 |
| :--- | :--- |
| Allow merge commits | **外す** |
| Allow squash merging | **チェックする**。その下の「Default commit message」は **Pull request title and commit details** を選ぶ（PR のタイトルが `main` のコミットメッセージのタイトルになり（7.2）、コミットの本文（`Release-As:` など、7.3）も残る） |
| Allow rebase merging | **外す** |
| Automatically delete head branches | **チェックする** |

* 変更はその場で保存される（保存ボタンはない）

### 8.4.1 GitHub Actions が PR を作れるようにする（#3a）

1. **Settings** → 左のサイドバーの **Actions** → **General**
2. 下の「Workflow permissions」の欄で、**Allow GitHub Actions to create and approve pull requests** にチェックを入れ、**Save** をクリックする
3. その上の「Read and write permissions / Read repository contents …」は、読み取りのままでよい（`release-please.yml` が必要な書き込み権限をジョブの中で指定する）

### 8.4.2 リリース用の GitHub App を作る（release-please のため、04 の 7.1）

1. GitHub の右上のアイコン → **Settings** → **Developer settings** → **GitHub Apps** → **New GitHub App**
2. 名前は `digi-garden-release-bot-snap`（2026-12-15 に `digi-garden-release-bot` に変更）、Homepage URL は `https://github.com/digi-garden`。「Identifying and authorizing users」は空欄、Webhook の **Active** は**外す**
3. Repository permissions は **Contents**・**Issues**・**Pull requests** を **Read and write**、そのほかは No access（Metadata は自動で Read-only）。イベントは選ばない。インストール先は **Only on this account**
4. 作成後、**App ID** を控え、**Private keys** の **Generate a private key** で鍵（`.pem`）を作る
5. **Install App** → **Only select repositories** で **snap-redact** だけにインストールする
6. snap-redact の **Settings** → **Secrets and variables** → **Actions** で、変数 `RELEASE_APP_CLIENT_ID`（App の General に出る Client ID）と Secret `RELEASE_APP_PRIVATE_KEY`（`.pem` の中身すべて）を登録する
7. ダウンロードした `.pem` を削除する

2026-12-15 の変更：App を CircleNote のツールで共通にするため名前を変え、ワークフローの App の指定を、非推奨の App ID（変数 `RELEASE_APP_ID`）から Client ID（変数 `RELEASE_APP_CLIENT_ID`）に切り替えた。名前を変えても、App ID・Client ID・秘密鍵・インストール先は変わらない。新しいツールに App を足す手順は、雛形リポジトリ（`digi-garden/circlenote-template`）の `docs/new-tool-setup.md` 3章。

### 8.5 CodeQL を有効にする（#4）

1. **Settings** → 左のサイドバーの「Security and quality」の中の **Advanced Security**
2. 「Code scanning」の中の「CodeQL analysis」の右側にある **Set up** → **Default** を選ぶ
3. **Enable CodeQL** をクリックする。コードがまだない段階では「No CodeQL supported languages to scan」と表示されるが、そのままでよい
4. S1 のマージ後に、**Actions** タブで CodeQL の最初のスキャンが成功したことを確かめる

### 8.6 ルールセットを設定する（#5）

1. **Settings** → 左のサイドバーの「Code, planning, and automation」の中にある **Rulesets**
2. **New ruleset** → **New branch ruleset** をクリックする
3. 次のとおり設定する

| 項目 | 設定 |
| :--- | :--- |
| Ruleset Name | `main` |
| Enforcement status | **Active** |
| Bypass list | 空のまま |
| Target branches | **Add target** → **Include default branch** |
| Restrict deletions | チェックする |
| Require a pull request before merging | チェックする。**Required approvals は 0** にする（1人開発のため。1以上にすると自分の PR をマージできなくなる）。その下の **Allowed merge methods は Squash だけ**にする |
| Require status checks to pass | チェックする。**Add checks** で `ci` と `secrets` を名前で入力して追加する（CI が動く前でも追加できる） |
| Block force pushes | チェックする |

4. **Create** をクリックする
5. 確かめ方：手元から `main` に直接 push しようとすると拒否されること

## 9. 未決事項

| # | 内容 | いつ |
| :--- | :--- | :--- |
| 1 | ~~既存2作の配信方式と、本書の方式（6.1）との差~~ → S3 で解消（6.1） | ― |
| 2 | 既存2作の Prettier・ESLint 設定との差分 | 初回の実装フェーズ |
| 3 | `vite preview` に `deploy/_headers` の内容を付ける実装方法（2.1） | 初回の実装フェーズ |
