// Tiny static-file handler for the built dist/. No express. Correct MIME (research:
// wrong MIME on .mjs/.ogg/.woff2 silently breaks ESM/audio/fonts), path-traversal
// guard, SPA fallback for the phone, /healthz. (SERVER_PHONE_SPEC §1.3)
import { readFile, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { join, resolve, extname } from "node:path";
import { handleData } from "./dataRoute.js";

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
  ".mp4": "video/mp4",
  ".m4a": "audio/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

// Media types served with HTTP Range support (206 Partial Content). <video>/<audio>
// elements send `Range:` and need a 206 to seek/buffer reliably; streaming a partial
// also avoids reading the whole (large) file into memory per request.
// .m4a: Safari/iOS refuse AAC without a 206 response to Range requests.
export const RANGE_EXT = new Set([".mp4", ".webm", ".mov", ".ogg", ".mp3", ".wav", ".m4a"]);

export function mimeFor(p) {
  return MIME[extname(p).toLowerCase()] || "application/octet-stream";
}

/** Stream a (possibly partial) media file with Range support. Returns true if handled. */
async function serveMedia(req, res, filePath, cacheControl) {
  let size;
  try { const s = await stat(filePath); if (!s.isFile()) return false; size = s.size; }
  catch { return false; }

  const type = mimeFor(filePath);
  const range = req.headers.range;
  const base = { "Content-Type": type, "Accept-Ranges": "bytes" };
  if (cacheControl) base["Cache-Control"] = cacheControl;

  if (range) {
    // parse "bytes=start-end" (end optional)
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}`, ...base });
      res.end();
      return true;
    }
    end = Math.min(end, size - 1);
    res.writeHead(206, {
      ...base,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": end - start + 1,
    });
    createReadStream(filePath, { start, end }).pipe(res);
    return true;
  }

  // no Range → full file, streamed (don't buffer a large video into memory)
  res.writeHead(200, { ...base, "Content-Length": size });
  createReadStream(filePath).pipe(res);
  return true;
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

  // /data — read-only allow-listed analytics panel (P3).
  // MUST be its own top-level branch BEFORE /tv and the SPA-fallback block.
  // If /data landed in the else-branch or after the route map, an unknown
  // ?q=... would fall through to the SPA fallback (line ~140) and return
  // index.html with HTTP 200 instead of a 400 — that's the #1 placement trap.
  if (pathname === "/data") {
    await handleData(req, res);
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

    // media assets (video/audio): serve with Range support (206) + correct MIME, streamed.
    if (RANGE_EXT.has(extname(filePath).toLowerCase())) {
      const cc = pathname.startsWith("/assets") ? "public, max-age=31536000, immutable" : undefined;
      const handled = await serveMedia(req, res, filePath, cc);
      if (handled) return true;
      // not a real file → fall through to the 404 below
    }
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
