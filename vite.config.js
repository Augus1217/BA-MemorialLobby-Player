import { defineConfig } from 'vite';
import { readFileSync, writeFileSync, createReadStream, statSync } from 'fs';
import { resolve, join } from 'path';
import { createHash } from 'crypto';

// 2026-12-22：標題畫面右上「Ver : x.y.z」用 build 時版本號（dev／Pages／桌面打包同一來源）。
const PKG = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'));

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(PKG.version) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
    // assets/ 有 6.6 萬個檔（spine/語音/圖片…），全部由下方 serve-assets-dir middleware
    // 直讀、執行期 fetch——不需 HMR。排除後 chokidar 壓力驟減（dev server 偶發無預警
    // 死亡的主嫌）；renderer/ 與 index.html 等程式碼照常熱更新。
    watch: { ignored: ['**/assets/**', '**/dist/**', '**/build/**', '**/docs/**', '**/scripts/**'] },
  },
  plugins: [{
    // 2026-12-31 CI 修：vendor/blue-archive-touch-effect/renderer.js 以 `?url` 匯入
    // assets/clickfx/FX_TEX_*.png（官方素材、.gitignore 不入 repo）。CI checkout 沒有這些檔，
    // vite build 會 resolve 失敗；且 ?url 會把官方貼圖 emit 進 public dist（違反「官方素材不進
    // Pages」）。改由 runtime 相對路徑載入：dev 由 serve-assets-dir 提供、Pages 由 core pack
    // 的 SW cache 提供、桌面版由包內 assets/ 提供。
    name: 'clickfx-runtime-url',
    enforce: 'pre',
    resolveId(source) {
      const m = /(?:^|\/)assets\/clickfx\/(FX_TEX_[^/]+\.png)\?url$/.exec(source);
      if (m) return `\0clickfx-runtime-url:${m[1]}`;
      return null;
    },
    load(id) {
      if (id.startsWith('\0clickfx-runtime-url:')) {
        const name = id.slice('\0clickfx-runtime-url:'.length);
        return `export default './assets/clickfx/${name}';`;
      }
      return null;
    },
  }, {
    name: 'serve-assets-dir',
    configureServer(server) {
      const assetsDir = resolve(__dirname, 'assets');
      server.middlewares.use((req, res, next) => {
        if (req.url && req.url.startsWith('/assets/')) {
          const fp = join(assetsDir, decodeURIComponent(req.url.slice(8)));
          try {
            if (statSync(fp).isFile()) {
              const ext = fp.split('.').pop().toLowerCase();
              const types = {
                mp4: 'video/mp4', webm: 'video/webm', ogg: 'audio/ogg', png: 'image/png',
                jpg: 'image/jpeg', webp: 'image/webp', json: 'application/json',
                js: 'application/javascript', css: 'text/css', svg: 'image/svg+xml',
                atlas: 'text/plain', skel: 'application/octet-stream',
              };
              res.setHeader('Content-Type', types[ext] || 'application/octet-stream');
              createReadStream(fp).pipe(res);
              return;
            }
          } catch {}
        }
        next();
      });
    },
  }, {
    name: 'copy-sw-root',
    // ba-web 的 Service Worker 必須在站點根（scope 涵蓋整個 Pages 子路徑）
    generateBundle() {
      try {
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: readFileSync(resolve(__dirname, 'renderer', 'sw.js'), 'utf-8'),
        });
      } catch (e) {
        console.warn('[build] copy sw.js failed:', e.message);
      }
    },
  }, {
    name: 'copy-favicon',
    generateBundle() {
      try {
        this.emitFile({
          type: 'asset',
          fileName: 'favicon.ico',
          source: readFileSync(resolve(__dirname, 'favicon.ico')),
        });
      } catch (e) {
        console.warn('[build] copy favicon failed:', e.message);
      }
    },
  }, {
    name: 'copy-root-index',
    closeBundle() {
      const src = resolve(__dirname, 'dist', 'index.html');
      const dst = resolve(__dirname, 'index.prod.html');
      try {
        let html = readFileSync(src, 'utf-8');
        html = html.split('./assets/').join('./dist/assets/');
        // 產物檔防呆：手改它會被下次 build 蓋掉，一律改 index.html
        html = '<!-- GENERATED from index.html by `vite build` — DO NOT EDIT DIRECTLY -->\n' + html;
        writeFileSync(dst, html);
        console.log('[build] dist/index.html -> index.prod.html');
      } catch (e) {
        console.warn('[build] Failed to copy index.html:', e.message);
      }
    },
  }, {
    name: 'inject-csp-hashes',
    // index.html 有兩段 inline script；CSP 以 sha256 白名單放行（不用
    // 'unsafe-inline'）。在最終 HTML 上計算，dev server 與 build 都套用。
    // 注意：CSP meta 必須排在這些 script 之前，index.html 已放在 <head> 開頭。
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [];
        for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
          if (!m[1].trim()) continue;
          hashes.push(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
        }
        return html.split('__CSP_SCRIPT_SRC__').join(hashes.join(' '));
      },
    },
  }],
});
