// Shared by the photography wall, the Beyond Research preview and the edit mode.
export const JPEG_EDGES = [480, 960, 1600];
export const langOf = () => document.documentElement.lang.startsWith("zh") ? "zh" : "en";

// Copy is a plain string or { en, zh }; an empty side falls back to the other language.
export function pick(value, lang = langOf()) {
  if (typeof value === "string" || value == null) return value ?? "";
  return value[lang] || value[lang === "zh" ? "en" : "zh"] || "";
}

// Bump with any albums.json schema change so browsers never pair a cached old file with new code.
export const DATA_VERSION = "4";
export const ALBUMS_URL = `/photos/albums.json?v=${DATA_VERSION}`;

const isPhoto = photo => photo && typeof photo.file === "string" && photo.file
  && photo.w > 0 && photo.h > 0 && Array.isArray(photo.sizes) && photo.sizes.length;

// Tolerates old and new schemas: drops malformed albums/photos instead of throwing.
export function normalizeAlbums(data) {
  const list = Array.isArray(data?.albums) ? data.albums : [];
  return list.filter(album => album && typeof album.id === "string" && album.id).map(album => ({
    ...album,
    photos: (Array.isArray(album.photos) ? album.photos : []).filter(isPhoto),
  }));
}

export async function loadAlbums() {
  const response = await fetch(ALBUMS_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error(`albums.json: ${response.status}`);
  return normalizeAlbums(await response.json());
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
