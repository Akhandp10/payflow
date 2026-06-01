import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const backend = 'http://localhost:8080';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    // Same paths as nginx.conf, so the browser always talks to one address and needs no CORS
    proxy: { '/auth': backend, '/dashboard': backend, '/checkout': backend },
  },
  test: {
    environment: 'jsdom',
    testTimeout: 20_000,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/browser.ts', './src/test/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
