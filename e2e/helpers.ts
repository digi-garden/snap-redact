// E2E の共通の処理。単体テスト（jsdom）では Canvas の画素を見られないため、実際のブラウザで描画結果を確かめる（docs/06 の 4.2）。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';

export type Draw = 'text-on-white' | 'text-on-transparent';

/** ページの中で PNG を作り、ファイル選択（EmptyState の input）から読み込ませる */
export async function loadImage(page: Page, width: number, height: number, draw: Draw) {
  const base64 = await page.evaluate(
    async ({ width, height, draw }) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const g = c.getContext('2d')!;
      if (draw === 'text-on-white') {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, width, height);
        g.fillStyle = '#cc0000';
      } else {
        g.fillStyle = '#000000'; // 背景は透明のまま
      }
      g.font = 'bold 64px sans-serif';
      g.fillText('SECRET-TOKEN-1234', 100, 200);
      const blob = await new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b!), 'image/png'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (const b of bytes) s += String.fromCharCode(b);
      return btoa(s);
    },
    { width, height, draw },
  );
  await page.locator('input[type=file]').setInputFiles({
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  });
  await expect(page.locator('main canvas')).toHaveJSProperty('width', width);
}

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * 原寸の座標で、キャンバスの上をドラッグする。
 * ブラウザが実際に受け取った座標（丸められることがある）から、アプリと同じ計算（docs/02 の 3.5）で
 * 確定した範囲を求めて返す。
 */
export async function dragOnImage(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: { beforeUp?: () => Promise<void> } = {},
): Promise<Rect> {
  const canvas = page.locator('main canvas');
  await canvas.evaluate((c: HTMLCanvasElement) => {
    const log: { x: number; y: number }[] = [];
    (c as HTMLCanvasElement & { pointerLog?: typeof log }).pointerLog = log;
    for (const type of ['pointerdown', 'pointerup'] as const) {
      c.addEventListener(type, (e) => log.push({ x: e.clientX, y: e.clientY }));
    }
  });
  const box = (await canvas.boundingBox())!;
  const width = await canvas.evaluate((c: HTMLCanvasElement) => c.width);
  const scale = box.width / width;
  await page.mouse.move(box.x + from.x * scale, box.y + from.y * scale);
  await page.mouse.down();
  await page.mouse.move(box.x + to.x * scale, box.y + to.y * scale, { steps: 5 });
  await options.beforeUp?.();
  await page.mouse.up();

  return canvas.evaluate((c: HTMLCanvasElement) => {
    const log = (c as HTMLCanvasElement & { pointerLog?: { x: number; y: number }[] }).pointerLog!;
    const r = c.getBoundingClientRect();
    const toImage = (p: { x: number; y: number }) => ({
      x: ((p.x - r.left) * c.width) / r.width,
      y: ((p.y - r.top) * c.height) / r.height,
    });
    const a = toImage(log[0]!);
    const b = toImage(log[log.length - 1]!);
    const left = Math.max(0, Math.floor(Math.min(a.x, b.x)));
    const top = Math.max(0, Math.floor(Math.min(a.y, b.y)));
    const right = Math.min(c.width, Math.ceil(Math.max(a.x, b.x)));
    const bottom = Math.min(c.height, Math.ceil(Math.max(a.y, b.y)));
    return { x: left, y: top, w: right - left, h: bottom - top };
  });
}

/** 範囲の画素を [r, g, b, a] の配列で返す */
export function readPixels(page: Page, x: number, y: number, w: number, h: number) {
  return page
    .locator('main canvas')
    .evaluate(
      (c: HTMLCanvasElement, r) =>
        Array.from(c.getContext('2d')!.getImageData(r.x, r.y, r.w, r.h).data),
      { x, y, w, h },
    );
}

/** Canvas 全体の画素のハッシュ（元に戻したかの比較用） */
export function hashCanvas(page: Page) {
  return page.locator('main canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i++) h = (Math.imul(h, 31) + (d[i] ?? 0)) | 0;
    return h;
  });
}

export const undoButton = (page: Page) => page.getByRole('button', { name: /元に戻す/ });

/** PNG のチャンクの種類を順に返す（メタデータが入っていないかの確認用） */
export function pngChunkTypes(buf: Buffer): string[] {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  expect([...buf.subarray(0, 8)]).toEqual(signature);
  const types: string[] = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    types.push(buf.toString('ascii', offset + 4, offset + 8));
    offset += 12 + length;
  }
  return types;
}

/** e2e/fixtures のテスト画像を base64 で読む（どれも架空のデータで作ったもの） */
export function fixture(name: string): string {
  return readFileSync(join(import.meta.dirname, 'fixtures', name)).toString('base64');
}

export type FileSpec = { name: string; type: string; base64: string };

/**
 * 貼り付けを再現する。OS のクリップボードを通さず、DataTransfer を持った paste イベントを document に送る
 * （ブラウザごとの ClipboardEvent の作り方の差を避けるため、clipboardData はプロパティとして付ける）。
 * items の順番も再現できる（例：text/html が先、画像が後）
 */
export async function paste(
  page: Page,
  items: ({ kind: 'text'; type: string; data: string } | ({ kind: 'file' } & FileSpec))[],
) {
  return page.evaluate((items) => {
    const dt = new DataTransfer();
    for (const item of items) {
      if (item.kind === 'text') dt.setData(item.type, item.data);
      else {
        const bytes = Uint8Array.from(atob(item.base64), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], item.name, { type: item.type }));
      }
    }
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: dt });
    document.dispatchEvent(event);
    return event.defaultPrevented;
  }, items);
}

/** ファイルのドロップを再現する。target の要素に dragenter → dragover → drop を送る（window まで伝わる） */
export async function drop(page: Page, selector: string, file: FileSpec) {
  return page.evaluate(
    ({ selector, file }) => {
      const target = document.querySelector(selector)!;
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], file.name, { type: file.type }));
      const send = (type: string) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'dataTransfer', { value: dt });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      send('dragenter');
      const overPrevented = send('dragover');
      const dropPrevented = send('drop');
      return { overPrevented, dropPrevented };
    },
    { selector, file },
  );
}

/** トースト（画面に出るボタン）。読み上げ用の領域にも同じ文があるので、ボタンに絞る */
export const toast = (page: Page, text: string) => page.getByRole('button', { name: text });

/** ページで起きたエラー（Console の error と例外）を集める */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** 読み込み済みの画像の幅（未読み込みなら null） */
export function canvasWidth(page: Page) {
  return page
    .locator('main canvas')
    .evaluate((c: HTMLCanvasElement) => c.width)
    .catch(() => null);
}

/**
 * ページを開き、アプリがイベントを受け付けるようになるまで待つ。
 * 貼り付け・ドロップの購読は React の useEffect（描画の後）で始まるため、開いた直後に送ると届かないことがある（WebKit で発生）
 */
export async function openApp(page: Page, url = './') {
  const response = await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: 'Snap-Redact' })).toBeVisible();
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))),
  );
  return response;
}
