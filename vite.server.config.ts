import { defineConfig } from 'vite';
import path from 'path';

/**
 * The headless server (#73), built as one Node bundle at `.vite/server/main.cjs`.
 * Dependencies stay external (the image installs them); `better-sqlite3` is a
 * native module and must be built for Node's ABI, not Electron's.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@domain': path.resolve(__dirname, 'src/domain'),
      '@infra': path.resolve(__dirname, 'src/infrastructure'),
      '@app': path.resolve(__dirname, 'src/application'),
    },
  },
  build: {
    ssr: 'src/server/main.ts',
    outDir: '.vite/server',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: true,
    minify: false,
    rollupOptions: {
      external: ['better-sqlite3', 'archiver', 'undici', 'ws'],
      output: { format: 'cjs', entryFileNames: 'main.cjs' },
    },
  },
});
