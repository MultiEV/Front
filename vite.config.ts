import { defineConfig, loadEnv } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // 백엔드 주소는 .env(.local)의 VITE_API_BASE 로 주입. 없으면 로컬 기본값.
  const env = loadEnv(mode, process.cwd(), '')
  const apiBase = env.VITE_API_BASE || 'http://localhost:8080'

  return {
  plugins: [
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],

  server: {
    proxy: {
      // 로컬 개발 시 /api, /sse 요청을 Spring Boot 백엔드로 프록시
      '/api': {
        target: apiBase,
        changeOrigin: true,
      },
      '/sse': {
        target: apiBase,
        changeOrigin: true,
      },
      '/schedule': {
        target: apiBase,
        changeOrigin: true,
      },
      '/ai': {
        target: apiBase,
        changeOrigin: true,
      },
      // 기상청 ASOS CORS 우회 프록시 (/asos/* → https://apis.data.go.kr/*)
      '/asos': {
        target: 'https://apis.data.go.kr',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/asos/, ''),
      },
      // 기상청 apihub CORS 우회 프록시 (/kma/* → https://apihub.kma.go.kr/*)
      '/kma': {
        target: 'https://apihub.kma.go.kr',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/kma/, ''),
      },
    },
  },
  }
})
