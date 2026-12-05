import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {defineConfig} from 'vite'

export default defineConfig({
  plugins: [{
    name: 'tour-public-assets',
    generateBundle() {
      for (const fileName of ['credits.txt','models/neutral-building.glb']) {
        const source=readFileSync(resolve(import.meta.dirname,'public',fileName))
        this.emitFile({type:'asset',fileName,source})
      }
    },
  }],
  build: {
    copyPublicDir:false,
    rolldownOptions: {input: {
      campus:resolve(import.meta.dirname,'index.html'),
      yard:resolve(import.meta.dirname,'yard.html'),
    }},
  },
})
