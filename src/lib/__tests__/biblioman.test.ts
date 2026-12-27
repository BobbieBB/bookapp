import { bibliomanLink } from '../../components/BibliomanCredit';
import {
  allowedOrigin,
  bibliomanId,
  bookUrl,
  contentsOf,
  cacheKey,
  editionKey,
  cleanQuery,
  coverFileName,
  coverDownloadUrl,
  coverOf,
  extensionOf,
  forApp,
  keptContents,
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
    expect(cacheKey('Тест')).toBe('v4:тест');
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
        parts: null,
        cover: 'https://biblioman.chitanka.info/thumb/covers/0/1/0/1/101-x.300.jpg',
      },
      { key: '103', source: 'biblioman', title: 'Странна година', author: 'Някой', year: null, pages: null, coverUrl: null, publisher: null, chapters: null, parts: null, cover: null },
    ]);
    expect(mapResults(null)).toEqual([]);
    expect(mapResults({ results: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, title: 'Т', author: 'А' })) })).toHaveLength(10);
  });
});

describe('what a search already gave about an edition', () => {
  const kept = mapResults({ results: [{ id: 101, title: 'Измислена книга', author: 'Някой', pageCount: '90', toc: 'Глава 1\nГлава 2\nГлава 3' }] });

  it('its chapters, or that its contents don’t say (nulls); undefined when not known', () => {
    expect(keptContents([{ books: kept }], '101')).toEqual({ chapters: 3, parts: null });
    expect(keptContents([{ books: [{ ...kept[0], chapters: null }] }], '101')).toEqual({ chapters: null, parts: null });
    expect(keptContents([{ books: kept }], '999')).toBeUndefined();
    // Kept before parts were (v3): not known.
    expect(keptContents([{ books: [{ key: '101', chapters: 3 }] }], '101')).toBeUndefined();
  });

  it('an edition asked about by itself is kept where no search can find it', () => {
    expect(editionKey('101')).not.toBe(cacheKey('101'));
    expect(editionKey('101')).toMatch(/^v4#/);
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

describe('how a table of contents divides a book (free text there)', () => {
  const chapters = (n: number) => ({ chapters: n, parts: null });
  const parts = (n: number) => ({ chapters: null, parts: n });
  const nothing = { chapters: null, parts: null };
  const lines = (n: number, line: (i: number) => string) => Array.from({ length: n }, (_, i) => line(i + 1)).join('\n');

  it('counts lines named "Глава", without the prologue and the epilogue', () => {
    expect(contentsOf('Пролог\nГлава 1\nГлава 2\nГлава 3\nГлава 4\nЕпилог')).toEqual(chapters(4));
    expect(contentsOf('Глава първа\r\nГлава втора\r\nГлава трета')).toEqual(chapters(3));
    expect(contentsOf('Глава I\t\t5\nГлава II\t\t9\nГлава III\t\t19')).toEqual(chapters(3));
    expect(contentsOf('Chapter 1. Фенерът\nChapter 2. Вратата\nChapter 3. Морето')).toEqual(chapters(3));
  });

  it('whichever way round, indented with dots, or with the title on the next line', () => {
    expect(contentsOf('Първа глава…9\nВтора глава…19\nТрета глава…62')).toEqual(chapters(3));
    expect(contentsOf('1 глава. ФЕНЕРЪТ / 5\n2 глава. ВРАТАТА / 13\n3 глава. МОРЕТО / 23')).toEqual(chapters(3));
    expect(contentsOf('… Глава 1. Фенерът…11\n. . . Глава 2. Вратата . . . 26\n\t Глава 3. Морето / 54')).toEqual(chapters(3));
    expect(contentsOf('ПЪРВА ГЛАВА\nВ която се пали фенер… 5\nВТОРА ГЛАВА\nВ която се затваря врата… 16\nТРЕТА ГЛАВА\nВ която няма море… 30')).toEqual(chapters(3));
  });

  it('reads numbers written as words, past twenty too', () => {
    const words = 'първа втора трета четвърта пета шеста седма осма девета десета единадесета дванайсета тринайсета четиринадесета петнайсета шестнайсета седемнайсета осемнайсета деветнайсета двайсета'.split(' ');
    const all = [...words, 'двадесет и първа', 'двайсет и втора'].map((w) => `Глава ${w}. Име`);
    expect(contentsOf(all.join('\n'))).toEqual(chapters(22));
    expect(contentsOf(all.filter((_, i) => i !== 20).join('\n'))).toEqual(nothing);
  });

  it('counts numbered lines, with a title or alone', () => {
    expect(contentsOf('I\nII\nIII\nIV\nV')).toEqual(chapters(5));
    expect(contentsOf('1.\n2.\n3.')).toEqual(chapters(3));
    expect(contentsOf('Предговор…5\n1. Фенерът…7\n2. Вратата…19\n3. Морето…33\nБележки…50', 60)).toEqual(chapters(3));
    expect(contentsOf('1 Фенерът…7\n2 Вратата…16\n3 Морето…24', 40)).toEqual(chapters(3));
    // A Roman numeral typed with Cyrillic letters.
    expect(contentsOf(lines(8, (i) => `${['І', 'ІІ', 'ІІІ', 'ІV', 'V', 'VІ', 'VІІ', 'VІІІ'][i - 1]}. Име…${i * 9}`), 90)).toEqual(chapters(8));
  });

  it('adds up chapters numbered again in each part', () => {
    expect(contentsOf('ЧАСТ ПЪРВА\nI. Фенерът…5\nII. Вратата…15\nЧАСТ ВТОРА\nI. Морето…25\nII. Брегът…35\nIII. Пясъкът…45', 60)).toEqual(chapters(5));
    expect(contentsOf('Част I\nГлава 1\nГлава 2\nЧаст II\nГлава 1\nГлава 2')).toEqual(chapters(4));
  });

  // PO, 27 Dec 2026: parts are offered as parts, never as a chapter count.
  it('parts are parts, by name or because each numbered section is long', () => {
    expect(contentsOf('Част първа…5\nЧаст втора…83\nЧаст трета…180\nЕпилог…257', 300)).toEqual(parts(3));
    expect(contentsOf('Първа част. Фенерът…7\nВтора част…Вратата…97', 200)).toEqual(parts(2));
    expect(contentsOf('I. Фенерът…15\nII. Вратата…147\nIII.Морето…171\nIV. Брегът…265\nV. Пясъкът…309\nЕпилог…364', 372)).toEqual(parts(5));
    // Long, but the book calls them chapters.
    expect(contentsOf('Глава първа…9\nГлава втора…73\nГлава трета…139', 364)).toEqual(chapters(3));
  });

  it('nothing when the list is shortened or has a gap', () => {
    expect(contentsOf('ЧАСТ ПЪРВА\nI. Фенерът…5\nII. Вратата…15\n.\n.\nЧАСТ ВТОРА\nI. Морето…99\nII. Брегът…110', 200)).toEqual(nothing);
    expect(contentsOf('Глава 1. Фенерът\nГлава 2. Вратата\nГлава 3. Морето\n…\nГлава 9. Брегът')).toEqual(nothing);
    expect(contentsOf('1. Фенерът\n2. Вратата\n3. Морето\n7. Брегът')).toEqual(nothing);
    expect(contentsOf('Част първа\nЧаст трета\nЧаст четвърта')).toEqual(nothing);
    // The last chapter's number can't be read (a typo): 3 would be one too few.
    expect(contentsOf('Първа глава\nВтора глава\nТрета глава\nЧетвъттта глава')).toEqual(nothing);
    // A second volume, numbered on from the first.
    expect(contentsOf('Глава 41\nГлава 42\nГлава 43')).toEqual(nothing);
  });

  it('nothing for anthologies, unnumbered titles, or parts whose own chapters have no numbers', () => {
    expect(contentsOf('Измислен разказ\nДруг разказ\nТрети разказ')).toEqual(nothing);
    expect(contentsOf('I. Машини\nНякой — Фенерът…7\nДруг — Вратата…25\nII. Хора\nНякой — Морето…48\nДруг — Брегът…61\nIII. Градове\nНякой — Пясъкът…84', 300)).toEqual(nothing);
    expect(contentsOf('Първа част\nФенерът / 5\nВратата / 22\nМорето / 41\nВтора част\nБрегът / 60\nПясъкът / 77', 100)).toEqual(nothing);
    expect(contentsOf('Глава 1\nГлава 2')).toEqual(nothing);
    expect(contentsOf(null)).toEqual(nothing);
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

