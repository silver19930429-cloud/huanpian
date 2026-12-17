// 用 Firebase 模擬器跑真正的 Firebase 版本（npm run test:e2e:firebase）
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e-firebase',
  timeout: 90_000,
  outputDir: 'test-results',
  use: { baseURL: 'http://127.0.0.1:5198', channel: 'chrome', viewport: { width: 375, height: 812 }, isMobile: true },
  webServer: {
    command: 'npx vite --port 5198 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:5198',
    reuseExistingServer: false,
    env: {
      VITE_USE_EMULATOR: '1',
      HP_DEV_API: '1',
      PUSH_DRY_RUN: '/dev/null',
      VITE_FIREBASE_API_KEY: 'fake-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-huanpian.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-huanpian',
      VITE_FIREBASE_APP_ID: 'fake-app-id',
    },
  },
});
