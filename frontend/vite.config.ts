import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Preview the built UI against an already-running loopback Docker demo.
const demoPort = process.env.SENTINELIQ_DEMO_PORT;
if (demoPort && (!/^\d{1,5}$/.test(demoPort) || Number(demoPort) < 1 || Number(demoPort) > 65535)) {
  throw new Error('SENTINELIQ_DEMO_PORT must be a valid local port');
}

export default defineConfig({
  plugins: [react()],
  preview: {
    host: '127.0.0.1',
    proxy: demoPort ? { '/api': { target: 'http://127.0.0.1:' + demoPort, changeOrigin: true } } : undefined,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
  build: {
    // Spring permits same-origin fonts and blocks inline data URLs.
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|react-router(-dom)?)[\\/]/ },
            { name: 'charts', test: /node_modules[\\/]recharts[\\/]/ },
            { name: 'query', test: /node_modules[\\/]@tanstack[\\/]/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
