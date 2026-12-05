/**
 * Where the data comes from: bricadabra/osailor-cdn, served by GitHub Pages
 * next to the application (same origin in production) and produced by a
 * separate pipeline. The dev server reads the local copy `.cdn-local`, served
 * at /cdn-local by vite.config.js; `VITE_CDN` points anywhere else, at build
 * time.
 */

export const CDN = import.meta.env?.VITE_CDN ?? "https://bricadabra.github.io/osailor-cdn";

export const cdnUrl = (path) => `${CDN}/${path}`;

/** A file's bytes, inflated when gzipped (GitHub Pages sends .gz raw). */
export async function fetchBytes(path) {
  const response = await fetch(cdnUrl(path));
  if (!response.ok) throw new Error(`${path} → HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const fetchJson = async (path) => JSON.parse(new TextDecoder().decode(await fetchBytes(path)));
