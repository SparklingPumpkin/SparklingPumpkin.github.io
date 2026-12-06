import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { listen, staticHandler } from "../tests/serve.mjs";
import { applyEdits, withItemSources, writeModule } from "./content.mjs";
import { MAX_FILE_BYTES, isId, normalizeManifest, pendingList, readManifest, removeOrphans, serialize, writeVariant } from "./photos.mjs";

const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));
const exec = promisify(execFile);
const files = {
  "/_editor/inline-edit.css": "text/css",
  "/_editor/inline-edit.mjs": "text/javascript",
  "/_editor/photo-edit.mjs": "text/javascript",
  "/_editor/content.mjs": "text/javascript",
};
const injection = '  <link rel="stylesheet" href="/_editor/inline-edit.css">\n' +
  '  <script type="module" src="/_editor/inline-edit.mjs"></script>\n';
// The photo wall has no [data-field] text, so it gets its own editor instead of the inline text editor.
const photoInjection = '  <link rel="stylesheet" href="/_editor/inline-edit.css">\n' +
  '  <script type="module" src="/_editor/photo-edit.mjs"></script>\n';
const isPhotoPage = pathname => /^(\/zh)?\/photography\/(index\.html)?$/.test(pathname);

function revisionOf(source) {
  return createHash("sha256").update(source).digest("hex");
}

async function load(file) {
  const source = await readFile(file, "utf8");
  const revision = revisionOf(source);
  const { name, profiles, ui, sectors } = await import(`${pathToFileURL(file).href}?v=${revision}`);
  return { source, revision, data: { name, profiles, ui, sectors } };
}

async function readHistory(file) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { changes: [], pendingEnglish: [], pendingChinese: [] };
  }
}

async function readJsonFile(file) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return {}; throw error; }
}

async function replace(file, content) {
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, content, { flag: "wx" });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
}

async function readRequest(request, limit = 1024 * 1024) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes <= limit) chunks.push(chunk);
  }
  if (bytes > limit) throw new Error(`Editor data exceeds ${Math.round(limit / 1048576)} MB.`);
  return Buffer.concat(chunks);
}
const readJson = async request => JSON.parse((await readRequest(request)).toString("utf8"));

export function startEditor({ port = 4321, root = ROOT } = {}) {
  const contentFile = resolve(root, "assets/content.mjs");
  const editsFile = resolve(root, "content-edits.json");
  const photosFile = resolve(root, "photos/albums.json");
  const photoEditsFile = resolve(root, "photo-edits.json");
  const serveSite = staticHandler(root, "no-store", (body, url) => url.searchParams.has("edit")
    ? body.toString("utf8").replace("</head>", `${isPhotoPage(url.pathname) ? photoInjection : injection}</head>`) : body);
  const generate = () => exec(process.execPath, ["scripts/generate-atlas.mjs"], { cwd: root });
  let saving = false;
  const server = createServer(async (request, response) => {
    const host = `127.0.0.1:${server.address().port}`;
    const send = (status, data) => response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" })
      .end(JSON.stringify(data));
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.headers.host !== host) return send(403, { error: "Open the editor using its printed loopback address." });
    try {
      const { pathname } = new URL(request.url, `http://${host}`);
      if (pathname === "/_editor/content") {
        if (request.method === "GET") {
          const { source: _, revision, data } = await load(contentFile);
          const { pendingEnglish, pendingChinese = [] } = await readHistory(editsFile);
          return send(200, { revision, data: withItemSources(data), pendingEnglish, pendingChinese });
        }
        if (request.method !== "POST") return send(405, { error: "Use GET or POST." });
        if (request.headers.origin !== `http://${host}` ||
            request.headers["content-type"]?.split(";")[0] !== "application/json") {
          return send(403, { error: "Save requests must come from this editor." });
        }
        if (saving) return send(409, { error: "Another save is running. Please retry." });
        saving = true;
        try {
          let input;
          try { input = await readJson(request); }
          catch (error) { return send(400, { error: `Cannot read the editor data: ${error.message}` }); }
          const before = await load(contentFile);
          if (input?.revision !== before.revision) {
            return send(409, { error: "The source changed on disk. Reload the editor before saving again." });
          }
          const history = await readHistory(editsFile);
          let edited;
          try { edited = applyEdits(before.data, input.data, history); }
          catch (error) { return send(400, { error: error.message }); }
          let revision = before.revision;
          if (edited.changes.length) {
            const source = writeModule(before.source, edited.data);
            await replace(contentFile, source);
            try {
              await generate();
              await replace(editsFile, `${JSON.stringify({
                changes: [...history.changes, ...edited.changes], pendingEnglish: edited.pendingEnglish,
                pendingChinese: edited.pendingChinese,
              }, null, 2)}\n`);
            } catch (error) {
              await replace(contentFile, before.source);
              await generate();
              throw error;
            }
            revision = revisionOf(source);
          }
          return send(200, { revision, data: withItemSources(edited.data),
            pendingEnglish: edited.pendingEnglish, pendingChinese: edited.pendingChinese, changed: edited.changes.length });
        } finally { saving = false; }
      }
      if (pathname === "/_editor/photo-file" || pathname === "/_editor/photos" || pathname.startsWith("/_editor/photos/")) {
        const fromEditor = request.headers.origin === `http://${host}`;
        const readPhotos = async () => {
          const { source, revision, manifest } = await readManifest(photosFile);
          return { source, revision, manifest, pending: (await readJsonFile(photoEditsFile)).pending ?? [] };
        };
        if (pathname === "/_editor/photos" && request.method === "GET") {
          const { revision, manifest, pending } = await readPhotos();
          return send(200, { revision, albums: manifest.albums, pending });
        }
        if (request.method !== "POST") return send(405, { error: "Use GET or POST." });
        if (!fromEditor) return send(403, { error: "Requests must come from this editor." });
        const type = request.headers["content-type"]?.split(";")[0];
        if (pathname === "/_editor/photo-file") {
          if (type !== "application/octet-stream") return send(403, { error: "Upload requests must be binary." });
          const query = new URL(request.url, `http://${host}`).searchParams;
          let bytes;
          try { bytes = await readRequest(request, MAX_FILE_BYTES); }
          catch (error) { return send(413, { error: error.message }); }
          try { await writeVariant(root, query.get("album"), query.get("name"), bytes); }
          catch (error) { return send(400, { error: error.message }); }
          return send(200, { ok: true });
        }
        if (type !== "application/json") return send(403, { error: "Requests must be JSON." });
        if (saving) return send(409, { error: "Another save is running. Please retry." });
        saving = true;
        try {
          let input;
          try { input = await readJson(request); }
          catch (error) { return send(400, { error: `Cannot read the editor data: ${error.message}` }); }
          const before = await readPhotos();
          if (pathname === "/_editor/photos/cleanup") {
            return send(200, { removed: await removeOrphans(root, before.manifest) });
          }
          if (pathname !== "/_editor/photos") return send(404, { error: "Unknown editor route." });
          if (input?.revision !== before.revision) {
            return send(409, { error: "The photo list changed on disk. Reload the editor before saving again." });
          }
          let manifest, pending;
          try { manifest = await normalizeManifest(input, root); pending = pendingList(input.pending ?? []); }
          catch (error) { return send(400, { error: error.message }); }
          const source = serialize(manifest);
          if (source !== before.source) await replace(photosFile, source);
          await replace(photoEditsFile, `${JSON.stringify({ pending }, null, 2)}\n`);
          const removed = await removeOrphans(root, manifest);
          return send(200, { revision: revisionOf(source), albums: manifest.albums, pending, removed });
        } finally { saving = false; }
      }
      if (request.method !== "GET") return send(405, { error: "Use GET." });
      if (Object.hasOwn(files, pathname)) {
        const body = await readFile(new URL(`.${pathname.slice("/_editor".length)}`, import.meta.url));
        return response.writeHead(200, { "Content-Type": `${files[pathname]}; charset=utf-8` }).end(body);
      }
      return serveSite(request, response);
    } catch (error) {
      console.error("Content editor request failed:", error);
      return send(500, { error: "The editor could not complete the request. See the terminal for details." });
    }
  });
  return listen(server, port);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const editor = await startEditor();
  console.log(`Content editor: http://127.0.0.1:${editor.address().port}/?edit`);
}
