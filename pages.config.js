import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const local = (name) => fileURLToPath(new URL('./pages/' + name + '.js', import.meta.url))
// The static build uses the same catalog and format parsers as the Node server.
// Only the I/O, native codecs and optional Game Sharing helper differ.
export default defineConfig({
  base: '/re-psp-lemmings/',
  publicDir: 'pages/static',
  build: { outDir: 'dist-pages' },
  worker: {
    format: 'es',
    plugins: () => [
      {
        name: 'browser-decoders',
        enforce: 'pre',
        resolveId(id, importer) {
          if (importer?.includes('/server/') && ['./disc.js', './share.js', './media.js'].includes(id))
            return local(id.slice(2, -3))
        },
      },
    ],
  },

  resolve: {
    alias: {
      'node:path': local('paths'),
      sharp: local('image'),
    },
  },
})
