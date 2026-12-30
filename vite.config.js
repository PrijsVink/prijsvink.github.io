import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// Pages: the search (/), the receipt check (/bon/) and the price game (/raad/)
// the shopping route (/route/, beta), fuel prices (/tanken/, beta), feedback (/feedback/), the account page (/account/)
// and the blog editor (/write/).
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
        tanken: resolve(import.meta.dirname, 'tanken/index.html'),
        feedback: resolve(import.meta.dirname, 'feedback/index.html'),
        account: resolve(import.meta.dirname, 'account/index.html'),
        write: resolve(import.meta.dirname, 'write/index.html'),
      },
    },
  },
})
