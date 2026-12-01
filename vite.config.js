import { defineConfig } from 'vite';

// The site is served from https://<user>.github.io/parselab/
export default defineConfig({
  base: './',
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
});
