// The biblioman Edge Function's own logic: Biblioman's addresses and its answers mapped to the app's BookResult shape
// (src/lib/sources.ts). No network and no Deno APIs here, so Jest can test it.
//
// Biblioman's terms (e-mail of 20 Dec 2026, docs/DECISIONS.md "Biblioman"): JSON by adding .json to an address;
// at most 3-4 requests per 10 seconds; "please" in the query string passes their bot check; keep covers on our side.

export const BIBLIOMAN = 'https://biblioman.chitanka.info';

export type BibliomanBook = {
  key: string; // Biblioman book id
  source: 'biblioman';
  title: string;
  author: string;
  year: number | null;
  pages: number | null;
  /** Never Biblioman's own link: covers are copied to our side when a book is added. */
  coverUrl: null;
  publisher: string | null;
};

type Raw = {
  id?: number | string;
  title?: string | null;
  author?: string | null;
  publisher?: string | null;
  publishingYear?: string | number | null;
  pageCount?: string | number | null;
  urls?: { cover?: string | null; coverSmall?: string | null } | null;
};

const MIN_CHARS = 3;
const MAX_CHARS = 200;

/** The search text a reader may send: trimmed, 3 to 200 characters, or null. */
export function cleanQuery(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const q = input.trim().replace(/\s+/g, ' ');
  return q.length >= MIN_CHARS && q.length <= MAX_CHARS ? q : null;
}

/** The cache key for a search: case and spacing don't make a different search. */
export const cacheKey = (q: string) => q.toLowerCase();

/** Biblioman's search address for a text, or an ISBN search when the text is one. */
export function searchUrl(q: string): string {
  const digits = q.replace(/[\s-]/g, '');
  const isbn = /^(?:\d{9}[\dXx]|\d{13})$/.test(digits);
  const params = new URLSearchParams({ q: isbn ? `isbn:${digits.toUpperCase()}` : q });
  return `${BIBLIOMAN}/books.json?${params}&please`;
}

/** One edition's address (JSON), from a stored source_id like "24660#bg". */
export function bookUrl(sourceId: string): string | null {
  const m = /^([0-9]{1,10})#bg$/.exec(sourceId);
  return m ? `${BIBLIOMAN}/books/${m[1]}.json?please` : null;
}

const numberOf = (v: string | number | null | undefined) => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Biblioman's search answer as BookResults; entries without a title or an author are dropped. At most 10. */
export function mapResults(body: unknown): BibliomanBook[] {
  const results = (body as { results?: Raw[] } | null)?.results ?? [];
  return results
    .filter((b) => numberOf(b.id) && b.title?.trim() && b.author?.trim())
    .slice(0, 10)
    .map((b) => {
      const year = numberOf(b.publishingYear);
      return {
        key: String(numberOf(b.id)),
        source: 'biblioman' as const,
        title: b.title!.trim().slice(0, 300),
        author: b.author!.trim().slice(0, 200),
        year: year && year >= 1500 && year <= 2100 ? year : null,
        pages: numberOf(b.pageCount),
        coverUrl: null,
        publisher: b.publisher?.trim().slice(0, 120) || null,
      };
    });
}

/** The 300px cover of one edition, on Biblioman's own host only (its links may be relative). */
export function coverOf(body: unknown): string | null {
  const urls = (body as Raw | null)?.urls;
  const path = urls?.coverSmall ?? urls?.cover;
  if (!path) return null;
  const url = path.startsWith('/') ? `${BIBLIOMAN}${path}` : path;
  return /^https:\/\/biblioman\.chitanka\.info\/[^?#]+\.(jpe?g|png|webp)$/i.test(url) ? url : null;
}

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The file extension for a cover's content type, or null if it isn't an image we keep. */
export const extensionOf = (contentType: string | null) => TYPES[(contentType ?? '').split(';')[0].trim().toLowerCase()] ?? null;

/** A cover file's name in the public-covers bucket: "<story id>-bm.<ext>" (stories.cover_url's rule). */
export const coverFileName = (storyId: string, ext: string) => `${storyId}-bm.${ext}`;

/**
 * Web pages that may call this function from a browser (CORS): the web app, its preview deployments
 * (`eas deploy` without --prod gives https://livami--<id>.expo.app, used to test before release) and local dev.
 */
export function allowedOrigin(origin: string): boolean {
  return origin === 'https://livami.expo.app' || origin === 'http://localhost:8081' || /^https:\/\/livami--[a-z0-9]{1,40}\.expo\.app$/.test(origin);
}
