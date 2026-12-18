import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite's dev server and preview server provide SPA fallback for client-side routes.
// In production on Render Static Sites, the rewrite rule in render.yaml handles it.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
  build: {
    rollupOptions: {
      output: {
        // Split large third-party libraries into cacheable chunks.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            /[\\/]node_modules[\\/](recharts|recharts-scale|react-smooth|victory-vendor|d3-[^\\/]+|internmap|decimal\.js-light|eventemitter3|lodash)[\\/]/.test(
              id,
            )
          ) {
            return 'charts';
          }
          return 'vendor';
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    css: false,
  },
} as Parameters<typeof defineConfig>[0] & { test: Record<string, unknown> });
