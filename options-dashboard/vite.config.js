import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    open: true,
    force: true, // Force re-optimization
  },
  optimizeDeps: {
    force: true, // Force dep pre-bundling
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: undefined, // Prevent caching issues
      },
    },
  },
})
