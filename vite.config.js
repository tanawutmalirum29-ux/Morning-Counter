import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    modulePreload: false,
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 850,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } }
  },
  server: { host: '0.0.0.0', allowedHosts: true }
});
