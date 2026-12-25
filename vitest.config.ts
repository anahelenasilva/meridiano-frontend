import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // Each file still gets a fresh global scope, but a worker keeps its process
    // and its compiled modules between files. Not vmThreads: setting
    // process.env.TZ in a worker thread does not change the zone, so pinZone
    // would pin nothing.
    pool: 'vmForks',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}', '.sandcastle/agent-workflows/**/*.test.ts', 'e2e/**/*.test.ts', 'deploy/**/*.test.ts'],
  },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
});
