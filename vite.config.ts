import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

/** Unique per build; open tabs compare it with dist/version.json to detect a new deploy. */
const APP_VERSION = new Date().toISOString()

function versionFile(): Plugin {
  return {
    name: 'app-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: APP_VERSION }),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Библиотеки — в отдельных чанках: деплой кода приложения не сбрасывает их кеш
        // у пользователей (ассеты кешируются на год, см. firebase.json).
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/node_modules[\\/](firebase|@firebase)[\\/]/.test(id)) return 'firebase'
          if (/node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/.test(id)) return 'react'
        },
      },
    },
  },
})
