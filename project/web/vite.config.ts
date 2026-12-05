import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  build: {
    rolldownOptions: {
      input: resolve(import.meta.dirname, 'yard.html'),
    },
  },
})
