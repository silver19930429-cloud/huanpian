import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

/** 測試用：在開發伺服器上也提供 /api/notify、/api/broadcast（正式環境由 Vercel 跑 api/ 資料夾）。PUSH_DRY_RUN 時推播只寫進檔案 */
const devApi = {
  name: 'hp-dev-api',
  configureServer(server) {
    if (process.env.HP_DEV_API !== '1') return;
    // 路徑要寫死，設定檔被打包後才找得到
    const apis = { notify: () => import('./api/notify.js'), broadcast: () => import('./api/broadcast.js') };
    for (const name of Object.keys(apis)) {
      server.middlewares.use(`/api/${name}`, async (req, res) => {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        req.body = raw ? JSON.parse(raw) : {};
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); };
        const { default: handler } = await apis[name]();
        await handler(req, res);
      });
    }
  },
};

/** 每次打包的版本代號：寫進程式（__HP_BUILD__）也產生 version.json，讓開著舊版的人知道要更新（src/update.js） */
const BUILD_ID = process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now());
const versionFile = {
  name: 'hp-version',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [devApi, versionFile],
  define: { __HP_BUILD__: JSON.stringify(BUILD_ID) },
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  // 預覽版（npm run build:preview）：相對路徑、字體改從 Google Fonts 載入，固定展示模式
  ...(mode === 'preview' && {
    base: './',
    resolve: { alias: [{ find: /^\.\/fonts\.js$/, replacement: fileURLToPath(new URL('./src/fonts-google.js', import.meta.url)) }] },
  }),
  test: { include: ['tests/unit/**/*.test.js'] },
}));
