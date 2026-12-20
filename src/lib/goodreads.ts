// Import from Goodreads (PO, 22 Nov 2026, issue #111; built 27 Nov 2026). Goodreads has no API for new apps, so
// readers export their library as a CSV file (goodreads.com, on a computer: My Books → Import and export → Export
// Library) and Livami reads that file. Nothing else is fetched from Goodreads, and the file itself is not kept:
// only the resulting library entries and ratings.
//
// v1: books only (fics are recognised and skipped, see looksLikeFanfic); shelves → statuses (read → Finished, currently-reading → Currently Reading, to-read → Want to
// Read; other shelves ignored); whole-star ratings; no reviews (they would become public here). Each row is
// matched by ISBN, else by title and author, through our usual book search; rows that don't match are listed at
// the end so the reader can add them by hand. A book already in the library is skipped, not doubled. Imported
// books have no chapter count yet: the reader sets it on the book's page, and its rooms open from then on.
import { likeness, normalise } from './sameFic';
import { guessLanguage, searchBooks, type BookResult } from './sources';
import { addToLibrary, createBook, findStory } from './stories';
import { rateBook } from './reviews';
import { supabase } from './supabase';
import type { LibraryStatus, Story } from './types';

export type GoodreadsShelf = 'read' | 'currently-reading' | 'to-read';

export type GoodreadsBook = {
  title: string;
  author: string;
  isbn: string | null;
  shelf: GoodreadsShelf;
  /** 1–5, or null when not rated (Goodreads writes 0). */
  rating: number | null;
  /** A fic shelved on Goodreads: never imported (fanfiction authors' wishes, docs/DECISIONS.md). */
  fanfic?: true;
};

/**
 * Whether a Goodreads row is a fic, not a book (PO bug report, 1 Dec 2026: fics were imported as books). Goodreads has
 * no "fanfiction" type, so we go by what readers and librarians put there: a fanfiction site as the publisher, or
 * the reader's own shelf for fics.
 */
export function looksLikeFanfic(publisher: string, shelves: string): boolean {
  if (/archive of our own|\bao3\b|fanfiction|fan fiction|fanfic|wattpad|livejournal|tumblr|quotev/i.test(publisher)) return true;
  return shelves
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .some((s) => /fan-?fic|fan-?fiction|^fics?$|^ao3|-ao3$|^ao3-|fanworks?/.test(s));
}

export const SHELF_STATUS: Record<GoodreadsShelf, LibraryStatus> = {
  read: 'finished',
  'currently-reading': 'currently_reading',
  'to-read': 'want_to_read',
};

/** RFC 4180 CSV: quoted fields may hold commas, line breaks and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Goodreads writes ISBNs as ="9780261103573" (so spreadsheets keep the zeros); empty as ="". */
function cleanIsbn(raw: string | undefined): string | null {
  const digits = (raw ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();
  return digits.length === 13 || digits.length === 10 ? digits : null;
}

/** "The Two Towers (The Lord of the Rings, #2)" → "The Two Towers": the series goes, the title stays. */
export function bareTitle(title: string): string {
  return title.replace(/\s*\([^()]*#\s*[\d.]+[^()]*\)\s*$/, '').trim();
}

/**
 * The books in a Goodreads export, on the three shelves we import. Throws when the file isn't a Goodreads export,
 * so the screen can say so instead of importing nothing.
 */
export function parseGoodreadsExport(text: string): GoodreadsBook[] {
  const [header, ...rows] = parseCsv(text);
  const col = (name: string) => header?.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase()) ?? -1;
  const title = col('Title');
  const author = col('Author');
  const shelf = col('Exclusive Shelf');
  if (title < 0 || author < 0 || shelf < 0) throw new Error('not a Goodreads export');
  const isbn13 = col('ISBN13');
  const isbn10 = col('ISBN');
  const rating = col('My Rating');
  const publisher = col('Publisher');
  const shelves = col('Bookshelves');
  const books: GoodreadsBook[] = [];
  for (const r of rows) {
    const s = r[shelf]?.trim() as GoodreadsShelf;
    if (!(s in SHELF_STATUS)) continue;
    const t = bareTitle(r[title] ?? '');
    const a = (r[author] ?? '').trim();
    if (!t || !a) continue;
    const stars = Number(r[rating] ?? 0);
    books.push({
      title: t,
      author: a,
      isbn: cleanIsbn(r[isbn13]) ?? cleanIsbn(r[isbn10]),
      shelf: s,
      rating: Number.isInteger(stars) && stars >= 1 && stars <= 5 ? stars : null,
      ...(looksLikeFanfic(r[publisher] ?? '', r[shelves] ?? '') ? { fanfic: true as const } : {}),
    });
  }
  return books;
}

const surname = (name: string) => normalise(name.split(',')[0]).split(' ').pop() ?? '';

/** Same book: nearly the same title (series dropped) and the same author's surname (or nearly the same name). */
export function sameBook(a: { title: string; author: string }, b: { title: string; author: string }): boolean {
  return (
    likeness(bareTitle(a.title), bareTitle(b.title)) >= 0.85 &&
    (surname(a.author) === surname(b.author) || likeness(a.author, b.author) >= 0.6)
  );
}

/** The search result that is this book: by ISBN the first one; by title, one whose title and author match. */
export function pickMatch(book: GoodreadsBook, results: BookResult[], byIsbn: boolean): BookResult | null {
  if (byIsbn) return results[0] ?? null;
  return results.find((r) => sameBook(r, book)) ?? null;
}

type Known = Pick<Story, 'id' | 'title' | 'author_name' | 'total_sections'>;

/**
 * A book already on Livami with this title and author, whatever its source (PO bug report, 1 Dec 2026: imported books
 * doubled books added by hand, and the copies had no chapter count). One with a chapter count wins, so the reader
 * joins its rooms.
 */
async function bookOnLivami(title: string, author: string): Promise<Known | null> {
  const { data, error } = await supabase
    .from('stories')
    .select('id, title, author_name, total_sections')
    .eq('kind', 'book')
    .ilike('title', `${bareTitle(title).replace(/[%_\\]/g, (c) => `\\${c}`)}%`)
    .limit(20);
  if (error) throw error;
  const same = ((data ?? []) as Known[]).filter((k) => sameBook({ title: k.title, author: k.author_name }, { title, author }));
  return same.find((k) => k.total_sections != null) ?? same[0] ?? null;
}

export type ImportResult = {
  added: GoodreadsBook[];
  already: GoodreadsBook[];
  notFound: GoodreadsBook[];
  failed: GoodreadsBook[];
  /** Fics in the file: skipped, never searched for or added. */
  fics: GoodreadsBook[];
};

export type ImportOptions = {
  onProgress?: (done: number, total: number) => void;
  /** Checked before each book: true stops the import (what's done stays done). */
  shouldStop?: () => boolean;
  /** Between books, so Open Library (volunteer-run) isn't flooded. */
  pauseMs?: number;
  search?: (query: string) => Promise<BookResult[]>;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** An import searches hundreds of titles: it leaves Biblioman's shared request budget to readers searching by hand. */
const spareBiblioman = async (): Promise<BookResult[]> => [];

/** One book after another into the reader's library. */
export async function importGoodreads(userId: string, books: GoodreadsBook[], options: ImportOptions = {}): Promise<ImportResult> {
  const { onProgress, shouldStop, pauseMs = 400, search = (q: string) => searchBooks(q, undefined, undefined, spareBiblioman) } = options;
  const result: ImportResult = { added: [], already: [], notFound: [], failed: [], fics: [] };
  // The reader's books, so one they already have (added by hand, or from another edition) isn't added twice.
  const own = books.some((b) => !b.fanfic)
    ? (
        await supabase
          .from('library_entries')
          .select('story:stories!inner(title, author_name, kind)')
          .eq('user_id', userId)
          .eq('story.kind', 'book')
          .throwOnError()
      ).data
    : [];
  const mine = ((own ?? []) as unknown as { story: { title: string; author_name: string } }[]).map((r) => ({
    title: r.story.title,
    author: r.story.author_name,
  }));
  for (let i = 0; i < books.length; i++) {
    if (shouldStop?.()) break;
    const book = books[i];
    if (book.fanfic) {
      result.fics.push(book);
      onProgress?.(i + 1, books.length);
      continue;
    }
    if (mine.some((m) => sameBook(m, book))) {
      result.already.push(book);
      onProgress?.(i + 1, books.length);
      continue;
    }
    try {
      let match: BookResult | null = null;
      if (book.isbn) match = pickMatch(book, await search(book.isbn), true);
      if (!match) match = pickMatch(book, await search(`${book.title} ${book.author}`), false);
      if (!match) {
        result.notFound.push(book);
      } else {
        const language = guessLanguage(book.title);
        const story =
          (await bookOnLivami(match.title, match.author)) ??
          (await findStory({ book: match, language })) ??
          (await createBook(match, { chapters: null }, language));
        const { data: have, error } = await supabase
          .from('library_entries')
          .select('story_id')
          .eq('story_id', story.id)
          .eq('user_id', userId)
          .maybeSingle();
        if (error) throw error;
        if (have) {
          result.already.push(book);
        } else {
          await addToLibrary(story.id, SHELF_STATUS[book.shelf]);
          if (book.rating) await rateBook(story.id, book.rating);
          result.added.push(book);
          mine.push({ title: story.title, author: story.author_name });
        }
      }
    } catch {
      result.failed.push(book);
    }
    onProgress?.(i + 1, books.length);
    if (pauseMs && i < books.length - 1) await sleep(pauseMs);
  }
  return result;
}
