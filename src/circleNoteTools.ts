import data from '@digi-garden/circlenote-tools/tools.json';

/**
 * フッターの「他のツール」（docs/01 の 3.5）。一覧の正本は digi-garden/circlenote-tools の tools.json で、
 * 新しい版は Dependabot が更新の PR として届ける（package.json の依存を手で書き換えない、05 の 5.2）。
 *
 * リンク先は、ビルド時にアプリへ組み込まれる自前のパッケージ（タグで版を固定）の値だけから作る。
 * 画像の情報や利用者の入力は入らない。そのうえで path の形を確かめ、固定のオリジンにつなげたものだけを
 * 使う（docs/04 の 3.3 の例外とその理由）。
 */

/** Snap-Redact 自身の id。「他のツール」から除く */
export const SELF_ID = 'snap-redact';

/** リンク先のオリジン。成果物の検査（scripts/check-dist.mjs）でも、これ以外の URL を許していない */
export const CIRCLE_NOTE_ORIGIN = 'https://circle-note.com';

/** path として受け付ける形：/英小文字・数字・ハイフン/ のみ（クエリ・フラグメント・別オリジンを含めない） */
const SAFE_PATH = /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;

export type CircleNoteToolLink = {
  id: string;
  label: string;
  href: string;
};

type ToolEntry = { id: string; label: string; path: string };

/**
 * 一覧から、自分以外で、path の形が正しいものだけをリンクにする。並び順は一覧のまま。
 * @param tools 一覧（テストでは任意の値を渡す）
 */
export function toCircleNoteToolLinks(tools: ReadonlyArray<ToolEntry>): CircleNoteToolLink[] {
  return tools
    .filter((tool) => tool.id !== SELF_ID && SAFE_PATH.test(tool.path))
    .map((tool) => ({ id: tool.id, label: tool.label, href: `${CIRCLE_NOTE_ORIGIN}${tool.path}` }));
}

/** フッターに出す「他のツール」 */
export const OTHER_CIRCLENOTE_TOOLS: ReadonlyArray<CircleNoteToolLink> = toCircleNoteToolLinks(
  data.tools,
);
