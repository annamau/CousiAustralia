// Tiny static-file handler for the built dist/. No express. Correct MIME (research:
// wrong MIME on .mjs/.ogg/.woff2 silently breaks ESM/audio/fonts), path-traversal
// guard, SPA fallback for the phone, /healthz. (SERVER_PHONE_SPEC §1.3)
import { readFile, stat } from "node:fs/promises";
import { join, resolve, extname } from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

function mimeFor(p) {
  return MIME[extname(p).toLowerCase()] || "application/octet-stream";
}

async function tryFile(p) {
  try {
    const s = await stat(p);
    if (s.isFile()) return await readFile(p);
  } catch {}
  return null;
}

/**
 * Serve a GET request from distDir. Returns true if handled.
 * Routing:
 *   /healthz            → "ok"
 *   /tv  or /tv/        → dist/tv.html      (TV display)
 *   /assets/*           → hashed assets, long-cache
 *   /                   → dist/index.html   (phone)
 *   anything else not starting /tv|/assets → SPA fallback to dist/index.html
 */
export async function serveStatic(req, res, distDir) {
  const url = new URL(req.url, "http://localhost");
  let pathname = decodeURIComponent(url.pathname);

  if (pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return true;
  }

  // route map → a concrete file under distDir
  let filePath;
  let noStore = false;
  if (pathname === "/tv" || pathname === "/tv/") {
    filePath = join(distDir, "tv.html");
    noStore = true;
  } else if (pathname === "/" || pathname === "") {
    filePath = join(distDir, "index.html");
    noStore = true;
  } else {
    // a real asset path
    const candidate = resolve(join(distDir, pathname));
    // path-traversal guard: must stay inside distDir
    if (!candidate.startsWith(resolve(distDir))) {
      res.writeHead(403);
      res.end("forbidden");
      return true;
    }
    filePath = candidate;
  }

  let body = await tryFile(filePath);

  // SPA fallback: unknown non-asset, non-tv path → phone index
  if (body === null && !pathname.startsWith("/assets") && !pathname.startsWith("/tv")) {
    filePath = join(distDir, "index.html");
    noStore = true;
    body = await tryFile(filePath);
  }

  if (body === null) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
    return true;
  }

  const headers = { "Content-Type": mimeFor(filePath) };
  if (noStore) headers["Cache-Control"] = "no-store";
  else if (pathname.startsWith("/assets")) headers["Cache-Control"] = "public, max-age=31536000, immutable";

  res.writeHead(200, headers);
  res.end(body);
  return true;
}
