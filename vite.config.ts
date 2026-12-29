import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

/** Names the 3D code and the models in the head of the city pages, so a phone fetches them while the first script still loads. */
const announceCity = (): Plugin => ({
  name: 'announce-city',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { filename, bundle }) {
      if (!bundle || !/(?:city|welcome)\.html$/.test(filename)) return
      const files = Object.values(bundle)
      const code = files.find(file => file.type === 'chunk' && file.isDynamicEntry && file.moduleIds.some(id => id.endsWith('/src/city/scene/index.ts')))
      const models = files.find(file => /^assets\/models-[\w-]+\.bin$/.test(file.fileName))
      if (!code || !models) throw new Error(`The 3D files of the city are not in the build: ${!code ? 'code' : 'models'}`)
      return [
        { tag: 'link', attrs: { rel: 'modulepreload', 'data-later': true, crossorigin: true, href: `/${code.fileName}` }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'preload', 'data-later': true, as: 'fetch', crossorigin: true, href: `/${models.fileName}` }, injectTo: 'head' },
      ]
    },
  },
})

export default defineConfig({
  plugins: [react(), nodePolyfills({include:['buffer','crypto','stream','util','events','process']}), announceCity()],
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
        welcome: path.resolve(__dirname, 'welcome.html'),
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
