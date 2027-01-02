import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

/**
 * The renderer as a plain web bundle for the headless server (#73).
 * Same plugins and aliases as `vite.renderer.config.ts`; the output goes to
 * `.vite/web/`, which `src/server/config.ts` serves.
 *
 * The version is `SPUR_VERSION` when the build sets it. `package.json` says
 * 0.2.0 on every tag (only the installer CI rewrites it), so the Dockerfile
 * works the version out from the release tag with `scripts/source-revision.js
 * --version` (#106). Without it, a plain `npm run build:web` uses `package.json`.
 */
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.SPUR_VERSION?.trim() || require('./package.json').version),
  },
  css: {
    postcss: {
      plugins: [require('@tailwindcss/postcss')],
    },
  },
  resolve: {
    alias: {
      '@domain': path.resolve(__dirname, 'src/domain'),
      '@infra': path.resolve(__dirname, 'src/infrastructure'),
      '@app': path.resolve(__dirname, 'src/application'),
    },
  },
  build: {
    outDir: '.vite/web',
    emptyOutDir: true,
  },
});
