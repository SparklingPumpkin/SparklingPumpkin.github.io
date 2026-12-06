// Shared by the photography wall, the Beyond Research preview and the edit mode.
export const JPEG_EDGES = [480, 960, 1600];
export const langOf = () => document.documentElement.lang.startsWith("zh") ? "zh" : "en";

// Copy is a plain string or { en, zh }; an empty side falls back to the other language.
export function pick(value, lang = langOf()) {
  if (typeof value === "string" || value == null) return value ?? "";
  return value[lang] || value[lang === "zh" ? "en" : "zh"] || "";
}

export async function loadAlbums() {
  const response = await fetch("/photos/albums.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`albums.json: ${response.status}`);
  return (await response.json()).albums;
}

export const widthAt = (photo, edge) => Math.round(photo.w * edge / Math.max(photo.w, photo.h));

export function srcset(album, photo, ext, maxEdge) {
  return photo.sizes
    .filter(edge => edge <= maxEdge && (ext !== "jpg" || JPEG_EDGES.includes(edge)))
    .map(edge => `/assets/photos/${album.id}/${photo.file}-${edge}.${ext} ${widthAt(photo, edge)}w`).join(", ");
}

// Photos processed in the browser may lack AVIF; `formats` lists what exists (absent means all three).
export const hasFormat = (photo, ext) => !photo.formats || photo.formats.includes(ext);

export function coverOf(album) {
  return album.photos.find(photo => photo.file === album.cover) || album.photos[0];
}

export const totals = albums => ({ albums: albums.length, frames: albums.reduce((sum, album) => sum + album.photos.length, 0) });
