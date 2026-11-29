// 画面まわりの確認（docs/06 の MT-24〜26、ページ下部・フッター）
import { expect, test, type Page } from '@playwright/test';
import { canvasWidth, drop, fixture, loadImage, paste, openApp } from './helpers';

const verifyTitle = '外部通信をブロックしている仕組み';
const png = { name: 'a.png', type: 'image/png', base64: fixture('01-transparent-text.png') };

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('MT-24：バッジとフッターの「安全性とプライバシー」から DL-02 が開き、確かめ方が書かれている', async ({
  page,
}) => {
  const dialog = page.getByRole('dialog', { name: verifyTitle });
  await page.getByRole('button', { name: /外部通信ブロック中/ }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("connect-src 'none'");
  await expect(dialog).toContainText("fetch('https://example.com')");
  await expect(dialog).toContainText('拡張機能');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: '安全性とプライバシー' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await expect(dialog).toBeHidden();
});

test('MT-24-2：ダイアログの表示中は、貼り付け・ドロップ・Ctrl+C・B が効かない', async ({
  page,
}) => {
  await loadImage(page, 900, 500, 'text-on-white');
  await page.getByRole('button', { name: /外部通信ブロック中/ }).click();
  await expect(page.getByRole('dialog', { name: verifyTitle })).toBeVisible();

  expect(await paste(page, [{ kind: 'file', ...png }])).toBe(false);
  await drop(page, 'main', png);
  await expect(page.getByText('ここにドロップ')).toHaveCount(0); // ドロップの強調表示も出ない
  await page.keyboard.press('m');
  await page.keyboard.press('Control+c');

  await page.keyboard.press('Escape');
  expect(await canvasWidth(page)).toBe(900); // 差し替わっていない
  await expect(page.getByRole('button', { name: /黒塗り/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'コピーしました。そのまま貼り付けできます' }),
  ).toHaveCount(0);
});

/** 今フォーカスのある要素の、名前とフォーカスの輪の太さ */
function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return {
      tag: el?.tagName ?? '',
      text: el?.textContent?.trim() ?? '',
      outline: el ? getComputedStyle(el).outlineWidth : '',
      inDialog: !!el?.closest('dialog[open]'),
    };
  });
}

test('MT-25：Tab でボタンに移れ、3px のフォーカスの輪が見える。ダイアログを閉じると元のボタンに戻る', async ({
  page,
}) => {
  // ブラウザの設定によってはリンクに Tab で移れない（Safari 系）ので、最初のボタンに着くまで進める
  let current = await focused(page);
  for (let i = 0; i < 8 && current.tag !== 'BUTTON'; i++) {
    await page.keyboard.press('Tab');
    current = await focused(page);
  }
  expect(current.tag).toBe('BUTTON');
  expect(current.text).toContain('外部通信ブロック中');
  expect(current.outline).toBe('3px');

  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: verifyTitle })).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    // ダイアログの外（背後の画面）には移らない。ブラウザの UI に移った間は body になる
    expect(f.inDialog || f.tag === 'BODY').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await focused(page)).text).toContain('外部通信ブロック中');
});

test('ページ下部の説明とフッター：リンクは別タブで開き、OSS ライセンスの一覧を開ける', async ({
  page,
  request,
}) => {
  await expect(
    page.getByRole('heading', { name: 'Snap-Redact の用途・使い方・よくある質問' }),
  ).toBeVisible();
  const footer = page.locator('footer');
  for (const name of [
    'Mask & Unmask',
    'Context-Packer',
    'VRAM Calculator',
    'OSSライセンス',
    '利用規約',
    'プライバシーポリシー',
    'digi-garden',
  ]) {
    const link = footer.getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  }
  const href = await footer.getByRole('link', { name: 'OSSライセンス' }).getAttribute('href');
  const res = await request.get(new URL(href!, page.url()).toString());
  expect(res.ok()).toBe(true);
  expect(await res.text()).toContain('react@');
});

test.describe('MT-26：スマホ', () => {
  test.skip(
    ({ browserName }) => browserName === 'firefox',
    'Firefox は isMobile のエミュレーションに対応していない',
  );
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('案内が出て、画像の選択とダウンロードができる', async ({ page }) => {
    await expect(
      page.getByText('PC 向けツールです。スマホはファイル選択のみ対応しています'),
    ).toBeVisible();
    await page.locator('input[type=file]').setInputFiles({
      name: 'a.png',
      mimeType: 'image/png',
      buffer: Buffer.from(fixture('01-transparent-text.png'), 'base64'),
    });
    await expect.poll(() => canvasWidth(page)).toBe(1200);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /ダウンロード/ }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('redacted_image.png');
  });
});
