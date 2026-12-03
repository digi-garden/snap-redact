// 第三者のライセンス表示のコピー（scripts/copy-licenses.mjs）
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyLicenses, LICENSE_DIR } from './copy-licenses.mjs';

/** @type {string} */
let root = '';

/**
 * package-lock.json と node_modules の小さな見本を作る
 * @param {{ name: string; version: string; dev?: boolean; license?: string; files?: string[] }[]} packages
 */
function setup(packages) {
  /** @type {{ packages: Record<string, object> }} */
  const lock = { packages: { '': {} } };
  for (const p of packages) {
    lock.packages[`node_modules/${p.name}`] = {
      version: p.version,
      license: p.license ?? 'MIT',
      dev: p.dev,
    };
    const dir = join(root, 'node_modules', p.name);
    mkdirSync(dir, { recursive: true });
    for (const f of p.files ?? ['LICENSE']) writeFileSync(join(dir, f), `${p.name} license text`);
  }
  writeFileSync(join(root, 'package-lock.json'), JSON.stringify(lock));
}

const cssTools = [
  { name: 'tailwindcss', version: '4.3.5', dev: true },
  { name: 'lightningcss', version: '1.33.0', dev: true, license: 'MPL-2.0' },
];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'licenses-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('copyLicenses', () => {
  it('実行時の依存と、CSS に含まれる tailwindcss・lightningcss の原文をコピーし、既存2作と同じ README.md を作る', () => {
    setup([
      { name: 'react', version: '19.3.1' },
      ...cssTools,
      { name: 'vitest', version: '5.1.1', dev: true },
    ]);
    const result = copyLicenses(root, join(root, 'dist'));
    expect(result.map((p) => `${p.kind}:${p.name}`)).toEqual([
      'runtime:react',
      'css:tailwindcss',
      'css:lightningcss',
    ]);
    const out = join(root, 'dist', LICENSE_DIR);
    expect(readdirSync(out).sort()).toEqual([
      'README.md',
      'lightningcss-1.33.0-LICENSE',
      'react-19.3.1-LICENSE',
      'tailwindcss-4.3.5-LICENSE',
    ]);
    expect(readFileSync(join(out, 'react-19.3.1-LICENSE'), 'utf8')).toBe('react license text');
    expect(readFileSync(join(out, 'README.md'), 'utf8')).toBe(
      [
        '# Runtime dependency license and notice files',
        '',
        'Runtime npm dependencies are listed first; build-time CSS-origin code is listed separately below.',
        'Verbatim files copied from the installed npm packages for this build.',
        'Package metadata and a copied file alone do not prove complete OSS compliance.',
        '',
        '## react@19.3.1 (lockfile: MIT)',
        '- react-19.3.1-LICENSE',
        '',
        '## Build-time CSS-origin code (included in generated CSS)',
        '',
        '### tailwindcss@4.3.5 (lockfile: MIT; build-time CSS)',
        '- tailwindcss-4.3.5-LICENSE',
        '',
        '### lightningcss@1.33.0 (lockfile: MPL-2.0; build-time CSS)',
        '- lightningcss-1.33.0-LICENSE',
        '',
      ].join('\n'),
    );
  });

  it('原文のないパッケージがあれば失敗する（表示の漏れに気づけるように）', () => {
    setup([{ name: 'react', version: '19.3.1', files: ['README.md'] }, ...cssTools]);
    expect(() => copyLicenses(root, join(root, 'dist'))).toThrow(/原文がありません/);
  });

  it('lightningcss が lockfile になければ失敗する', () => {
    setup([{ name: 'react', version: '19.3.1' }, cssTools[0]]);
    expect(() => copyLicenses(root, join(root, 'dist'))).toThrow(/lightningcss/);
  });

  it('lockfile のパッケージ名が想定外の形なら失敗する（出力先のパスに使うため）', () => {
    setup([...cssTools]);
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
    lock.packages['node_modules/../evil'] = { version: '1.0.0', license: 'MIT' };
    writeFileSync(join(root, 'package-lock.json'), JSON.stringify(lock));
    expect(() => copyLicenses(root, join(root, 'dist'))).toThrow(/想定外のパッケージ名/);
  });
});
