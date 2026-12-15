import { bareTitle, goodreadsDay, importGoodreads, looksLikeFanfic, parseCsv, parseGoodreadsExport, pickMatch, type GoodreadsBook } from '../goodreads';
import type { BookResult } from '../sources';

// Invented books only (no real readers' data). The header is Goodreads' export header.
const HEADER =
  'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies';
const row = (title: string, author: string, isbn13: string, rating: number, shelf: string, review = '', dateRead = '', readCount = 1) =>
  `1,"${title}",${author},,,="",="${isbn13}",${rating},4.1,Pub,Paperback,300,2020,2020,${dateRead},2026/01/01,,,${shelf},"${review}",,,${readCount},0`;

describe('parseCsv', () => {
  it('keeps commas, line breaks and doubled quotes inside quoted fields', () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\nd,e,f\n')).toEqual([
      ['a', 'b, c', 'say "hi"\nthere'],
      ['d', 'e', 'f'],
    ]);
  });
});

describe('parseGoodreadsExport', () => {
  const file = [
    HEADER,
    row('The Lantern Keeper (Lanterns, #1)', 'Mira Vale', '9781234567897', 5, 'read', 'Loved it, truly.\nAgain.', '2024/03/15', 3),
    row('Undated Harbour', 'Lio Brant', '', 0, 'read'),
    row('Paper Wings', 'Ivo Stern', '', 0, 'currently-reading'),
    row('Salt and Ember', 'Ana Dove', '', 3, 'to-read'),
    row('Never Mind', 'Some One', '', 0, 'did-not-finish'),
  ].join('\n');

  it('reads the three shelves, the ISBN, whole stars (0 = none), without the series and without reviews', () => {
    expect(parseGoodreadsExport(file)).toEqual<GoodreadsBook[]>([
      { title: 'The Lantern Keeper', author: 'Mira Vale', isbn: '9781234567897', shelf: 'read', rating: 5, read: { on: '2024-03-15', times: 3 } },
      { title: 'Undated Harbour', author: 'Lio Brant', isbn: null, shelf: 'read', rating: null, read: { on: null, times: 1 } },
      { title: 'Paper Wings', author: 'Ivo Stern', isbn: null, shelf: 'currently-reading', rating: null },
      { title: 'Salt and Ember', author: 'Ana Dove', isbn: null, shelf: 'to-read', rating: 3 },
    ]);
  });

  it('reads Goodreads days, and nothing that is not a real day', () => {
    expect(goodreadsDay('2024/3/5')).toBe('2024-03-05');
    expect(goodreadsDay('2023/02/30')).toBeNull();
    expect(goodreadsDay('')).toBeNull();
    expect(goodreadsDay('15.03.2024')).toBeNull();
  });

  it('refuses a file that is not a Goodreads export', () => {
    expect(() => parseGoodreadsExport('name,email\nx,y')).toThrow('not a Goodreads export');
  });
});

describe('bareTitle', () => {
  it('drops a trailing series, keeps other brackets', () => {
    expect(bareTitle('The Two Lamps (Lamps, #2)')).toBe('The Two Lamps');
    expect(bareTitle('Tales (Collected)')).toBe('Tales (Collected)');
  });
});

describe('pickMatch', () => {
  const book: GoodreadsBook = { title: 'The Lantern Keeper', author: 'M. Vale', isbn: null, shelf: 'read', rating: null };
  const r = (title: string, author: string): BookResult => ({ key: title, source: 'open_library', title, author, year: null, pages: null, coverUrl: null });

  it('by title: the result with the same title and author, not just the first', () => {
    expect(pickMatch(book, [r('Lantern Craft', 'M. Vale'), r('The Lantern Keeper', 'Mira Vale')], false)?.title).toBe('The Lantern Keeper');
  });

  it('by title: nothing when no result is that book', () => {
    expect(pickMatch(book, [r('The Lantern Keeper', 'Someone Else')], false)).toBeNull();
  });

  it('by ISBN: the first result', () => {
    expect(pickMatch(book, [r('Anything', 'Anyone')], true)?.title).toBe('Anything');
  });
});

describe('fics in a Goodreads export (PO bug, 1 Dec 2026)', () => {
  // Invented works; the columns are Goodreads' own (Publisher, Bookshelves).
  const ficRow = (title: string, publisher: string, shelves: string) =>
    `1,"${title}",some_writer,,,="",="",4,4.5,${publisher},ebook,,2024,2024,,2026/01/01,"${shelves}",,read,,,,1,0`;

  it('knows a fic by its fanfiction publisher or the reader’s fic shelf', () => {
    expect(looksLikeFanfic('Archive of Our Own', '')).toBe(true);
    expect(looksLikeFanfic('AO3', '')).toBe(true);
    expect(looksLikeFanfic('', 'favourites, fanfic')).toBe(true);
    expect(looksLikeFanfic('', 'ao3-reads')).toBe(true);
    expect(looksLikeFanfic('', 'fics')).toBe(true);
    expect(looksLikeFanfic('Penguin', 'fantasy, romance, to-reread')).toBe(false);
    expect(looksLikeFanfic('Bloomsbury', 'fiction')).toBe(false);
  });

  it('marks them in the file and never searches for or adds them', async () => {
    const books = parseGoodreadsExport([HEADER, ficRow('A Made-Up Fic', 'Archive of Our Own', ''), ficRow('Another Invented Fic', '', 'fanfiction')].join('\n'));
    expect(books.every((b) => b.fanfic)).toBe(true);
    const search = jest.fn();
    const result = await importGoodreads('user', books, { search, pauseMs: 0 });
    expect(search).not.toHaveBeenCalled();
    expect(result.fics.map((b) => b.title)).toEqual(['A Made-Up Fic', 'Another Invented Fic']);
    expect(result.added).toEqual([]);
  });
});
