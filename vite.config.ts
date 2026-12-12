import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [tailwindcss(), react()],

  clearScreen: false,
  worker: { format: "es" },
  // Discover worker imports before the first model run to avoid a dev-server reload mid-generation.
  optimizeDeps: {
    include: [
      "quickjs-emscripten-core",
      "@jitl/quickjs-singlefile-browser-release-sync/ffi",
      "@jitl/quickjs-singlefile-browser-release-sync/emscripten-module",
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "three-core": ["./node_modules/three/build/three.core.js"],
          "three-renderer": ["three"],
          react: ["react", "react-dom", "react-router-dom"],
          query: ["@tanstack/react-query"],
          animation: ["framer-motion"],
          i18n: ["i18next", "react-i18next", "i18next-browser-languagedetector"],
          tauri: [
            "@tauri-apps/api",
            "@tauri-apps/plugin-opener",
            "@tauri-apps/plugin-process",
            "@tauri-apps/plugin-updater",
          ],
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/.worktrees/**"],
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    css: true,
    globals: true,
    exclude: [...configDefaults.exclude, "**/.worktrees/**"],
  },
}));
