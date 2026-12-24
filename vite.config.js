import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

/** 測試用：在開發伺服器上也提供 /api/notify、/api/broadcast、/api/feedback、/api/delete-account 和分享連結 /p/（正式環境由 Vercel 跑 api/ 資料夾）。PUSH_DRY_RUN 時推播只寫進檔案 */
const devApi = {
  name: 'hp-dev-api',
  configureServer(server) {
    if (process.env.HP_DEV_API !== '1') return;
    // 路徑要寫死，設定檔被打包後才找得到
    const apis = { notify: () => import('./api/notify.js'), broadcast: () => import('./api/broadcast.js'), feedback: () => import('./api/feedback.js'), 'delete-account': () => import('./api/delete-account.js') };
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
    // 分享連結：/p/代號 和預覽圖
    const share = (load) => async (req, res) => {
      const u = new URL(req.originalUrl, 'http://x');
      req.query = { id: u.searchParams.get('id') || u.pathname.replace(/^\/p\//, '') };
      const { default: handler } = await load();
      await handler(req, res);
    };
    server.middlewares.use('/api/share-image', share(() => import('./api/share-image.js')));
    server.middlewares.use('/p/', share(() => import('./api/share.js')));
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

/** 字體只留 woff2：能跑這個網站的瀏覽器都支援，不用再帶舊格式 woff */
const woff2Only = {
  name: 'hp-woff2-only',
  enforce: 'pre',
  transform(code, id) {
    if (/@fontsource\/.*\.css$/.test(id)) return code.replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '');
  },
};

/** 正式模式：先跟 Google 的主機連好線，並提早下載 Firebase 程式，不用等主程式跑起來才開始 */
const earlyFirebase = (on) => ({
  name: 'hp-early-firebase',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      if (!on) return html;
      const chunk = Object.values(bundle).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith('/src/store/firebase.js'));
      if (!chunk) throw new Error('hp-early-firebase：找不到 Firebase 的程式檔');
      const link = (attrs) => ({ tag: 'link', attrs: { ...attrs, crossorigin: true }, injectTo: 'head' });
      return [
        link({ rel: 'preconnect', href: 'https://firestore.googleapis.com' }),
        link({ rel: 'preconnect', href: 'https://identitytoolkit.googleapis.com' }),
        link({ rel: 'modulepreload', href: `/${chunk.fileName}` }),
      ];
    },
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [devApi, versionFile, woff2Only,
    earlyFirebase(mode !== 'preview' && !!loadEnv(mode, process.cwd(), 'VITE_').VITE_FIREBASE_API_KEY)],
  define: { __HP_BUILD__: JSON.stringify(BUILD_ID) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700,
    // 小字體檔不要塞進 CSS，用到才下載
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
  // 預覽版（npm run build:preview）：相對路徑、字體改從 Google Fonts 載入，固定展示模式
  ...(mode === 'preview' && {
    base: './',
    resolve: { alias: [{ find: /^\.\/fonts\.js$/, replacement: fileURLToPath(new URL('./src/fonts-google.js', import.meta.url)) }] },
  }),
  test: { include: ['tests/unit/**/*.test.js'] },
}));
