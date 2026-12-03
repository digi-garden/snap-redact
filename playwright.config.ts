// ブラウザでの動作確認（E2E）。設計：docs/05-devenv-cicd.md 5.3、docs/06-test-design.md 4.2
// - 既定：本番と同じビルドを vite preview（deploy/_headers の CSP 付き）で配信して確かめる
// - BASE_URL を指定すると、デプロイ済みの URL（Pages の本番ホストや公開 URL）に対して同じテストを流す
//   例：BASE_URL=https://snap-redact.pages.dev/snap-redact/ npx playwright test
// - CI では WebKit（Safari 系）・Chromium・Firefox で動かす。手元で Chrome を使うときは CHROME_PATH を指定する
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}/snap-redact/`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // デプロイ済みの URL（デプロイ後・毎日の実行）だけ1回やり直す。WebKit のまれなタイミングの揺れで誤って通知しないため。
  // やり直して通ったテストは、結果に flaky として残る。PR の E2E はやり直さない（揺れも含めて直す対象にする）
  retries: process.env.BASE_URL ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1280, height: 800 },
  },
  projects: [
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        ...(process.env.CHROME_PATH
          ? { launchOptions: { executablePath: process.env.CHROME_PATH } }
          : {}),
      },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } },
    },
  ],
  // デプロイ済みの URL を相手にするときは、手元のサーバーを立てない
  webServer: process.env.BASE_URL
    ? undefined
    : {
        // ビルドは事前に行う（npm run build）。ここでは配信だけ
        command: `npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}/snap-redact/`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
