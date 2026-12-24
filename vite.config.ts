import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const copyRootConfigPlugin = (): Plugin => {
  const srcPath = path.resolve(import.meta.dirname, 'config.json');
  return {
    name: 'copy-root-config',
    configureServer(server) {
      server.middlewares.use('/config.json', (_req, res, next) => {
        if (!fs.existsSync(srcPath)) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        fs.createReadStream(srcPath).pipe(res);
      });
    },
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname, 'dist');
      if (fs.existsSync(srcPath) && fs.existsSync(distDir)) {
        fs.copyFileSync(srcPath, path.join(distDir, 'config.json'));
      }
    },
  };
};

export default defineConfig({
  base: './',
  plugins: [copyRootConfigPlugin()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: {
    host: true,
    port: 5173,
    open: false,
  },
});
