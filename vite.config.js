import { defineConfig } from "vite";
import { resolve } from "path";

// Two entry points share one build:
//   /tv  → the PixiJS TV display (the "Unity equivalent")
//   /    → the phone controller (plain HTML/JS)
// The Node server (server/index.js) serves the built dist/ over LAN on :8080.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        phone: resolve(__dirname, "index.html"),
        tv: resolve(__dirname, "tv.html"),
      },
    },
  },
  server: {
    host: true, // expose on LAN during dev
    port: 5173,
  },
});
