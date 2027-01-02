// Where story details come from. We never fetch anything from AO3 (no scraping, see
// docs/DECISIONS.md): an AO3 link is only normalised and looked up in our own database.
// Books come from Open Library's public search API and, through our own server (the google-books
// Edge Function, which holds the key), from Google Books (PO, 19 Nov 2026: Google has far more
// Bulgarian editions; Open Library more English ones), and from Biblioman (PO, 20 Dec 2026: the Bulgarian
// catalogue, by permission; its terms are in docs/DECISIONS.md, "Biblioman").

import { Platform } from 'react-native';
import { APP_NAME, APP_VERSION, bibliomanEnabled, googleBooksEnabled, openLibraryUrl, PROJECT_URL } from './config';
import type { BookLanguage } from './stories';
import { supabase } from './supabase';

// Search starts at 3 characters, after a pause in typing (docs/DECISIONS.md, "Search-as-you-type").
const MIN_CHARS = 3;
const DEBOUNCE_MS = 350;

/** How long to wait before searching for this text: null = don't search, 0 = a pasted ISBN. */
export function searchDelay(query: string): number | null {
  const q = query.trim();
  if (q.length < MIN_CHARS) return null;
  return isbnOf(q) ? 0 : DEBOUNCE_MS;
}

/** The edition language to suggest for a title: Cyrillic means Bulgarian. */
export const guessLanguage = (title: string): BookLanguage => (/[А-Яа-яЁё]/.test(title) ? 'bg' : 'en');

/** Canonical AO3 work link, or null if the text isn't an AO3 work link. */
export function normaliseAo3Link(input: string): string | null {
  const m = input
    .trim()
    .match(/^(?:https?:\/\/)?(?:www\.)?(?:archiveofourown\.org|ao3\.org)\/(?:collections\/[^/]+\/)?works\/(\d+)(?:[/?#].*)?$/i);
  return m ? `https://archiveofourown.org/works/${m[1]}` : null;
}

/** 10- or 13-digit ISBN (hyphens and spaces allowed), digits only, or null. */
export function isbnOf(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  return /^(?:\d{9}[\dXx]|\d{13})$/.test(digits) ? digits.toUpperCase() : null;
}

export type BookSource = 'open_library' | 'google_books' | 'biblioman';

export type BookResult = {
  key: string; // Open Library work id ("/works/OL123W"), Google Books volume id or Biblioman book id
  source: BookSource;
  title: string;
  author: string;
  year: number | null;
  pages: number | null;
  coverUrl: string | null;
  /** Biblioman knows the publisher: it tells one Bulgarian edition from another. */
  publisher?: string | null;
  /** Chapters, or else parts, that Biblioman's table of contents plainly lists: a suggestion for the reader. */
  chapters?: number | null;
  parts?: number | null;
};

/** How Biblioman's table of contents divides an edition: into chapters, into parts, or (both null) it doesn't say. */
export type BibliomanContents = { chapters: number | null; parts: number | null };

type OpenLibraryDoc = {
  key: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  number_of_pages_median?: number;
  cover_i?: number;
};

/**
 * Search Open Library by title/author, or by ISBN when the text is one.
 * Open Library is free and volunteer-run: callers only search from 3 characters and
 * after a pause in typing (docs/DECISIONS.md, "Search-as-you-type").
 */
export async function searchOpenLibrary(query: string, signal?: AbortSignal): Promise<BookResult[]> {
  const isbn = isbnOf(query);
  const params = new URLSearchParams({
    fields: 'key,title,author_name,first_publish_year,number_of_pages_median,cover_i',
    limit: '10',
  });
  if (isbn) params.set('isbn', isbn);
  else params.set('q', query.trim());

  // Open Library asks apps to identify themselves so they can get in touch (docs/DECISIONS.md). Browsers
  // don't let a page set User-Agent, and Safari fails the whole request if it tries ("Load failed" on the
  // web version, PO 27 Nov 2026): there the browser's own User-Agent goes instead.
  const res = await fetch(`${openLibraryUrl()}/search.json?${params}`, {
    signal,
    headers: Platform.OS === 'web' ? undefined : { 'User-Agent': `${APP_NAME}/${APP_VERSION} (${PROJECT_URL})` },
  });
  if (!res.ok) throw new Error(`Open Library search failed (${res.status})`);
  const body = (await res.json()) as { docs?: OpenLibraryDoc[] };

  return (body.docs ?? [])
    .filter((d) => d.title && d.author_name?.length)
    .map((d) => ({
      key: d.key,
      source: 'open_library' as const,
      title: d.title!.slice(0, 300),
      author: d.author_name!.slice(0, 3).join(', ').slice(0, 200),
      year: d.first_publish_year ?? null,
      pages: d.number_of_pages_median ?? null,
      coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null,
    }));
}

// Google gets a few seconds; a slow answer must not hold up Open Library's results.
const GOOGLE_TIMEOUT_MS = 5000;

/** Search Google Books through our google-books Edge Function (the key never ships in the app). */
export async function searchGoogleBooks(query: string): Promise<BookResult[]> {
  if (!googleBooksEnabled()) return [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Google Books search timed out')), GOOGLE_TIMEOUT_MS);
  });
  try {
    const call = supabase.functions.invoke<{ books?: BookResult[] }>('google-books', { body: { q: query.trim() } });
    const { data, error } = await Promise.race([call, timeout]);
    if (error) throw error;
    return (data?.books ?? []).filter((b) => b.key && b.title && b.author).map((b) => ({ ...b, source: 'google_books' as const }));
  } finally {
    clearTimeout(timer);
  }
}

// Biblioman's budget is 3 requests in any 10 seconds for all readers, so it is asked only after a real pause: with
// the other sources' 350 ms, a slow typist spent it on "Вре", "Врем", "Време" and the whole title found nothing.
const BIBLIOMAN_DEBOUNCE_MS = 1000;
const BIBLIOMAN_TIMEOUT_MS = 6000;

/** Biblioman only has Bulgarian editions: ask it for Cyrillic text and ISBNs, and spare it anything else. */
export const asksBiblioman = (query: string) => guessLanguage(query) === 'bg' || isbnOf(query) !== null;

/** How long to wait before asking Biblioman for this text: null = don't, 0 = a pasted ISBN. */
export function bibliomanDelay(query: string): number | null {
  const delay = searchDelay(query);
  if (delay === null || !bibliomanEnabled() || !asksBiblioman(query)) return null;
  return delay && BIBLIOMAN_DEBOUNCE_MS;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// There is room in the budget again within 10 seconds: asking 4 times, 3.5 seconds apart, outlasts it.
const BUSY_ATTEMPTS = 4;
const BUSY_WAIT_MS = 3500;

type Busy = { busy?: boolean };

/**
 * Asks our biblioman Edge Function, which keeps to Biblioman's request budget; again while it is used up, unless the
 * answer is `enough` anyway or the reader has moved on (null).
 */
async function askBiblioman<T extends Busy>(
  body: object,
  { wait, signal, timeout, enough }: { wait: number; signal?: AbortSignal; timeout?: number; enough?: (data: T) => boolean },
): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await supabase.functions.invoke<T>('biblioman', { body, timeout });
    if (error) throw error;
    if (!data?.busy || enough?.(data) || attempt === BUSY_ATTEMPTS) return data;
    await sleep(wait);
    if (signal?.aborted) return null;
  }
}

/** Search Biblioman. Slower than the other sources when it is busy, so Add shows theirs meanwhile (withBiblioman). */
export async function searchBiblioman(query: string, signal?: AbortSignal, wait = BUSY_WAIT_MS): Promise<BookResult[]> {
  if (!bibliomanEnabled() || !asksBiblioman(query)) return [];
  const data = await askBiblioman<Busy & { books?: BookResult[] }>(
    { q: query.trim() },
    { wait, signal, timeout: BIBLIOMAN_TIMEOUT_MS, enough: (d) => !!d.books?.length },
  );
  return (data?.books ?? [])
    .filter((b) => b.key && b.title && b.author)
    .map((b) => ({ ...b, source: 'biblioman' as const, coverUrl: null }));
}

/** How an edition is divided, for the page of a book without its count; from a stored source_id ("24660#bg"). */
export async function bibliomanContents(sourceId: string, signal?: AbortSignal, wait = BUSY_WAIT_MS): Promise<BibliomanContents | null> {
  const id = /^([0-9]{1,10})#bg$/.exec(sourceId)?.[1];
  if (!bibliomanEnabled() || !id) return null;
  const data = await askBiblioman<Busy & Partial<BibliomanContents>>({ contents: id }, { wait, signal });
  return data && { chapters: data.chapters ?? null, parts: data.parts ?? null };
}

/**
 * An edition's cover for the confirm step: the function copies it from Biblioman to our side once and gives our
 * address, so the reader's phone never loads it from Biblioman. Null when there is none.
 */
export async function bibliomanPreviewCover(bibliomanId: string, signal?: AbortSignal, wait = BUSY_WAIT_MS): Promise<string | null> {
  if (!bibliomanEnabled() || !/^[0-9]{1,10}$/.test(bibliomanId)) return null;
  return (await askBiblioman<Busy & { url?: string | null }>({ preview: bibliomanId }, { wait, signal }))?.url ?? null;
}

/**
 * After a Biblioman edition is added: the function copies its cover to our side, once (Biblioman asked that readers'
 * phones don't load their server). A book without a cover just shows its typographic one.
 */
export async function keepBibliomanCover(storyId: string, wait = BUSY_WAIT_MS): Promise<void> {
  if (!bibliomanEnabled()) return;
  await askBiblioman({ cover: storyId }, { wait });
}

const MAX_RESULTS = 12;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
const sameBook = (b: BookResult) => `${norm(b.title)}|${norm(b.author.split(',')[0])}`;

/** The same title by the same author once, from the source listed first. */
function listed(books: BookResult[]): BookResult[] {
  const seen = new Set<string>();
  return books
    .filter((b) => {
      const id = sameBook(b);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, MAX_RESULTS);
}

/**
 * Open Library and Google Books at once: Google's first for Cyrillic text (it knows far more Bulgarian editions than
 * Open Library), else Open Library's. One source failing is fine; only both failing is an error. Biblioman is asked
 * apart (searchBiblioman), so its request budget never holds these up.
 */
export async function searchBooks(
  query: string,
  signal?: AbortSignal,
  google: (query: string) => Promise<BookResult[]> = searchGoogleBooks,
): Promise<BookResult[]> {
  const [ol, gb] = await Promise.allSettled([searchOpenLibrary(query, signal), google(query)]);
  if (ol.status === 'rejected' && gb.status === 'rejected') throw ol.reason;
  const fromOl = ol.status === 'fulfilled' ? ol.value : [];
  const fromGb = gb.status === 'fulfilled' ? gb.value : [];
  return listed(guessLanguage(query) === 'bg' ? [...fromGb, ...fromOl] : [...fromOl, ...fromGb]);
}

/** Of the editions found for a shorter text, those that fit what is typed now: they stay listed while it is searched. */
export const stillFitting = (query: string, books: BookResult[]): BookResult[] =>
  books.filter((b) => norm(`${b.title} ${b.author}`).includes(norm(query)));

/** The other sources' results with Biblioman's: first for Cyrillic text (the Bulgarian catalogue), else last. */
export const withBiblioman = (query: string, others: BookResult[], biblioman: BookResult[]): BookResult[] =>
  listed(guessLanguage(query) === 'bg' ? [...biblioman, ...others] : [...others, ...biblioman]);
