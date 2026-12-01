import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'safari15',
    rollupOptions: { output: { manualChunks: { three: ['three'] } } }
  }
});
