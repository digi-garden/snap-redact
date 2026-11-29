// 編集（黒塗り・モザイク・元に戻す）と出力（ダウンロード・コピー）の確認
import { expect, test } from '@playwright/test';
import {
  canvasWidth,
  dragOnImage,
  fixture,
  hashCanvas,
  paste,
  loadImage,
  pngChunkTypes,
  readPixels,
  undoButton,
  openApp,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('黒塗り：範囲の画素はすべて不透明の黒、元に戻すと元の画像に戻る', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  const original = await hashCanvas(page);

  // 文字（x 100〜約 750、y 約 150〜215）を覆う
  await dragOnImage(page, { x: 90, y: 130 }, { x: 850, y: 230 });
  await expect(undoButton(page)).toBeEnabled();

  const px = await readPixels(page, 0, 0, 900, 500);
  let black = 0;
  let red = 0;
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b, a] = [px[i]!, px[i + 1]!, px[i + 2]!, px[i + 3]!];
    if (r === 0 && g === 0 && b === 0 && a === 255) black++;
    else if (r > g + 30) red++; // 文字の色（縁の中間色を含む）
  }
  expect(black).toBeGreaterThan(0);
  expect(red).toBe(0); // 文字の画素が残っていない

  await undoButton(page).click();
  await expect(undoButton(page)).toBeDisabled();
  expect(await hashCanvas(page)).toBe(original);
});

test('モザイク（透過 PNG）：ブロックごとに単色になり、文字の形が残らない', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-transparent');
  await page.keyboard.press('m');
  await expect(page.getByText('文字には黒塗りを推奨')).toBeVisible();

  const rect = await dragOnImage(page, { x: 90, y: 130 }, { x: 850, y: 230 });
  await expect(undoButton(page)).toBeEnabled();

  // 作業用 Canvas の1画素が、範囲の中の1ブロックになる（ブロックの大きさ 16 = max(16, round(500 × 0.02))）。
  // ブロックの境目は小数になりうるので、各ブロックの内側（境目から 1px 離した部分）が単色かを確かめる
  const block = 16;
  const cols = Math.ceil(rect.w / block);
  const rows = Math.ceil(rect.h / block);
  const px = await readPixels(page, rect.x, rect.y, rect.w, rect.h);
  let nonUniform = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = Math.ceil((col * rect.w) / cols) + 1;
      const x1 = Math.floor(((col + 1) * rect.w) / cols) - 1;
      const y0 = Math.ceil((row * rect.h) / rows) + 1;
      const y1 = Math.floor(((row + 1) * rect.h) / rows) - 1;
      const first = (y0 * rect.w + x0) * 4;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * rect.w + x) * 4;
          if ([0, 1, 2, 3].some((k) => px[i + k] !== px[first + k])) nonUniform++;
        }
      }
    }
  }
  expect(nonUniform).toBe(0);

  // 範囲の外に文字の画素が残っていない（透明のまま）
  const all = await readPixels(page, 0, 0, 900, 500);
  let outside = 0;
  for (let i = 0; i < all.length; i += 4) {
    const p = i / 4;
    const x = p % 900;
    const y = Math.floor(p / 900);
    const inside = x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
    if (!inside && all[i + 3]! > 0) outside++;
  }
  expect(outside).toBe(0);
});

test('ドラッグ中の Esc で破棄すると、何も記録しない', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  const original = await hashCanvas(page);
  await dragOnImage(
    page,
    { x: 90, y: 130 },
    { x: 850, y: 230 },
    {
      beforeUp: async () => {
        await expect(page.getByTestId('selection')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('selection')).toHaveCount(0);
      },
    },
  );
  await expect(undoButton(page)).toBeDisabled();
  expect(await hashCanvas(page)).toBe(original);
});

test('ダウンロード：redacted_image.png で、画面と同じ画素、メタデータなし', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  await dragOnImage(page, { x: 90, y: 130 }, { x: 850, y: 230 });
  await expect(undoButton(page)).toBeEnabled();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /ダウンロード/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('redacted_image.png');
  await expect(
    page.getByRole('button', { name: 'redacted_image.png を保存しました' }),
  ).toBeVisible(); // トースト

  const path = await download.path();
  const { readFile } = await import('node:fs/promises');
  const file = await readFile(path);

  // 撮影情報・位置・文字列などのメタデータを入れるチャンクがない。
  // 色や画素の形式を表すチャンク（sRGB・pHYs や、WebKit が付ける sBIT など）は個人の情報を含まないので許す
  const types = pngChunkTypes(file);
  expect(types[0]).toBe('IHDR');
  expect(types.at(-1)).toBe('IEND');
  expect(types.filter((t) => ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(t))).toEqual([]);

  // 保存したファイルをデコードし、画面の Canvas と画素が一致する
  const same = await page.locator('main canvas').evaluate(async (c: HTMLCanvasElement, b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const check = document.createElement('canvas');
    check.width = bitmap.width;
    check.height = bitmap.height;
    const g = check.getContext('2d')!;
    g.drawImage(bitmap, 0, 0);
    const a = g.getImageData(0, 0, check.width, check.height).data;
    const b = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    if (check.width !== c.width || check.height !== c.height) return 'size';
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `diff at ${i}`;
    return 'same';
  }, file.toString('base64'));
  expect(same).toBe('same');
});

test.describe('コピー（Chromium のみ）', () => {
  // WebKit の Playwright はクリップボードへの書き込みの権限を与えられないため、Chromium だけで確かめる。
  // ページからの読み出しは Permissions-Policy（clipboard-read=()）で止めているので、書き込みの成功（TS-06）までを確かめる。
  // 貼り付け先での表示（MT-16）は手で確かめる
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium のみ');

  test('ボタンと Ctrl+C でコピーでき、TS-06 が出る', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-write']);
    await loadImage(page, 900, 500, 'text-on-white');
    await dragOnImage(page, { x: 90, y: 130 }, { x: 850, y: 230 });

    const toast = page.getByRole('button', { name: 'コピーしました。そのまま貼り付けできます' });
    await page.getByRole('button', { name: /画像をコピー/ }).click();
    await expect(toast).toBeVisible();
    await toast.click(); // 閉じる
    await expect(toast).toBeHidden(); // Ctrl+C の結果と取り違えないように、一度消えたことを確かめる

    await page.locator('body').click({ position: { x: 5, y: 5 } }); // ボタンからフォーカスを外す
    await page.keyboard.press('Control+c');
    await expect(toast).toBeVisible();
  });
});

test('MT-09：高さ 2px ほどの細い範囲も黒塗りできる', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  const rect = await dragOnImage(page, { x: 100, y: 300 }, { x: 700, y: 302 });
  expect(rect.h).toBeLessThanOrEqual(4);
  await expect(undoButton(page)).toBeEnabled();
  const px = await readPixels(page, 300, rect.y, 1, 1);
  expect(px).toEqual([0, 0, 0, 255]);
});

test('MT-12：Ctrl+Z とボタンで1件ずつ戻り、クリアで最初の画面に戻る', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  const original = await hashCanvas(page);
  const states: number[] = [original];
  for (const y of [100, 200, 300]) {
    await dragOnImage(page, { x: 100, y }, { x: 600, y: y + 40 });
    states.push(await hashCanvas(page));
  }
  await page.keyboard.press('Control+z');
  expect(await hashCanvas(page)).toBe(states[2]);
  await undoButton(page).click();
  expect(await hashCanvas(page)).toBe(states[1]);
  await page.keyboard.press('Control+z');
  expect(await hashCanvas(page)).toBe(original);
  await expect(undoButton(page)).toBeDisabled();

  await page.getByRole('button', { name: /クリア/ }).click();
  await expect(page.locator('main canvas')).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(1); // 最初の画面
});

test('MT-13：ドラッグ中の B・Ctrl+C・貼り付けは何も起きない', async ({ page }) => {
  await loadImage(page, 900, 500, 'text-on-white');
  const fillButton = page.getByRole('button', { name: /黒塗り/ });
  await dragOnImage(
    page,
    { x: 90, y: 130 },
    { x: 850, y: 230 },
    {
      beforeUp: async () => {
        await page.keyboard.press('m');
        await page.keyboard.press('Control+c');
        await paste(page, [
          {
            kind: 'file',
            ...{ name: 'b.png', type: 'image/png', base64: fixture('01-transparent-text.png') },
          },
        ]);
        await expect(fillButton).toHaveAttribute('aria-pressed', 'true'); // モードは変わらない
      },
    },
  );
  await expect(
    page.getByRole('button', { name: 'コピーしました。そのまま貼り付けできます' }),
  ).toHaveCount(0);
  expect(await canvasWidth(page)).toBe(900); // 差し替わっていない
  await expect(undoButton(page)).toBeEnabled(); // ドラッグそのものは確定する
});

test('MT-14：4K・操作 20 件（モザイク 10 件を含む）から元に戻す時間', async ({
  page,
}, testInfo) => {
  await loadImage(page, 3840, 2160, 'text-on-white');
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press(i % 2 ? 'm' : 'b');
    await dragOnImage(
      page,
      { x: 100 + (i % 2) * 1800, y: 80 + i * 100 },
      { x: 1700 + (i % 2) * 1800, y: 150 + i * 100 },
    );
  }
  // keydown の処理（描き直し）は同期なので、dispatchEvent の前後の時間で測る
  const ms = await page.evaluate(() => {
    const start = performance.now();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    return performance.now() - start;
  });
  testInfo.annotations.push({
    type: 'MT-14',
    description: `4K・操作 19 件の描き直し：${ms.toFixed(1)}ms`,
  });
  console.log(`[MT-14] ${testInfo.project.name}: ${ms.toFixed(1)}ms`);
  // 基準は開発ビルドで 100ms（06 の MT-14）。CI のマシンは遅く、ブラウザによっては描画が GPU で後から行われるため、
  // ここでは大きく外れたときだけ失敗にする。CI の Linux の WebKit は GPU を使わず描くため 300〜600ms とばらつく
  // （Chromium・Firefox は 7〜40ms）。本物の Safari の体感は、人が確かめる項目（チェックリストの 手-4）で見る
  const limit = testInfo.project.name === 'webkit' ? 2000 : 500;
  expect(ms).toBeLessThan(limit);
});

test('MT-17：文字を選んでいるときの Ctrl+C は、画像をコピーしない（既定のコピーのまま）', async ({
  page,
}) => {
  await loadImage(page, 900, 500, 'text-on-white');
  const heading = page.getByRole('heading', { name: 'Snap-Redact の用途・使い方・よくある質問' });
  await heading.selectText();
  const prevented = await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', {
      key: 'c',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
  await expect(
    page.getByRole('button', { name: 'コピーしました。そのまま貼り付けできます' }),
  ).toHaveCount(0);
});

test('MT-19：位置情報付きの JPEG から書き出した PNG に、EXIF・GPS が残らない', async ({ page }) => {
  const jpeg = Buffer.from(fixture('04-gps.jpg'), 'base64');
  expect(jpeg.includes(Buffer.from('Snap-Redact Test'))).toBe(true); // 元の JPEG には機種名がある
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'gps.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect.poll(() => canvasWidth(page)).toBe(1280);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /ダウンロード/ }).click(),
  ]);
  const { readFile } = await import('node:fs/promises');
  const file = await readFile(await download.path());
  expect(
    pngChunkTypes(file).filter((t) => ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(t)),
  ).toEqual([]);
  expect(file.includes(Buffer.from('Snap-Redact Test'))).toBe(false);
  expect(file.includes(Buffer.from('Exif'))).toBe(false);
});
