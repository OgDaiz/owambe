import { defineConfig } from 'vite';

// base './' so the build works from any sub-path (e.g. GitHub Pages /owambe/)
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
