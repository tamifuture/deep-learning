import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        campus: resolve(import.meta.dirname, 'index.html'),
        yard: resolve(import.meta.dirname, 'yard.html'),
      },
    },
  },
})
