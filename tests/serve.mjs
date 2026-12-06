// Minimal static server for local preview and tests. HTML is never cached;
// versioned assets may be, mirroring how GitHub Pages is used here.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".avif": "image/avif", ".jpg": "image/jpeg",
  ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8",
};

export function staticHandler(root = ROOT, cache = "max-age=600", transformHTML = body => body) {
  return async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname.startsWith("/MSR-3D/")) {
        // The MSR-3D project page is a separate repo on the same production origin.
        response.writeHead(302, { Location: "https://sparklingpumpkin.github.io" + url.pathname }).end();
        return;
      }
      let path = normalize(join(root, decodeURIComponent(url.pathname)));
      const local = path.slice(root.length + 1).replaceAll("\\", "/");
      if ((path !== root && !path.startsWith(root + sep)) ||
          !/^(?:$|index\.html$|sitemap\.xml$|(?:assets|research|trajectory|beyond-research|agent-lab|zh|education|experience|photography|photos)(?:\/|$)|[^/]+\.png$)/.test(local)) {
        response.writeHead(404).end("Not found");
        return;
      }
      const info = await stat(path).catch(() => null);
      if (info?.isDirectory()) {
        if (!url.pathname.endsWith("/")) {
          response.writeHead(301, { Location: url.pathname + "/" + url.search }).end();
          return;
        }
        path = join(path, "index.html");
      }
      const body = await readFile(path);
      const type = TYPES[extname(path)] || "application/octet-stream";
      const html = type.startsWith("text/html");
      response.writeHead(200, {
        "Content-Type": type,
        "Cache-Control": html && cache !== "no-store" ? "no-cache" : cache,
      });
      response.end(html ? transformHTML(body, url) : body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  };
}

export async function startServer(port = 0) {
  return listen(createServer(staticHandler()), port);
}

export function listen(server, port) {
  return new Promise((done, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      done(server);
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || process.env.PORT || 8640);
  startServer(port).then(server => console.log(`Serving ${ROOT} at http://127.0.0.1:${server.address().port}/`));
}
