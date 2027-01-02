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
  /** Chapters, or else parts, counted from Biblioman's table of contents (contentsOf); a suggestion only. */
  chapters: number | null;
  parts: number | null;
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
// day: the cover's address; v4: parts, and chapters counted anew), so week-old answers without it aren't served.
const CACHE_VERSION = 'v4';

/** The cache key for a search: case and spacing don't make a different search. */
export const cacheKey = (q: string) => `${CACHE_VERSION}:${q.toLowerCase()}`;

/** The cache key for one edition asked about by itself; "#" instead of ":", so no search text can be the same. */
export const editionKey = (id: string) => `${CACHE_VERSION}#${id}`;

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
      const pages = numberOf(b.pageCount);
      return {
        key: String(numberOf(b.id)),
        source: 'biblioman' as const,
        title: b.title!.trim().slice(0, 300),
        author: b.author!.trim().slice(0, 200),
        year: year && year >= 1500 && year <= 2100 ? year : null,
        pages,
        coverUrl: null,
        publisher: b.publisher?.trim().slice(0, 120) || null,
        ...contentsOf(b.toc, pages),
        cover: coverOf(b),
      };
    });
}

/** Kept editions as the app gets them: without Biblioman's cover addresses. */
export const forApp = (books: KeptBook[]): BibliomanBook[] => books.map(({ cover: _cover, ...book }) => book);

const keptBook = (rows: { books: unknown }[] | null, id: string, has: keyof KeptBook) =>
  (rows ?? [])
    .flatMap((r) => (Array.isArray(r.books) ? (r.books as Partial<KeptBook>[]) : []))
    .find((b) => b.key === id && b[has] !== undefined);

/** What a kept answer says of how an edition is divided; undefined when we don't know. */
export function keptContents(rows: { books: unknown }[] | null, id: string): Contents | undefined {
  const book = keptBook(rows, id, 'parts');
  return book && { chapters: book.chapters ?? null, parts: book.parts ?? null };
}

/**
 * The cover address a kept search answer gave for an edition: null when the edition has no cover, undefined when we
 * don't know. Knowing it saves one of the few requests we may make.
 */
export function keptCover(rows: { books: unknown }[] | null, id: string): string | null | undefined {
  return keptBook(rows, id, 'cover')?.cover;
}

/** How a book is divided, from its contents: into chapters or, failing that, into parts. Both null: it doesn't say. */
export type Contents = { chapters: number | null; parts: number | null };

const UNKNOWN: Contents = { chapters: null, parts: null };
const MIN_CHAPTERS = 3;
const MIN_PARTS = 2;
const MAX_SECTIONS = 500;
// Sections that are only numbered ("I. …") and this long are a book's parts: a discussion each 50 pages or more is what
// the reader gets either way, but calling them chapters would be wrong.
const PART_PAGES = 50;

const UNITS = ['първ', 'втор', 'трет', 'четвърт', 'пет', 'шест', 'седм', 'осм', 'девет', 'десет'];
const TEENS = ['еди', 'два', 'три', 'четири', 'пет', 'шест', 'седем', 'осем', 'девет']; // + "надесет" / "найсет"
const TENS = ['двадесет|двайсет', 'тридесет|трийсет', 'четиридесет|четирийсет', 'петдесет', 'шестдесет|шейсет', 'седемдесет', 'осемдесет', 'деветдесет'];
const ORDINALS = new Map<string, number>([
  ...UNITS.map((w, i) => [w, i + 1] as const),
  ...TEENS.flatMap((w, i) => [[`${w}надесет`, i + 11] as const, [`${w}найсет`, i + 11] as const]),
  ...TENS.flatMap((ws, i) => ws.split('|').map((w) => [w, (i + 2) * 10] as const)),
]);

/** "първа" → 1, "двайсет и втора" → 22. */
function ordinal(words: string): number | null {
  const [first, second] = words.toLowerCase().split(/\s+и\s+/);
  const value = (w: string) => ORDINALS.get(w.replace(/[аяио]$/u, '')) ?? null;
  const n = value(first);
  if (second === undefined || n === null) return n;
  const unit = value(second);
  return n >= 20 && unit !== null && unit < 10 ? n + unit : null;
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

/** "12", "XII" (also typed with Cyrillic letters, "ХІІ") or "дванайсета" → 12. */
function numberIn(text: string): number | null {
  if (/^\d{1,3}$/.test(text)) return Number(text);
  const roman = text.replace(/І/g, 'I').replace(/Х/g, 'X').replace(/С/g, 'C');
  if (!/^[IVXLC]{1,8}$/.test(roman)) return ordinal(text);
  const digits = [...roman].map((ch) => ROMAN[ch]);
  return digits.reduce((sum, d, i) => sum + (d < (digits[i + 1] ?? 0) ? -d : d), 0);
}

const NUMBER = String.raw`(\d{1,3}|[IVXLCІХС]{1,8}|\p{L}+\s+и\s+\p{L}+|\p{L}+)(?![\p{L}\p{N}])`;
/** "Глава 3", "Глава трета", "3 глава", "Трета глава": the number (NaN: one we can't read), or null for any other line. */
function named(word: string) {
  const after = new RegExp(`^(?:${word})\\s+${NUMBER}`, 'iu');
  const before = new RegExp(`^${NUMBER}\\.?\\s+(?:${word})(?!\\p{L})`, 'iu');
  return (line: string) => {
    const m = after.exec(line) ?? before.exec(line);
    return m ? (numberIn(m[1]) ?? NaN) : null;
  };
}
const chapterNumber = named('глава|chapter');
const partNumber = named('част|книга|part|book');

/** "3. Вратата", "III Вратата", "III": the number, or null for any other line. */
function lineNumber(line: string): number | null {
  const m = /^(\d{1,3}|[IVXLCІХС]{1,8})(?=[.):–—\s]|$)/u.exec(line);
  return m ? numberIn(m[1]) : null;
}

/** Whether the numbers run 1, 2, 3…, starting again at 1 as often as they like (in each part). */
const inOrder = (numbers: number[]) => numbers.every((n, i) => n === 1 || n === (numbers[i - 1] ?? 0) + 1);

const ELISION = /^[.…\s]+$/u;

/**
 * How Biblioman's table of contents, a free-text field, divides a book. A wrong count is worse than none (it makes the
 * book's rooms), so it says nothing unless the list is plainly complete: numbered without gaps, not shortened with a
 * "…" line, and not a list of something else (stories, essays, titles without numbers).
 */
export function contentsOf(toc: string | null | undefined, pages: number | null = null): Contents {
  const raw = (toc ?? '').split(/\r?\n/).filter((l) => l.trim());
  // A line of dots alone stands for lines left out; before a title it is only an indent.
  if (raw.some((l) => ELISION.test(l))) return UNKNOWN;
  const lines = raw.map((l) => l.replace(/[*_#>\t]/g, ' ').replace(/^[\s.…]+/u, '').trim()).filter(Boolean);
  const count = (of: (line: string) => number | null) => lines.map(of).filter((n) => n !== null);

  const chapters = count(chapterNumber);
  // A number we can't read breaks the order, so the list isn't trusted; unless none is one ("Глава от роман").
  if (chapters.some((n) => !Number.isNaN(n))) {
    const fine = chapters.length >= MIN_CHAPTERS && chapters.length <= MAX_SECTIONS && inOrder(chapters);
    return fine ? { chapters: chapters.length, parts: null } : UNKNOWN;
  }

  // Other lines among the numbered ones mean the numbers head something else: an anthology, notes, a textbook.
  const onlyThese = (of: (line: string) => number | null) => {
    const at = lines.flatMap((l, i) => (of(l) === null ? [] : [i]));
    return lines.slice(at[0], at[at.length - 1]).every((l) => of(l) !== null || partNumber(l) !== null);
  };
  const numbered = count(lineNumber);
  if (numbered.length >= MIN_CHAPTERS) {
    if (numbered.length > MAX_SECTIONS || !inOrder(numbered) || !onlyThese(lineNumber)) return UNKNOWN;
    const long = pages !== null && pages / numbered.length >= PART_PAGES;
    return long ? { chapters: null, parts: numbered.length } : { chapters: numbered.length, parts: null };
  }

  const parts = count(partNumber);
  return parts.length >= MIN_PARTS && inOrder(parts) && new Set(parts).size === parts.length && onlyThese(partNumber)
    ? { chapters: null, parts: parts.length }
    : UNKNOWN;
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
