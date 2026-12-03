// 入力の確認（docs/06 の MT-01〜07、MT-20 の差し替えの確認）
import { expect, test } from '@playwright/test';
import {
  canvasWidth,
  collectErrors,
  dragOnImage,
  drop,
  fixture,
  loadImage,
  paste,
  readPixels,
  toast,
  undoButton,
  openApp,
} from './helpers';

const png = (name: string) => ({ name, type: 'image/png', base64: fixture(name) });

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('MT-01：画像の貼り付けで読み込める（既定の動作は止める）', async ({ page }) => {
  const prevented = await paste(page, [{ kind: 'file', ...png('01-transparent-text.png') }]);
  expect(prevented).toBe(true);
  await expect.poll(() => canvasWidth(page)).toBe(1200);
});

test('MT-02：text/html が先にあっても、画像を取り出して読み込む', async ({ page }) => {
  await paste(page, [
    { kind: 'text', type: 'text/html', data: '<img src="https://example.com/a.png">' },
    { kind: 'text', type: 'text/plain', data: 'https://example.com/a.png' },
    { kind: 'file', ...png('01-transparent-text.png') },
  ]);
  await expect.poll(() => canvasWidth(page)).toBe(1200);
});

test('MT-03：キャンバスの外（ヘッダー）に落としても読み込み、ページを離れない', async ({
  page,
}) => {
  const url = page.url();
  const result = await drop(page, 'header', png('01-transparent-text.png'));
  expect(result).toEqual({ overPrevented: true, dropPrevented: true });
  await expect.poll(() => canvasWidth(page)).toBe(1200);
  expect(page.url()).toBe(url);
});

test('MT-03：キャンバスの上に落としても読み込める', async ({ page }) => {
  await drop(page, 'main', png('01-transparent-text.png'));
  await expect.poll(() => canvasWidth(page)).toBe(1200);
});

test('MT-04：同じファイルをクリアの後にもう一度選べる', async ({ page }) => {
  const file = {
    name: 'a.png',
    mimeType: 'image/png',
    buffer: Buffer.from(fixture('01-transparent-text.png'), 'base64'),
  };
  await page.locator('input[type=file]').setInputFiles(file);
  await expect.poll(() => canvasWidth(page)).toBe(1200);
  await page.getByRole('button', { name: /クリア/ }).click();
  await expect(page.locator('main canvas')).toHaveCount(0);
  await page.locator('input[type=file]').setInputFiles(file);
  await expect.poll(() => canvasWidth(page)).toBe(1200);
});

test('MT-05：文字だけの貼り付けは TS-01（既定の動作は止めない）', async ({ page }) => {
  const prevented = await paste(page, [{ kind: 'text', type: 'text/plain', data: 'hello' }]);
  expect(prevented).toBe(false);
  await expect(toast(page, '画像が見つかりませんでした')).toBeVisible();
  await expect(page.locator('main canvas')).toHaveCount(0);
});

test('MT-05：BMP を落とすと TS-02', async ({ page }) => {
  await drop(page, 'main', {
    name: 'a.bmp',
    type: 'image/bmp',
    base64: fixture('02-unsupported.bmp'),
  });
  await expect(
    toast(page, 'この形式には対応していません（PNG / JPEG / WebP / GIF）'),
  ).toBeVisible();
  await expect(page.locator('main canvas')).toHaveCount(0);
});

test('MT-05：壊れた画像は TS-03', async ({ page }) => {
  await paste(page, [
    { kind: 'file', name: 'broken.png', type: 'image/png', base64: btoa('not a png') },
  ]);
  await expect(toast(page, '画像を読み込めませんでした')).toBeVisible();
});

test('MT-06：長辺 16,384px（上限ちょうど）は読み込め、16,385px は TS-04', async ({ page }) => {
  await paste(page, [{ kind: 'file', ...png('06-max-16384px.png') }]);
  await expect.poll(() => canvasWidth(page)).toBe(16384);
  await page.getByRole('button', { name: /クリア/ }).click();
  await paste(page, [{ kind: 'file', ...png('05-too-wide-16385px.png') }]);
  await expect(toast(page, '画像が大きすぎます（長辺 16,384px まで）')).toBeVisible();
  await expect(page.locator('main canvas')).toHaveCount(0);
});

test('MT-06：縦長の大きな画像（1920×12000）を読み込んで黒塗りできる', async ({ page }) => {
  await loadImage(page, 1920, 12000, 'text-on-white');
  await dragOnImage(page, { x: 90, y: 130 }, { x: 900, y: 230 });
  await expect(undoButton(page)).toBeEnabled();
});

test('MT-07：GIF は最初のコマ（赤）を表示し、TS-09', async ({ page }) => {
  await drop(page, 'main', {
    name: 'a.gif',
    type: 'image/gif',
    base64: fixture('03-animated.gif'),
  });
  await expect(toast(page, 'GIF は最初のコマだけを読み込みました')).toBeVisible();
  const [r, g, b] = await readPixels(page, 10, 10, 1, 1);
  expect([r, g, b]).toEqual([220, 40, 40]);
});

test('MT-20：編集してから次の画像を貼ると DL-01。キャンセルで元の画像、差し替えで新しい画像', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await loadImage(page, 900, 500, 'text-on-white');
  await dragOnImage(page, { x: 90, y: 130 }, { x: 850, y: 230 });
  await paste(page, [{ kind: 'file', ...png('01-transparent-text.png') }]);
  const dialog = page.getByRole('dialog', { name: '編集中の画像を差し替えますか？' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'キャンセル' })).toBeFocused();

  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await expect(dialog).toBeHidden();
  expect(await canvasWidth(page)).toBe(900);
  await expect(undoButton(page)).toBeEnabled(); // 編集は残る

  await paste(page, [{ kind: 'file', ...png('01-transparent-text.png') }]);
  await dialog.getByRole('button', { name: '差し替える' }).click();
  await expect.poll(() => canvasWidth(page)).toBe(1200);
  await expect(undoButton(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test('MT-20：ダウンロードした後なら、次の画像は確認なしで差し替わる', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  await dragOnImage(page, { x: 90, y: 130 }, { x: 850, y: 230 });
  // 黒塗りの確定（画面の更新）を待ってから保存する。待たずに押すと、保存の処理は黒塗りの前の状態を「保存した内容」として
  // 記録し、安全側に未保存のまま残す（P5 レビューで入れた仕組み）。そのため次の画像で DL-01 が出る（WebKit で発生）
  await expect(undoButton(page)).toBeEnabled();
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /ダウンロード/ }).click(),
  ]);
  // ダウンロードの開始を検知した時点では「保存済み」の更新が終わっていないことがある（WebKit）。TS-08 を待つ
  await expect(toast(page, 'redacted_image.png を保存しました')).toBeVisible();
  await paste(page, [{ kind: 'file', ...png('01-transparent-text.png') }]);
  // 失敗したときに原因を分けられるよう、DL-01 が出たら 'DL-01' を返す（出ないまま 900 なら、貼り付けが届いていない）
  await expect
    .poll(async () => ((await page.getByRole('dialog').count()) > 0 ? 'DL-01' : canvasWidth(page)))
    .toBe(1200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
