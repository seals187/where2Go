import { defineConfig } from 'vitest/config';
// Version aus package.json, wird beim Bauen fest in die Seite geschrieben (Anzeige im Bedienfeld)
import { version } from './package.json';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
  },
});
