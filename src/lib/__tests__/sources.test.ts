import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { supabase } from '../supabase';
import { asksBiblioman, bibliomanContents, bibliomanPreviewCover, guessLanguage, isbnOf, keepBibliomanCover, normaliseAo3Link, searchBiblioman, searchBooks, searchDelay, withBiblioman, type BookResult } from '../sources';

describe('normaliseAo3Link', () => {
  it.each([
    ['https://archiveofourown.org/works/123', '123'],
    ['http://www.archiveofourown.org/works/123/chapters/456', '123'],
    ['archiveofourown.org/works/123?view_full_work=true', '123'],
    ['https://ao3.org/works/9#main', '9'],
    ['https://archiveofourown.org/collections/fluff/works/77', '77'],
    ['  HTTPS://ArchiveOfOurOwn.org/works/5  ', '5'],
  ])('%s → work %s', (input, id) => {
    expect(normaliseAo3Link(input)).toBe(`https://archiveofourown.org/works/${id}`);
  });

  it.each([
    '',
    'https://archiveofourown.org/users/someone',
    'https://archiveofourown.org/works/',
    'https://archiveofourown.org.evil.example/works/1',
    'https://evil.example/archiveofourown.org/works/1',
    'https://fanfiction.net/s/123',
    'javascript:alert(1)//archiveofourown.org/works/1',
  ])('rejects %p', (input) => {
    expect(normaliseAo3Link(input)).toBeNull();
  });
});

describe('isbnOf', () => {
  it('accepts ISBN-10 and ISBN-13 with hyphens and spaces', () => {
    expect(isbnOf('0-306-40615-2')).toBe('0306406152');
    expect(isbnOf('978 0 306 40615 7')).toBe('9780306406157');
    expect(isbnOf('080442957x')).toBe('080442957X');
  });

  it('rejects anything else', () => {
    expect(isbnOf('12345')).toBeNull();
    expect(isbnOf('The Hobbit')).toBeNull();
    expect(isbnOf('97803064061577')).toBeNull();
  });
});

// docs/DECISIONS.md, "Search-as-you-type": from 3 characters, after ~350 ms; a pasted ISBN at once.
describe('searchDelay', () => {
  it('does not search below 3 characters', () => {
    expect(searchDelay('')).toBeNull();
    expect(searchDelay('  ab  ')).toBeNull();
  });

  it('waits for a pause in typing', () => {
    expect(searchDelay('hob')).toBe(350);
  });

  it('searches a pasted ISBN immediately', () => {
    expect(searchDelay('978-0-306-40615-7')).toBe(0);
  });
});

describe('guessLanguage', () => {
  it('guesses Bulgarian from Cyrillic titles, English otherwise', () => {
    expect(guessLanguage('Под игото')).toBe('bg');
    expect(guessLanguage('The Hobbit')).toBe('en');
    expect(guessLanguage('')).toBe('en');
  });
});

// A stand-in for openlibrary.org on localhost: we never send test traffic to the volunteer-run API.
describe('searchBooks', () => {
  let server: Server;
  let last: { url: string; headers: IncomingHttpHeaders };
  let reply: { status: number; body: unknown };

  beforeAll(async () => {
    server = createServer((req, res) => {
      last = { url: req.url ?? '', headers: req.headers };
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    process.env.EXPO_PUBLIC_OPEN_LIBRARY_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    delete process.env.EXPO_PUBLIC_OPEN_LIBRARY_URL;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    reply = { status: 200, body: { docs: [] } };
  });

  it('identifies the app to Open Library and asks for at most 10 results', async () => {
    await searchBooks('the hobbit');
    expect(last.headers['user-agent']).toBe('Livami/0.1.0 (https://github.com/BobbieBB/bookapp)');
    const params = new URL(last.url, 'http://x').searchParams;
    expect(params.get('q')).toBe('the hobbit');
    expect(params.get('limit')).toBe('10');
  });

  it('searches by ISBN when the text is one', async () => {
    await searchBooks('978-0-306-40615-7');
    const params = new URL(last.url, 'http://x').searchParams;
    expect(params.get('isbn')).toBe('9780306406157');
    expect(params.has('q')).toBe(false);
  });

  it('maps results and drops ones without a title or author', async () => {
    reply.body = {
      docs: [
        { key: '/works/OL1W', title: 'The Hobbit', author_name: ['J. R. R. Tolkien'], first_publish_year: 1937, number_of_pages_median: 310, cover_i: 42 },
        { key: '/works/OL2W', title: 'No author' },
        { key: '/works/OL3W', author_name: ['No title'] },
      ],
    };
    expect(await searchBooks('hobbit')).toEqual([
      {
        key: '/works/OL1W',
        source: 'open_library',
        title: 'The Hobbit',
        author: 'J. R. R. Tolkien',
        year: 1937,
        pages: 310,
        coverUrl: 'https://covers.openlibrary.org/b/id/42-M.jpg',
      },
    ]);
  });

  it('fails loudly when Open Library errors and Google finds nothing either', async () => {
    reply = { status: 503, body: {} };
    const down = async (): Promise<BookResult[]> => Promise.reject(new Error('down'));
    await expect(searchBooks('hobbit', undefined, down)).rejects.toThrow(
      'Open Library search failed (503)',
    );
  });

  // PO, 19 Nov 2026: Google Books as a second source, through our Edge Function.
  const google = (over: Partial<BookResult>): BookResult => ({
    key: 'g1',
    source: 'google_books',
    title: 'Тютюн',
    author: 'Димитър Димитров',
    year: 1951,
    pages: 700,
    coverUrl: null,
    ...over,
  });
  const olDoc = (key: string, title: string, author: string) => ({ key, title, author_name: [author] });

  it('lists Google first for Cyrillic text and shows a book found in both only once', async () => {
    reply.body = { docs: [olDoc('/works/OL9W', 'Тютюн', 'Димитър Димитров'), olDoc('/works/OL8W', 'Тютюн и още', 'Друг')] };
    const found = await searchBooks('Тютюн', undefined, async () => [google({}), google({ key: 'g2', title: 'Тютюнев път' })]);
    expect(found.map((b) => `${b.source}:${b.key}`)).toEqual(['google_books:g1', 'google_books:g2', 'open_library:/works/OL8W']);
  });

  it('lists Open Library first for Latin text', async () => {
    reply.body = { docs: [olDoc('/works/OL1W', 'The Hobbit', 'J. R. R. Tolkien')] };
    const found = await searchBooks('hobbit', undefined, async () => [google({ key: 'g3', title: 'The Hobbit Companion', author: 'X' })]);
    expect(found.map((b) => b.source)).toEqual(['open_library', 'google_books']);
  });

  it('still shows Google results when Open Library is down, and the other way round', async () => {
    reply = { status: 503, body: {} };
    expect(await searchBooks('Тютюн', undefined, async () => [google({})])).toHaveLength(1);
    reply = { status: 200, body: { docs: [olDoc('/works/OL1W', 'The Hobbit', 'J. R. R. Tolkien')] } };
    expect(await searchBooks('hobbit', undefined, async () => Promise.reject(new Error('down')))).toHaveLength(1);
  });

  // PO, 20 Dec 2026: Biblioman, the Bulgarian catalogue, through our Edge Function.
  const biblio = (over: Partial<BookResult>): BookResult => ({
    key: '24660',
    source: 'biblioman',
    title: 'Тютюн',
    author: 'Димитър Димитров',
    year: 1975,
    pages: 640,
    coverUrl: null,
    publisher: 'Български писател',
    ...over,
  });

  it('lists Biblioman first for Cyrillic text; one Bulgarian edition shown once', () => {
    const found = withBiblioman('Тютюн', [google({}), google({ key: 'g2', title: 'Тютюнев път' })], [biblio({})]);
    expect(found.map((b) => `${b.source}:${b.key}`)).toEqual(['biblioman:24660', 'google_books:g2']);
  });

  it('lists Biblioman last for Latin text', () => {
    const hobbit = google({ key: 'g3', title: 'The Hobbit', author: 'J. R. R. Tolkien' });
    const found = withBiblioman('9780306406157', [hobbit], [biblio({ title: 'Хобит', author: 'Толкин' })]);
    expect(found.map((b) => b.source)).toEqual(['google_books', 'biblioman']);
  });

  it('asks Biblioman only about Cyrillic text and ISBNs', () => {
    expect(asksBiblioman('Тютюн')).toBe(true);
    expect(asksBiblioman('978-954-0-12345-6')).toBe(true);
    expect(asksBiblioman('the hobbit')).toBe(false);
  });
});

describe('while Biblioman’s shared request budget is used up', () => {
  let answers: object[];
  const invoke = jest.fn(async (_name: string, _options: object) => ({ data: answers.length > 1 ? answers.shift() : answers[0], error: null }));

  beforeEach(() => {
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
    invoke.mockClear();
    jest.spyOn(supabase, 'functions', 'get').mockReturnValue({ invoke } as unknown as typeof supabase.functions);
  });
  afterEach(() => {
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
    jest.restoreAllMocks();
  });

  it('the confirm step asks again until there is room', async () => {
    answers = [{ url: null, busy: true }, { url: null, busy: true }, { url: 'https://ours.example/bm-101.jpg' }];
    expect(await bibliomanPreviewCover('101', undefined, 1)).toBe('https://ours.example/bm-101.jpg');
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it('an edition without a cover is asked about once', async () => {
    answers = [{ url: null }];
    expect(await bibliomanPreviewCover('101', undefined, 1)).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('gives up after a while', async () => {
    answers = [{ url: null, busy: true }];
    expect(await bibliomanPreviewCover('101', undefined, 1)).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(4);
  });

  it('stops asking once the reader has left the confirm step', async () => {
    answers = [{ url: null, busy: true }];
    const left = new AbortController();
    const asked = bibliomanPreviewCover('101', left.signal, 20);
    left.abort();
    expect(await asked).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  const found = { key: '101', source: 'biblioman', title: 'Измислена', author: 'Някой' };

  it('a search asks again until there is room', async () => {
    answers = [{ books: [], busy: true }, { books: [found] }];
    expect((await searchBiblioman('Измислена', undefined, 1)).map((b) => b.key)).toEqual(['101']);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('a search that is busy but has older kept answers shows those', async () => {
    answers = [{ books: [found], busy: true }];
    expect((await searchBiblioman('Измислена', undefined, 1)).map((b) => b.key)).toEqual(['101']);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('a search stops asking once the reader types on', async () => {
    answers = [{ books: [], busy: true }];
    const typedOn = new AbortController();
    const asked = searchBiblioman('Измисл', typedOn.signal, 20);
    typedOn.abort();
    expect(await asked).toEqual([]);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('a book’s page asks again how the edition is divided', async () => {
    answers = [{ chapters: null, parts: null, busy: true }, { chapters: null, parts: 5 }];
    expect(await bibliomanContents('101#bg', undefined, 1)).toEqual({ chapters: null, parts: 5 });
    expect(invoke.mock.calls.map((c) => c[1])).toEqual([{ body: { contents: '101' } }, { body: { contents: '101' } }]);
    expect(await bibliomanContents('/works/OL1W#en', undefined, 1)).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('an added book’s cover is asked for again too', async () => {
    answers = [{ cover_url: null, busy: true }, { cover_url: null, busy: true }, { cover_url: 'livami-cover:x' }];
    await keepBibliomanCover('00000000-0000-0000-0000-000000000001', 1);
    expect(invoke).toHaveBeenCalledTimes(3);
  });
});
