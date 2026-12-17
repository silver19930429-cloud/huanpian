import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  // 預覽版（npm run build:preview）：相對路徑、字體改從 Google Fonts 載入，固定展示模式
  ...(mode === 'preview' && {
    base: './',
    resolve: { alias: [{ find: /^\.\/fonts\.js$/, replacement: fileURLToPath(new URL('./src/fonts-google.js', import.meta.url)) }] },
  }),
  test: { include: ['tests/unit/**/*.test.js'] },
}));
