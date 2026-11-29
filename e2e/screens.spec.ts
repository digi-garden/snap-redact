// 見た目の記録。ブラウザごとの画面を playwright-screens/ に保存し、CI では成果物としてダウンロードできるようにする。
// 自動では判定しない（崩れがないかを人が眺めるためのもの）
import { test } from '@playwright/test';
import { dragOnImage, loadImage, openApp } from './helpers';

test('画面の記録（空・編集中・ダイアログ・ページ全体）', async ({ page }, testInfo) => {
  const shot = (name: string, fullPage = false) =>
    page.screenshot({ path: `playwright-screens/${testInfo.project.name}-${name}.png`, fullPage });
  await openApp(page);
  await shot('1-empty');
  await loadImage(page, 1600, 900, 'text-on-white');
  await dragOnImage(page, { x: 90, y: 130 }, { x: 800, y: 230 });
  await page.keyboard.press('m');
  await dragOnImage(page, { x: 90, y: 300 }, { x: 800, y: 400 });
  await shot('2-editing');
  await page.getByRole('button', { name: /外部通信ブロック中/ }).click();
  await shot('3-verify-dialog');
  await page.keyboard.press('Escape');
  await shot('4-full-page', true);
});
