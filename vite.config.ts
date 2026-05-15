import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    proxy: {
      '/api': {
        target: `http://${process.env.VITE_API_HOST || 'localhost'}:${process.env.VITE_API_PORT || '5285'}`,
        changeOrigin: true,
        secure: false, // 忽略 HTTPS 憑證驗證（開發環境用）
        rewrite: (path) => path.replace(/^\/api/, '/api')
      },
      // SignalR Hub：需要同時代理 HTTP（negotiate）和 WebSocket（ws）
      '/hubs': {
        target: `http://${process.env.VITE_API_HOST || 'localhost'}:${process.env.VITE_API_PORT || '5285'}`,
        changeOrigin: true,
        secure: false,
        ws: true, // ← 必須開啟，SignalR WebSocket 升級才能通過
      }
    }
  },
  plugins: [
  react()
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src")
    }
  },

  // Node v22 相容性配置
  esbuild: {
    define: {
      global: 'globalThis'
    },
    platform: 'node',
    target: 'esnext'
  },

  build: {
    rollupOptions: {
      output: {
        manualChunks: undefined
      }
    }
  }
}));