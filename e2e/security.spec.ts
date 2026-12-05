// 柱A（送信しないことを確かめられる）のブラウザでの確認。docs/04-security-design.md
import { expect, test } from '@playwright/test';
import { collectErrors, dragOnImage, fixture, openApp, paste, undoButton } from './helpers';

test('CSP（connect-src none）が付き、同じオリジン以外へのリクエストがない', async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  const failed: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('response', (r) => {
    if (r.status() >= 400) {
      failed.push(`${r.status()} ${r.url()}`);
    }
  });
  page.on('console', (m) => {
    // 読み込みの失敗は response の方で確かめる（メッセージに URL が含まれないため）
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
      errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  const response = await openApp(page);
  const csp = response?.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("default-src 'none'");

  await expect(page.getByText('Snap-Redact').first()).toBeVisible();
  const origin = new URL(page.url()).origin;
  expect(requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:'))).toEqual([]);
  expect(failed).toEqual([]);
  expect(errors).toEqual([]);
});

test('CSP によって、ページの中からの fetch は止められる', async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/');
      return 'sent';
    } catch {
      return 'blocked';
    }
  });
  expect(result).toBe('blocked');
});

test('ファビコンと OSS ライセンスの一覧が同じオリジンから配信される', async ({ page, request }) => {
  await openApp(page);
  const icon = await page.locator('link[rel=icon][type="image/svg+xml"]').getAttribute('href');
  expect(icon).toBe('/snap-redact/favicon.svg');
  expect((await request.get(icon!)).ok()).toBe(true);

  // 一覧は既存2作と同じ README.md（Markdown のテキスト）
  const licenses = await request.get('third-party-licenses/README.md');
  expect(licenses.ok()).toBe(true);
  const manifest = await licenses.text();
  for (const name of ['react@', 'react-dom@', 'scheduler@', 'tailwindcss@', 'lightningcss@'])
    expect(manifest).toContain(name);
  const first = /^- (react-\S+-LICENSE\S*)$/m.exec(manifest)?.[1];
  expect(first).toBeTruthy();
  const text = await request.get(`third-party-licenses/${first}`);
  expect(text.ok()).toBe(true);
  expect(await text.text()).toMatch(/Permission is hereby granted|MIT/);
});

test('リンクカード用の OGP が公開 URL を指し、画像（og:image）は置かない（Mask & Unmask と同じ形）', async ({
  page,
}) => {
  await openApp(page);
  const meta = (sel: string) => page.locator(sel).getAttribute('content');
  const description = await meta('meta[name="description"]');
  expect(await page.locator('link[rel=canonical]').getAttribute('href')).toBe(
    'https://circle-note.com/snap-redact/',
  );
  expect(await meta('meta[property="og:type"]')).toBe('website');
  expect(await meta('meta[property="og:title"]')).toBe(await page.title());
  expect(await meta('meta[property="og:description"]')).toBe(description);
  expect(await meta('meta[property="og:url"]')).toBe('https://circle-note.com/snap-redact/');
  expect(await meta('meta[property="og:site_name"]')).toBe('CircleNote');
  expect(await meta('meta[name="twitter:card"]')).toBe('summary');
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(0);
});

test('MT-21・MT-23・MT-27：一連の操作で外部への通信がなく、エラーも出ず、ストレージに何も残らない', async ({
  page,
  context,
  browserName,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const errors = collectErrors(page);
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-write']);

  await openApp(page);
  // 貼り付け → 黒塗り → モザイク → （Chromium はコピー）→ ダウンロード
  await paste(page, [
    { kind: 'file', name: 'a.png', type: 'image/png', base64: fixture('01-transparent-text.png') },
  ]);
  await expect(page.locator('main canvas')).toHaveCount(1);
  await dragOnImage(page, { x: 50, y: 60 }, { x: 900, y: 200 });
  await page.keyboard.press('m');
  await dragOnImage(page, { x: 50, y: 220 }, { x: 700, y: 330 });
  await expect(undoButton(page)).toBeEnabled();
  if (browserName === 'chromium') {
    await page.getByRole('button', { name: /画像をコピー/ }).click();
    await expect(
      page.getByRole('button', { name: 'コピーしました。そのまま貼り付けできます' }),
    ).toBeVisible();
  }
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /ダウンロード/ }).click(),
  ]);

  // MT-21：通信はページ本体（HTML・JS・CSS・ファビコン）だけ。保存用の blob: はネットワークに出ない
  const origin = new URL(page.url()).origin;
  const network = requests.filter((u) => !u.startsWith('blob:') && !u.startsWith('data:'));
  expect(network.filter((u) => !u.startsWith(origin))).toEqual([]);
  for (const u of network) {
    expect(new URL(u).pathname).toMatch(
      /^\/snap-redact\/(|index\.html|assets\/.+\.(js|css)|favicon\.svg|favicon-32\.png|apple-touch-icon\.png)$/,
    );
  }

  // MT-23：Console にエラー（CSP の違反を含む）が出ない
  expect(errors).toEqual([]);

  // MT-27：ブラウザのストレージに何も残っていない
  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    indexedDB: 'databases' in indexedDB ? (await indexedDB.databases()).length : 0,
    caches: 'caches' in self ? (await caches.keys()).length : 0,
    cookies: document.cookie,
  }));
  expect(storage).toEqual({ local: 0, session: 0, indexedDB: 0, caches: 0, cookies: '' });
});

test.describe('デプロイ済みの URL だけ', () => {
  test.skip(
    !process.env.BASE_URL,
    'BASE_URL を指定したときだけ（vite preview にはルーターの移動がない）',
  );

  test('末尾のスラッシュのない URL は /snap-redact/ に移動し、CSP が付いたまま届く', async ({
    page,
    baseURL,
  }) => {
    const withoutSlash = baseURL!.replace(/\/$/, '');
    const response = await page.goto(withoutSlash);
    expect(page.url()).toBe(baseURL);
    expect(response?.headers()['content-security-policy'] ?? '').toContain("connect-src 'none'");
  });
});
