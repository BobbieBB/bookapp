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
  /** Chapters counted from Biblioman's table of contents, when it lists them ("Глава 1"…); a suggestion only. */
  chapters: number | null;
};

/** An edition as we keep it (biblioman_cache), with its cover's address on Biblioman, which never goes to the app. */
export type KeptBook = BibliomanBook & { cover: string | null };

type Raw = {
  id?: number | string;
  title?: string | null;
  author?: string | null;
  publisher?: string | null;
  publishingYear?: string | number | null;
  pageCount?: string | number | null;
  urls?: { cover?: string | null; coverSmall?: string | null } | null;
  toc?: string | null;
};

const MIN_CHARS = 3;
const MAX_CHARS = 200;

/** The search text a reader may send: trimmed, 3 to 200 characters, or null. */
export function cleanQuery(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const q = input.trim().replace(/\s+/g, ' ');
  return q.length >= MIN_CHARS && q.length <= MAX_CHARS ? q : null;
}

// Bumped when what we keep from an answer changes (v2, 27 Dec 2026: chapters from the table of contents; v3, the same
// day: the cover's address), so week-old answers without it aren't served.
const CACHE_VERSION = 'v3';

/** The cache key for a search: case and spacing don't make a different search. */
export const cacheKey = (q: string) => `${CACHE_VERSION}:${q.toLowerCase()}`;

/**
 * Where to download a cover from: its own address, a file name, and "please" for Biblioman's bot check (their
 * instruction). The file name can be anything, and their own pages always have one: without it, "….300.jpg?please"
 * gets past the bot check only to answer 404 (27 Dec 2026).
 */
export const coverDownloadUrl = (image: string) => `${image}/cover.${image.split('.').pop()}?please`;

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

/**
 * Biblioman's search answer as BookResults, with their covers' addresses for ourselves; entries without a title or an
 * author are dropped. At most 10.
 */
export function mapResults(body: unknown): KeptBook[] {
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
        chapters: chaptersFromToc(b.toc),
        cover: coverOf(b),
      };
    });
}

/** Kept editions as the app gets them: without Biblioman's cover addresses. */
export const forApp = (books: KeptBook[]): BibliomanBook[] => books.map(({ cover: _cover, ...book }) => book);

/**
 * The cover address a kept search answer gave for an edition: null when the edition has no cover, undefined when we
 * don't know. Knowing it saves one of the few requests we may make.
 */
export function keptCover(rows: { books: unknown }[] | null, id: string): string | null | undefined {
  const books = (rows ?? []).flatMap((r) => (Array.isArray(r.books) ? (r.books as Partial<KeptBook>[]) : []));
  return books.find((b) => b.key === id && b.cover !== undefined)?.cover;
}

// "Глава 1", "Глава първа", "Chapter 3", or a line that is only a number ("1", "12.", "IV").
const CHAPTER_LINE = /^(глава|chapter|ch\.)\s+\S+/iu;
const NUMBER_LINE = /^(\d{1,3}|[IVXLC]{1,7})[.)]?$/u;

/**
 * Chapters in Biblioman's table of contents, a free-text field (their e-mail of 20 Dec 2026): counted only when its
 * lines are plainly chapters, at least 3 of them; anything else (stories in a collection, essays) gives null.
 */
export function chaptersFromToc(toc: string | null | undefined): number | null {
  if (!toc) return null;
  const lines = toc
    .split(/\r?\n/)
    .map((l) => l.replace(/[*_#>\t]/g, ' ').trim())
    .filter(Boolean);
  const named = lines.filter((l) => CHAPTER_LINE.test(l)).length;
  const numbered = lines.filter((l) => NUMBER_LINE.test(l)).length;
  const n = Math.max(named, numbered);
  return n >= 3 && n <= 500 ? n : null;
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
 * An edition's cover copied before anyone adds it (shown on the confirm step): "bm-<Biblioman id>.<ext>". When the
 * book is added, this copy is copied again inside our storage to the story's own name, so Biblioman is asked once.
 */
export const previewFileName = (bibliomanId: string, ext: string) => `bm-${bibliomanId}.${ext}`;

/** A Biblioman book id a reader may send ("24660"), or null. */
export const bibliomanId = (value: unknown) => (typeof value === 'string' && /^[0-9]{1,10}$/.test(value) ? value : null);

/**
 * Web pages that may call this function from a browser (CORS): the web app, its preview deployments
 * (`eas deploy` without --prod gives https://livami--<id>.expo.app, used to test before release) and local dev.
 */
export function allowedOrigin(origin: string): boolean {
  return origin === 'https://livami.expo.app' || origin === 'http://localhost:8081' || /^https:\/\/livami--[a-z0-9]{1,40}\.expo\.app$/.test(origin);
}
