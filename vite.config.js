import { defineConfig } from "vite";
import { resolve } from "path";

// Two entry points share one build:
//   /tv  → the PixiJS TV display (the "Unity equivalent")
//   /    → the phone controller (plain HTML/JS)
// The Node server (server/index.js) serves the built dist/ over LAN on :8080 by
// default (overridable via PORT — see server/index.js). GAME_PORT here lets a
// concurrent dev session (e.g. a second chat/worktree) point Vite's proxy at ITS
// OWN already-running game server instead of colliding with whatever else has
// :8080 — set `GAME_PORT=<port> npm run dev` to override.
const GAME_PORT = process.env.GAME_PORT || 8080;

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
    // HOT-RELOAD DEV MODE: `npm run dev` serves the TV/phone SOURCE with HMR (edit a
    // scene → it updates instantly, no rebuild). The live game still runs on the Node
    // server (GAME_PORT, default :8080), so proxy the runtime endpoints there: the
    // game WebSocket (/ws), the static media (/assets — video/music/fonts), and the
    // /data panel. Two terminals: `node server/index.js` (or `make`) + `npm run dev`.
    // Open http://localhost:5173/tv on the TV and http://<LAN-ip>:5173 on phones.
    proxy: {
      "/ws": { target: `ws://localhost:${GAME_PORT}`, ws: true },
      "/assets": { target: `http://localhost:${GAME_PORT}`, changeOrigin: true },
      "/data": { target: `http://localhost:${GAME_PORT}`, changeOrigin: true },
      "/healthz": { target: `http://localhost:${GAME_PORT}`, changeOrigin: true },
    },
  },
});
