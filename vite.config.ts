import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4000,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { main: resolve(fileURLToPath(new URL('.', import.meta.url)), 'index.html'), community: resolve(fileURLToPath(new URL('.', import.meta.url)), 'community/index.html') } },
  },
});
