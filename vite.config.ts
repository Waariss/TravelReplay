import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { host:'localhost', port:5180, strictPort:true },
  build: { target:'es2022', chunkSizeWarningLimit:1500 },
  test: { include: ['tests/*.test.ts'] },
})
