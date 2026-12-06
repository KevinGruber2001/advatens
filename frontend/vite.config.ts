import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { lingui } from '@lingui/vite-plugin'

// https://vite.dev/config/
export default defineConfig({
  // lingui: rewrites the translation macros and compiles the .po catalogs
  // in src/locales when they are imported.
  plugins: [react(), lingui({ macroTransform: true }), tailwindcss()],
  // MapLibre starts its worker as an ES module (see src/lib/map.ts).
  worker: { format: 'es' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
