// 第三者のライセンス表示を配信物に含める（docs/04-security-design.md 2.3.1、docs/07 の S12）
// 既存2作（Mask & Unmask・Context-Packer の scripts/copy-runtime-licenses.mjs）と同じ形にそろえる：
// - 実行時の依存（package-lock.json で dev でないもの）の LICENSE などの原文を、そのままコピーする
// - 生成した CSS に含まれるコード（tailwindcss・lightningcss）は開発時の依存だが、別枠で原文を含める
// - 一覧は /snap-redact/third-party-licenses/README.md（英語の見出しも既存2作と同じ）
// 原文のコピーは表示義務を満たすためのもので、それだけで法的な適合を保証するものではない
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LICENSE_DIR = join('snap-redact', 'third-party-licenses');
const LICENSE_FILE = /^(?:licen[cs]e|copying|notice)(?:[.\-_].*)?$/i;
const PACKAGE_NAME = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;
const VERSION = /^[0-9A-Za-z.+_-]+$/;

/** 生成した CSS に含まれるコード（開発時の依存だが、表示の対象にする）。Context-Packer と同じ */
export const CSS_ORIGIN_PACKAGES = ['tailwindcss', 'lightningcss'];

/**
 * @typedef {{ version?: string; license?: string; dev?: boolean }} LockMeta
 * @typedef {{ name: string; version: string; license: string; kind: 'runtime' | 'css'; files: string[] }} Copied
 */

/**
 * @param {string} root リポジトリのルート（package-lock.json と node_modules がある場所）
 * @param {string} dist 出力先（dist）
 * @returns {Copied[]}
 */
export function copyLicenses(root, dist) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  /** @type {[string, LockMeta][]} */
  const entries = Object.entries(lock.packages ?? {});
  const runtime = entries
    .filter(([path, meta]) => path.startsWith('node_modules/') && meta.dev !== true)
    .sort(([a], [b]) => a.localeCompare(b));
  if (runtime.length === 0) throw new Error('実行時の依存が見つかりません');
  const css = CSS_ORIGIN_PACKAGES.map((name) => {
    const found = entries.find(([path]) => path === `node_modules/${name}`);
    if (!found) throw new Error(`package-lock.json に ${name} がありません`);
    return found;
  });

  const out = join(dist, LICENSE_DIR);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  /** @param {[string, LockMeta]} entry @param {'runtime' | 'css'} kind @returns {Copied} */
  const copy = ([path, meta], kind) => {
    const name = path.slice('node_modules/'.length);
    const version = meta.version ?? '';
    // lockfile の値を出力先のパスに使うので、形を確かめてから使う
    if (!PACKAGE_NAME.test(name)) throw new Error(`想定外のパッケージ名: ${name}`);
    if (!VERSION.test(version)) throw new Error(`想定外のバージョン: ${name} ${version}`);
    const dir = join(root, path);
    const originals = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && LICENSE_FILE.test(e.name))
      .map((e) => e.name)
      .sort();
    if (originals.length === 0) throw new Error(`${path} に LICENSE などの原文がありません`);
    const files = originals.map((file) => {
      const target = `${name.replaceAll('/', '__')}-${version}-${file}`;
      copyFileSync(join(dir, file), join(out, target));
      return target;
    });
    return { name, version, license: meta.license ?? 'UNKNOWN', kind, files };
  };
  const copied = [...runtime.map((e) => copy(e, 'runtime')), ...css.map((e) => copy(e, 'css'))];

  // 一覧（既存2作と同じ見出し・文）
  const manifest = [
    '# Runtime dependency license and notice files',
    '',
    'Runtime npm dependencies are listed first; build-time CSS-origin code is listed separately below.',
    'Verbatim files copied from the installed npm packages for this build.',
    'Package metadata and a copied file alone do not prove complete OSS compliance.',
    '',
  ];
  for (const p of copied.filter((c) => c.kind === 'runtime')) {
    manifest.push(
      `## ${p.name}@${p.version} (lockfile: ${p.license})`,
      ...p.files.map((f) => `- ${f}`),
      '',
    );
  }
  manifest.push('## Build-time CSS-origin code (included in generated CSS)', '');
  for (const p of copied.filter((c) => c.kind === 'css')) {
    manifest.push(
      `### ${p.name}@${p.version} (lockfile: ${p.license}; build-time CSS)`,
      ...p.files.map((f) => `- ${f}`),
      '',
    );
  }
  writeFileSync(join(out, 'README.md'), manifest.join('\n'), 'utf8');
  return copied;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const copied = copyLicenses(root, join(root, 'dist'));
  console.log(
    `copied licenses: ${copied.map((p) => `${p.name}@${p.version}`).join(', ')} -> dist/${LICENSE_DIR}/`,
  );
}
