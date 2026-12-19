import { defineConfig } from 'vite';

/**
 * The container's outbound proxy (#74), one Node file at `.vite/egress/main.cjs`.
 * It uses only Node's own modules, so its image needs no `node_modules`.
 */
export default defineConfig({
  build: {
    ssr: 'src/server/egress/main.ts',
    outDir: '.vite/egress',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'main.cjs' } },
  },
});
