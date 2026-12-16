import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const appMode = env.VITE_APP_MODE || (mode === 'live' ? 'live' : 'fixture')
  const basePath = env.VITE_BASE_PATH || (appMode === 'live' ? '/work/' : '/')

  return {
    base: basePath,
    publicDir: appMode === 'live' ? false : 'public',
    plugins: [react(), tailwindcss()],
    define: {
      __SWA_APP_MODE__: JSON.stringify(appMode),
      __SWA_CONTRACT__: JSON.stringify('SWA-4.1'),
    },
    server: {
      host: '127.0.0.1',
      port: appMode === 'fixture' ? 5174 : 5173,
      strictPort: false,
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
    },
  }
})
