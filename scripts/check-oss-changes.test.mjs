// scripts/check-oss-changes.mjs のテスト（05 の 7.3）
import { describe, expect, it } from 'vitest';
import {
  COMMENT_MARKER,
  diffShippedPackages,
  hasPackageChanges,
  renderComment,
  shippedPackages,
  versionFromTitle,
  VERSION_UPDATE_EXEMPT,
} from './check-oss-changes.mjs';

/** @typedef {Record<string, { version: string; dev?: boolean; license?: string }>} LockPackages */

/** @param {LockPackages} packages */
function lock(packages) {
  return { lockfileVersion: 3, packages: { '': { name: 'snap-redact' }, ...packages } };
}

/** @type {LockPackages} */
const basePackages = {
  'node_modules/react': { version: '19.3.1', license: 'MIT' },
  'node_modules/react-dom': { version: '19.3.1', license: 'MIT' },
  'node_modules/scheduler': { version: '0.28.0', license: 'MIT' },
  'node_modules/tailwindcss': { version: '4.3.5', dev: true },
  'node_modules/lightningcss': { version: '1.33.0', dev: true },
  'node_modules/vitest': { version: '5.1.1', dev: true },
};
const base = lock(basePackages);

describe('shippedPackages', () => {
  it('includes runtime packages and build-time CSS packages, but not other dev tools', () => {
    const shipped = shippedPackages(base);
    expect([...shipped.keys()].sort()).toEqual([
      'lightningcss',
      'react',
      'react-dom',
      'scheduler',
      'tailwindcss',
    ]);
  });
});

describe('diffShippedPackages', () => {
  it('reports no changes when only dev tooling changes', () => {
    const head = lock({ ...basePackages, 'node_modules/vitest': { version: '5.2.0', dev: true } });
    expect(hasPackageChanges(diffShippedPackages(base, head))).toBe(false);
  });

  it('reports version changes, additions and removals of shipped packages', () => {
    /** @type {LockPackages} */
    const headPackages = {
      ...basePackages,
      'node_modules/react': { version: '19.4.0' },
      'node_modules/tailwindcss': { version: '4.4.0', dev: true },
      'node_modules/loose-envify': { version: '1.4.0' },
    };
    delete headPackages['node_modules/scheduler'];
    const diff = diffShippedPackages(base, lock(headPackages));
    expect(diff.changed).toEqual([
      { name: 'react', from: '19.3.1', to: '19.4.0' },
      { name: 'tailwindcss', from: '4.3.5', to: '4.4.0' },
    ]);
    expect(diff.added).toEqual([{ name: 'loose-envify', version: '1.4.0' }]);
    expect(diff.removed).toEqual([{ name: 'scheduler', version: '0.28.0' }]);
  });
});

describe('versionFromTitle', () => {
  it('reads the version from a release-please PR title', () => {
    expect(versionFromTitle('chore: release v0.2.0')).toBe('0.2.0');
    expect(versionFromTitle('chore: release 0.2.1')).toBe('0.2.1');
    expect(versionFromTitle('chore: something else')).toBeNull();
  });
});

describe('renderComment', () => {
  it('asks for a new license page when shipped packages change', () => {
    const head = lock({ ...basePackages, 'node_modules/react': { version: '19.4.0' } });
    const body = renderComment({
      diff: diffShippedPackages(base, head),
      licenseFilesChanged: false,
      baseTag: 'v0.1.0',
      nextVersion: '0.2.0',
    });
    expect(body.startsWith(COMMENT_MARKER)).toBe(true);
    expect(body).toContain('追加が必要です');
    expect(body).toContain('https://digi-garden.com/licenses/snap-redact/v0.2.0/');
    expect(body).toContain('| `react` | 19.3.1 | 19.4.0 |');
  });

  it('says no page is needed when nothing shipped changed', () => {
    const body = renderComment({
      diff: diffShippedPackages(base, base),
      licenseFilesChanged: false,
      baseTag: 'v0.1.0',
      nextVersion: '0.2.0',
    });
    expect(body).toContain('追加は不要です');
  });
});

describe('VERSION_UPDATE_EXEMPT (@digi-garden/circlenote-tools)', () => {
  /** @param {string} version */
  const withTools = (version) =>
    lock({
      ...basePackages,
      'node_modules/@digi-garden/circlenote-tools': { version, license: 'MIT' },
    });

  it('lists the package as exempt', () => {
    expect(VERSION_UPDATE_EXEMPT).toContain('@digi-garden/circlenote-tools');
  });

  it('does not require a new page when only its version changes', () => {
    const diff = diffShippedPackages(withTools('1.0.1'), withTools('1.0.2'));
    expect(hasPackageChanges(diff)).toBe(false);
    expect(diff.exemptChanged).toEqual([
      { name: '@digi-garden/circlenote-tools', from: '1.0.1', to: '1.0.2' },
    ]);
    const body = renderComment({
      diff,
      licenseFilesChanged: false,
      baseTag: 'v0.2.0',
      nextVersion: '0.2.1',
    });
    expect(body).toContain('追加は不要です');
    expect(body).toContain('- `@digi-garden/circlenote-tools` 1.0.1 → 1.0.2');
  });

  it('still requires a new page when the package is added or removed', () => {
    expect(hasPackageChanges(diffShippedPackages(base, withTools('1.0.1')))).toBe(true);
    expect(hasPackageChanges(diffShippedPackages(withTools('1.0.1'), base))).toBe(true);
  });
});
