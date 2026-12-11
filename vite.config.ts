import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // es2022: pdfjs-dist 4.x ships top-level await in its bundle, which
  // esbuild refuses to transpile for the default es2020 target.
  // Top-level await in modules is supported by every modern browser
  // (Chrome 89+, Safari 15+, Firefox 89+).
  build: {
    target: 'es2022',
  },
});
