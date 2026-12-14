import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const DEFAULT_API_PROXY_TARGET = 'http://localhost:5001'

export function getApiProxyTarget(environment = {}) {
  return environment.VITE_API_PROXY_TARGET?.trim() || DEFAULT_API_PROXY_TARGET
}

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_')

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: getApiProxyTarget(environment),
          changeOrigin: true,
        },
        '/socket.io': {
          target: getApiProxyTarget(environment),
          changeOrigin: true,
          ws: true,
        },
      },
    },
  }
})
