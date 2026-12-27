import { bibliomanLink } from '../../components/BibliomanCredit';
import {
  allowedOrigin,
  bibliomanId,
  bookUrl,
  chaptersFromToc,
  cacheKey,
  cleanQuery,
  coverFileName,
  coverDownloadUrl,
  coverOf,
  extensionOf,
  forApp,
  keptCover,
  mapResults,
  previewFileName,
  searchUrl,
} from '../../../supabase/functions/biblioman/biblioman';
import { allowedOrigin as googleOrigin } from '../../../supabase/functions/google-books/books';

// The biblioman Edge Function's own logic (docs/DECISIONS.md "Biblioman"). The Deno entry point only adds the
// request budget, the cache and the network. Invented books only.

describe('addresses', () => {
  it('searches text, and an ISBN as an ISBN, always with "please" (their bot check)', () => {
    expect(searchUrl('Измислена книга')).toBe(
      'https://biblioman.chitanka.info/books.json?q=%D0%98%D0%B7%D0%BC%D0%B8%D1%81%D0%BB%D0%B5%D0%BD%D0%B0+%D0%BA%D0%BD%D0%B8%D0%B3%D0%B0&please',
    );
    expect(searchUrl('978-954-0-12345-6')).toBe('https://biblioman.chitanka.info/books.json?q=isbn%3A9789540123456&please');
  });

  it('one edition, only from a Biblioman source_id', () => {
    expect(bookUrl('24660#bg')).toBe('https://biblioman.chitanka.info/books/24660.json?please');
    expect(bookUrl('24660#en')).toBeNull();
    expect(bookUrl('../x#bg')).toBeNull();
  });

  it('the same search, whatever its case', () => {
    expect(cacheKey('Измислена')).toBe(cacheKey('измислена'));
    expect(cacheKey('Тест')).toBe('v3:тест');
    expect(cleanQuery('  Из   мислена ')).toBe('Из мислена');
    expect(cleanQuery('аб')).toBeNull();
  });

  it('credits an edition with a link to it', () => {
    expect(bibliomanLink('24660#bg')).toBe('https://biblioman.chitanka.info/books/24660');
    expect(bibliomanLink('24660')).toBe('https://biblioman.chitanka.info/books/24660');
    expect(bibliomanLink('javascript:x')).toBeNull();
  });
});

describe('mapResults', () => {
  it('maps editions, keeping the cover address for ourselves, and drops ones without a title or an author', () => {
    const body = {
      results: [
        {
          id: 101,
          title: ' Измислена книга ',
          author: 'Измислен Автор',
          publisher: 'Измислено издателство',
          publishingYear: '1987',
          pageCount: '312',
          urls: { coverSmall: 'https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg' },
        },
        { id: 102, title: 'Без автор', author: '' },
        { id: 103, title: 'Странна година', author: 'Някой', publishingYear: 'около 1900', pageCount: null },
      ],
    };
    expect(mapResults(body)).toEqual([
      {
        key: '101',
        source: 'biblioman',
        title: 'Измислена книга',
        author: 'Измислен Автор',
        year: 1987,
        pages: 312,
        coverUrl: null,
        publisher: 'Измислено издателство',
        chapters: null,
        cover: 'https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg',
      },
      { key: '103', source: 'biblioman', title: 'Странна година', author: 'Някой', year: null, pages: null, coverUrl: null, publisher: null, chapters: null, cover: null },
    ]);
    expect(mapResults(null)).toEqual([]);
    expect(mapResults({ results: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, title: 'Т', author: 'А' })) })).toHaveLength(10);
  });
});

describe('the cover address a search already gave', () => {
  const kept = mapResults({
    results: [
      { id: 101, title: 'Измислена книга', author: 'Измислен Автор', urls: { coverSmall: '/thumb/covers/0/1/0/1/101-x.300.jpg' } },
      { id: 102, title: 'Без корица', author: 'Някой' },
    ],
  });

  it('never goes to the app', () => {
    expect(JSON.stringify(forApp(kept))).not.toContain('chitanka.info');
    expect(forApp(kept).map((b) => b.key)).toEqual(['101', '102']);
  });

  it('is found by edition, so the edition isn’t asked for again', () => {
    expect(keptCover([{ books: kept }], '101')).toBe('https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg');
  });

  it('tells "has no cover" (null) from "not known" (undefined)', () => {
    expect(keptCover([{ books: kept }], '102')).toBeNull();
    expect(keptCover([{ books: kept }], '999')).toBeUndefined();
    expect(keptCover([], '101')).toBeUndefined();
    expect(keptCover(null, '101')).toBeUndefined();
    // Kept before covers were (v2): not known.
    expect(keptCover([{ books: forApp(kept) }], '101')).toBeUndefined();
  });
});

describe('covers', () => {
  it('takes the 300px cover, on Biblioman only', () => {
    expect(coverOf({ urls: { coverSmall: '/thumb/covers/0/1/0/1/101-x.300.jpg' } })).toBe(
      'https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg',
    );
    expect(coverOf({ urls: { coverSmall: 'https://elsewhere.example/a.jpg' } })).toBeNull();
    expect(coverOf({ urls: { coverSmall: null, cover: null } })).toBeNull();
  });

  it('keeps JPEG, PNG and WebP, named for the story', () => {
    expect(extensionOf('image/jpeg; charset=binary')).toBe('jpg');
    expect(extensionOf('text/html')).toBeNull();
    expect(coverFileName('00000000-0000-0000-0000-000000000001', 'jpg')).toBe('00000000-0000-0000-0000-000000000001-bm.jpg');
  });
});

it('lets the web app, its preview deployments and local dev call the functions; nobody else', () => {
  for (const ok of [allowedOrigin, googleOrigin]) {
    expect(ok('https://livami.expo.app')).toBe(true);
    expect(ok('https://livami--6memc3i1io.expo.app')).toBe(true);
    expect(ok('http://localhost:8081')).toBe(true);
    expect(ok('https://evil--livami.expo.app')).toBe(false);
    expect(ok('https://livami--x.expo.app.evil.example')).toBe(false);
  }
});

describe('chapters from the table of contents (free text there)', () => {
  it('counts lines that are plainly chapters', () => {
    expect(chaptersFromToc('Пролог\nГлава 1\nГлава 2\nГлава 3\nГлава 4\nЕпилог')).toBe(4);
    expect(chaptersFromToc('Глава първа\r\nГлава втора\r\nГлава трета')).toBe(3);
    expect(chaptersFromToc('I\nII\nIII\nIV\nV')).toBe(5);
    expect(chaptersFromToc('1.\n2.\n3.')).toBe(3);
  });
  it('nothing for anything else', () => {
    expect(chaptersFromToc('Измислен разказ\nДруг разказ\nТрети разказ')).toBeNull();
    expect(chaptersFromToc('Глава 1\nГлава 2')).toBeNull();
    expect(chaptersFromToc(null)).toBeNull();
  });
});

it('a cover copied before adding is named for the edition; only Biblioman ids are accepted', () => {
  expect(previewFileName('24660', 'jpg')).toBe('bm-24660.jpg');
  expect(bibliomanId('24660')).toBe('24660');
  expect(bibliomanId('../x')).toBeNull();
  expect(bibliomanId(24660)).toBeNull();
});

it('downloads a cover with a file name before "please": without one Biblioman answers 404', () => {
  expect(coverDownloadUrl('https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg')).toBe(
    'https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg/cover.jpg?please',
  );
  expect(coverDownloadUrl('https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.png')).toBe(
    'https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.png/cover.png?please',
  );
});

