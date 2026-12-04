import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

// The local copy of the CDN (a symlink to the data pipeline's output, ignored
// by git), served at /cdn-local by the dev and preview servers the way GitHub
// Pages serves the real one: files as they are on disk, never compressed on
// the fly (the app inflates .gz itself).
const LOCAL = '.cdn-local';
const ROUTE = '/cdn-local';

function localCdn() {
  const serve = (req, res, next) => {
    if (!existsSync(LOCAL)) return next();
    const root = realpathSync(LOCAL);
    const file = join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    createReadStream(file).pipe(res);
  };
  return {
    name: 'local-cdn',
    configureServer(server) {
      server.middlewares.use(ROUTE, serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(ROUTE, serve);
    },
  };
}

export default defineConfig(({ command }) => {
  // `pnpm dev` reads the local copy when there is one, without any setting.
  if (command === 'serve' && !process.env.VITE_CDN && existsSync(LOCAL)) process.env.VITE_CDN = ROUTE;
  return {
    // GitHub Pages serves the project at /osailor/, the dev server at the root.
    base: process.env.NODE_ENV === 'production' ? '/osailor/' : '/',
    publicDir: 'public',
    plugins: [tailwindcss(), localCdn()],
    server: { port: 3001 },
  };
});
