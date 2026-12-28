import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default defineConfig({
  plugins: [react(), nodePolyfills({include:['buffer','crypto','stream','util','events','process']})],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    // Every browser that can draw the city preloads modules by itself; without this the two pages share a helper file that the Terminal would also carry.
    modulePreload: { polyfill: false },
    // The city is a page of its own, so neither side carries the other's code.
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        city: path.resolve(__dirname, 'city.html'),
      },
    },
  },
  server: {
    // Local only: the dev server can read project files, so other devices must not reach it.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
