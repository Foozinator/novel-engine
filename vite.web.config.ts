import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

/**
 * The renderer as a plain web bundle for the headless server (#73).
 * Same plugins, aliases and version define as `vite.renderer.config.ts`;
 * the output goes to `.vite/web/`, which `src/server/config.ts` serves.
 */
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(require('./package.json').version),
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
