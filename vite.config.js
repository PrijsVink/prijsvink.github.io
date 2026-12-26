import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// Pages: the search (/), the receipt check (/bon/) and the price game (/raad/)
// and the shopping route (/route/, beta).
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        bon: resolve(import.meta.dirname, 'bon/index.html'),
        raad: resolve(import.meta.dirname, 'raad/index.html'),
        route: resolve(import.meta.dirname, 'route/index.html'),
      },
    },
  },
})
