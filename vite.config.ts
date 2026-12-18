import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {
  createLiveApiProxyMiddleware,
  FIXED_UPSTREAM_TARGET,
  FIXTURE_DEV_PORT,
  LIVE_DEV_HOST,
  LIVE_DEV_PORT,
} from './config/liveApiProxy'

function swaLiveDevProxyPlugin(): Plugin {
  return {
    name: 'swa-live-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(
        createLiveApiProxyMiddleware({
          upstreamTarget: FIXED_UPSTREAM_TARGET,
          allowedHost: `${LIVE_DEV_HOST}:${LIVE_DEV_PORT}`,
          allowedOrigin: `http://${LIVE_DEV_HOST}:${LIVE_DEV_PORT}`,
        }),
      )
    },
  }
}

export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const appMode = env.VITE_APP_MODE || (mode === 'live' ? 'live' : 'fixture')
  const basePath = env.VITE_BASE_PATH || (appMode === 'live' ? '/work/' : '/')
  const isLiveDevServe = command === 'serve' && appMode === 'live'
  const unified = command === 'serve' && mode === 'enterprise' && !isPreview && appMode === 'fixture'
  const controls = unified || mode === 'r603' || mode === 'r603close'
  const localCheck = command === 'serve' && !isPreview && (mode === 'r602' || controls) && appMode === 'fixture'

  return {
    base: basePath,
    publicDir: appMode === 'live' ? false : 'public',
    plugins: [
      ...(isLiveDevServe ? [swaLiveDevProxyPlugin()] : []),
      react(),
      tailwindcss(),
    ],
    define: {
      __WORKBENCH__: JSON.stringify(unified),
      __SWA_APP_MODE__: JSON.stringify(appMode),
      __R602_DEV__: JSON.stringify(localCheck),
      __R603_DEV__: JSON.stringify(localCheck && controls),
      __R603_CLOSE_DEV__: JSON.stringify(localCheck && (mode === 'r603close' || unified)),
      __SWA_CONTRACT__: JSON.stringify('SWA-4.1'),
      // Strictly non-empty ONLY in `npm run dev:live` (tree-shaken to "" in build:live and fixture modes!)
      __SWA_DEV_PROXY_TARGET__: JSON.stringify(isLiveDevServe ? FIXED_UPSTREAM_TARGET : ''),
    },
    server: {
      ...(unified ? {watch:{ignored:['**/*.tsbuildinfo','**/dist/**']}} : {}),
      host: LIVE_DEV_HOST,
      port: appMode === 'fixture' ? FIXTURE_DEV_PORT : LIVE_DEV_PORT,
      // Fail explicitly if 5173 (live) or 5174 (fixture) is already occupied — never silently jump ports!
      strictPort: true,
    },
    preview: {
      host: LIVE_DEV_HOST,
      port: 4173,
      strictPort: true,
    },
  }
})
