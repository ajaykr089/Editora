import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // React and the editor come to about 530 KB (155 KB gzipped) in one file, over Vite's 500 KB warning.
    // Load the editor with import() if you want it in its own chunk.
    chunkSizeWarningLimit: 600,
  },
})
