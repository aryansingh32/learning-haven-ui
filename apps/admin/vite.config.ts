import path from "path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: true,
    port: 5174,
    strictPort: true,
    allowedHosts: [".localhost", "localhost", "127.0.0.1", ".ts.net", ".nip.io", ".sslip.io"],
    proxy: {
      "/api": { target: process.env.API_URL || "http://localhost:5000", changeOrigin: true },
      "/campus": { target: process.env.CAMPUS_API_URL || "http://localhost:5100", changeOrigin: true },
    },
  },
})
