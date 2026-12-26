#!/usr/bin/env bun
import { existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const distDir = resolve(projectRoot, process.argv[2] ?? "dist");
const port = Number(process.env.PORT ?? 4173);

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

const server = Bun.serve({
  port,
  hostname: "127.0.0.1",
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");
    const requested = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    let filePath = resolve(distDir, `.${requested}`);
    if (!filePath.startsWith(distDir)) return new Response("Forbidden", { status: 403 });
    if (existsSync(filePath) && statSync(filePath).isDirectory()) {
      filePath = join(filePath, "index.html");
    }
    if (!existsSync(filePath)) {
      if (existsSync(join(distDir, "index.html"))) {
        return new Response(Bun.file(join(distDir, "index.html")), {
          headers: { "content-type": MIME[".html"] },
        });
      }
      return new Response("Not found", { status: 404 });
    }
    return new Response(Bun.file(filePath), {
      headers: { "content-type": MIME[extname(filePath)] ?? "application/octet-stream" },
    });
  },
});

console.log(`Serving ${distDir} at http://127.0.0.1:${server.port}`);
