# 公開前セルフチェック：Snap-Redact v0.1.0

対象：`main` の最新 ／ 確認する URL：`https://snap-redact.pages.dev/snap-redact/`（Pages の本番ホスト。公開 URL と同じビルド） ／ 手順の元：`docs/06-test-design.md` の 4章

1人で開発しているため、**自動で確かめられる項目は E2E（Playwright）で確かめ、人は自動化できない項目だけを確かめる**。

---

## 1. 自動で確かめる項目（E2E）

`e2e/` のテストを、WebKit（Safari 系）・Chromium（Chrome・Edge 系）・Firefox の3つで動かす。

| いつ | ワークフロー | 相手 |
| :--- | :--- | :--- |
| PR ごと・`main` への push | `E2E`（`e2e.yml`） | 本番と同じビルドを `vite preview`（CSP 付き）で配信したもの |
| `main` のデプロイが成功した後 | `E2E (deployed)`（`e2e-deployed.yml`、自動） | Pages の本番ホスト `https://snap-redact.pages.dev/snap-redact/` |
| 公開後（S14） | `E2E (deployed)` を手動で実行し、URL に `https://circle-note.com/snap-redact/` を指定 | 公開 URL（ルーター経由） |

| ID | 確認内容 | テスト | 対象外のブラウザ |
| :--- | :--- | :--- | :--- |
| MT-01 | 画像の貼り付けで読み込む | `input.spec.ts` | ― |
| MT-02 | `text/html` が先にあっても画像を取り出す | `input.spec.ts` | ― |
| MT-03 | キャンバスの上・外へのドロップ、ページを離れない | `input.spec.ts` | ― |
| MT-04 | 同じファイルをもう一度選べる | `input.spec.ts` | ― |
| MT-05 | 文字だけの貼り付け（TS-01）、BMP（TS-02）、壊れた画像（TS-03） | `input.spec.ts` | ― |
| MT-06 | 上限ちょうど（16,384px）は読め、1px 超えで TS-04。縦長の大きな画像を編集できる | `input.spec.ts` | ― |
| MT-07 | GIF の最初のコマと TS-09 | `input.spec.ts` | ― |
| MT-08 | 黒塗りの範囲が不透明の黒になり、文字の画素が残らない（全画素を読む） | `editor.spec.ts` | ― |
| MT-09 | 高さ 2px ほどの細い範囲の黒塗り | `editor.spec.ts` | ― |
| MT-10・MT-11 | モザイクでブロックごとに単色、透過 PNG で範囲の外に文字が残らない、注意文（NT-01） | `editor.spec.ts` | ― |
| MT-12 | `Ctrl+Z` とボタンで1件ずつ戻る（画素で比較）、クリアで最初の画面 | `editor.spec.ts` | ― |
| MT-13 | ドラッグ中の `M`・`Ctrl+C`・貼り付けが効かない、`Esc` で破棄 | `editor.spec.ts` | ― |
| MT-14 | 4K・操作 19 件の描き直しの時間（値はログに出す。Chromium・Firefox は 500ms、WebKit は 2000ms を超えたら失敗） | `editor.spec.ts` | ― |
| MT-15 | ボタンと `Ctrl+C` でコピーでき、TS-06 | `editor.spec.ts` | WebKit・Firefox（Playwright でクリップボードへの書き込みの権限を与えられない） |
| MT-17 | 文字を選んでいるときの `Ctrl+C` は既定のコピー | `editor.spec.ts` | ― |
| MT-18 | `redacted_image.png` で保存、画面と同じ画素、TS-08 | `editor.spec.ts` | ― |
| MT-19 | 位置情報付きの JPEG から書き出した PNG に EXIF・GPS が残らない | `editor.spec.ts` | ― |
| MT-20 | 編集後の貼り付けで DL-01（キャンセル・差し替え）、保存後は確認なし | `input.spec.ts` | ― |
| MT-21 | 一連の操作で、ページ本体（HTML・JS・CSS・ファビコン）以外の通信がない | `security.spec.ts` | ― |
| MT-22 | CSP（`connect-src 'none'`）のヘッダー、`fetch` がブロックされる | `security.spec.ts` | ― |
| MT-23 | 一連の操作で Console にエラー（CSP の違反を含む）が出ない | `security.spec.ts` | ― |
| MT-24 | バッジとフッターの「安全性とプライバシー」から DL-02 が開く | `ui.spec.ts` | ― |
| MT-24-2 | ダイアログの表示中は、貼り付け・ドロップ・`Ctrl+C`・`M` が効かない | `ui.spec.ts` | ― |
| MT-25 | Tab でボタンに移れ、3px のフォーカスの輪。ダイアログの外に移らず、閉じると元に戻る | `ui.spec.ts` | ― |
| MT-26 | スマホの幅で案内が出て、画像の選択とダウンロードができる（エミュレーション） | `ui.spec.ts` | Firefox（エミュレーション非対応） |
| MT-27 | 一連の操作の後、localStorage・sessionStorage・IndexedDB・Cache・Cookie が空 | `security.spec.ts` | ― |
| 追加-1 | ページ下部の説明、フッターのリンクが別タブ、OSS ライセンスの一覧 | `ui.spec.ts`・`security.spec.ts` | ― |
| 追加-2 | 末尾のスラッシュのない URL が `/snap-redact/` に移動し、CSP が付いたまま届く | `security.spec.ts`（デプロイ済みの URL だけ） | ― |

* 貼り付けとドロップは、OS のクリップボードやマウスを通さず、ブラウザのイベントとして再現している（アプリの処理は同じ）。OS を通す部分は 2章で人が確かめる
* Edge は Chromium と同じエンジンなので、Chromium の結果で代える
* MT-14 の時間は、CI の Chromium・Firefox で 7〜40ms、WebKit で 300〜600ms（CI の Linux の WebKit は GPU を使わず描くため遅い。本物の Safari は 手-4 で確かめる）
* 画面の見た目は自動では判定しない。ブラウザごとのスクリーンショットを、ワークフローの成果物 `playwright-screens` に残す（2章の 手-3）

### 1.1 自動の結果

| 実行 | 日時 | 結果 | 備考（MT-14 の値など） |
| :--- | :--- | :--- | :--- |
| `E2E`（PR #24） | 2026-11-29 | 合格（99 件合格、6 件スキップ） | MT-14：WebKit 570ms、Chromium 38.6ms、Firefox 33.0ms |
| `E2E (deployed)`（Pages の本番ホスト、`91c9da6`） | 2026-11-29 | 合格（102 件合格、3 件スキップ） | MT-14：WebKit 375ms、Chromium 37.6ms、Firefox 5.0ms。末尾のスラッシュの移動も合格 |
| `E2E (deployed)`（公開 URL、S14、`408dd6d`） | 2026-12-03 | 合格（102 件合格、3 件スキップ） | MT-14：WebKit 447ms、Chromium 39.7ms、Firefox 30.0ms。ルーター経由でも CSP・末尾のスラッシュの移動・外部通信なしを確認。初回（12-02）は MT-20 のテストの待ち不足で WebKit が1件失敗し、テストを直した（#29） |

---

## 2. 人が確かめる項目

自動化できない、OS のクリップボード・貼り付け先のサービス・本物の Safari・見た目だけ。目安は合わせて 30〜40 分。

テスト画像は `snap-redact-test-images.zip`（架空のデータ）を使う。拡張機能を切ったウィンドウ（シークレット／InPrivate／プライベート）で確かめる。

| ID | 確認内容 | 手順・合格条件 | Chrome | Edge | Firefox | Safari（iPad・iPhone） |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| 手-1 | 本物のクリップボードで貼る（MT-01・MT-02） | `Win+Shift+S` でスクショを撮り、ページで `Ctrl+V` → 表示される。Web ページの画像を右クリック → 画像をコピー → `Ctrl+V` → 表示される | OK | OK | OK | ― |
| 手-2 | 本物のクリップボードへコピー（MT-15） | 黒塗りして `Ctrl+C` と「画像をコピー」の両方 → TS-06 が出る | OK | OK | OK | OK |
| 手-3 | 貼り付け先（MT-16） | 手-2 でコピーした画像を Slack と Qiita のエディタに貼れる。`01-transparent-text.png` にモザイクをかけたものも貼れ、文字が透けない | OK | OK | OK | OK |
| 手-4 | Safari で一通り | 「画像を選択」→ 黒塗り → コピー（またはダウンロード）→ 写真や貼り付け先で隠れている。大きなスクショで 10 回ほど黒塗り・モザイクをして元に戻しても引っかからない（MT-14。CI の WebKit は GPU を使わないため、実機で確かめる）。iPhone では「PC 向けツールです」の案内が出る（MT-26 の実機） | ― | ― | ― | OK |
| 手-5 | 見た目 | ワークフロー `E2E (deployed)` の成果物 `playwright-screens-deployed` を開き、3ブラウザの画面（空・編集中・ダイアログ・ページ全体）に崩れがない | OK | ― | OK | ― |

* Safari は Mac がないため iPad・iPhone で確かめる。iPad に外付けキーボードがあれば `⌘V`・`⌘C` も試す（任意）
* 手-1〜3 で Chrome を確かめれば、Edge は手-2・手-3 だけでもよい（同じエンジンのため）

---

## 3. 公開後の確認（S14）

1. ルーターの本番を有効にする
2. GitHub の Actions タブ → `E2E (deployed)` → **Run workflow** で、URL に `https://circle-note.com/snap-redact/` を入れて実行する
3. 成功したら 1.1 に記録する。MT-21〜23（通信・CSP・エラー）と追加-2（末尾のスラッシュ）が、ルーター経由でも確かめられる
4. 人が確かめるのは、フッターのリンク（Mask & Unmask・Context-Packer・VRAM Calculator・OSSライセンス・利用規約・プライバシーポリシー）が開けることと、SECURITY.md の報告窓口（Private Vulnerability Reporting）が開けることだけ
5. README の公開状態が「公開中」になっていることを確かめてから、`v0.1.0` のタグを付ける

| 確認 | 結果 |
| :--- | :--- |
| ポータルのスモークテスト（`python scripts/smoke_deployed.py --url https://circle-note.com/`） | 合格（21 件、2026-12-03、利用者） |
| フッターのリンク・SECURITY.md の報告窓口 | 開けることを確認（2026-12-03、利用者） |
| OSS ライセンスのページ | 他のツールと形が違っていたため、既存2作と同じ `README.md` の形にそろえ、漏れていた lightningcss（MPL-2.0）を追加した（2026-12-03） |

---

## 4. 確認した環境（人が確かめた分）

| ブラウザ | バージョン | OS | 確認した日 |
| :--- | :--- | :--- | :--- |
| Chrome | 最新版（確認した時点） | Windows 11 | 2026-12-02 |
| Edge | 最新版（確認した時点） | Windows 11 | 2026-12-02 |
| Firefox | 最新版（確認した時点） | Windows 11（VMware） | 2026-12-02 |
| Safari | 最新版（確認した時点） | iPadOS／iOS | 2026-12-02 |

---

## 5. 見つかった不具合

| 番号 | ID | ブラウザ | 内容 | 重要度（重大／中／軽） | 対応 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| ― | ― | ― | なし | ― | ― |

* 重要度の基準は 06 の 5.1。重大・中が 0 件になるまで公開しない

---

## 6. 判定

| 項目 | 結果 |
| :--- | :--- |
| 自動（1章）がすべて成功 | OK（公開 URL の分は S14 で実行する） |
| 人が確かめる項目（2章）がすべて OK | OK |
| 重大・中の不具合が 0 件 | OK（0 件） |
| 公開してよいか | 公開前の最終レビューで重大な指摘がなければ、S14 で公開する |
| 判定した日 | 2026-12-02 |
