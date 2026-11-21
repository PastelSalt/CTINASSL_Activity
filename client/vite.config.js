import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The demo API (Server/, port 8000) is reached through the same origin, so no CORS setup is needed.
    proxy: { '/api': 'http://localhost:8000' },
    // The legal pages render the Markdown drafts in ../docs, which sit outside the client root.
    fs: { allow: ['..'] },
  },
})
