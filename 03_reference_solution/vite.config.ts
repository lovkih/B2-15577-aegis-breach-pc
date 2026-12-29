import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/playcanvas')) {
            return 'playcanvas-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
