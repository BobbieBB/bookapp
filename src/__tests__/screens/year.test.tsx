import { fireEvent, screen, within } from '@testing-library/react-native';

import YearScreen, { defaultYear, groupDigits, shareMessage, yearImageOf } from '../../../app/year';
import { bannerYear } from '../../components/YearBanner';
import { failRequests } from '../../../test/network';
import { renderScreen } from '../../../test/router';
import { translate } from '../../i18n';
import { createBook, addToLibrary } from '../../lib/stories';
import { supabase } from '../../lib/supabase';
import { goalProgress, saveReadingGoal, summarise, type YearReading, type YearStory } from '../../lib/yearInReading';

// The year in reading (docs/DECISIONS.md, "Year in reading"). Invented books only.
const password = 'test-password-1234';
const run = Date.now().toString(36);

describe('the screen', () => {
  beforeAll(async () => {
    const { data, error } = await supabase.auth.signUp({ email: `year-${run}@example.test`, password });
    if (error || !data.user) throw error ?? new Error('could not sign up');
    await supabase.from('profiles').insert({ id: data.user.id, username: `year_${run}` }).throwOnError();
    const book = await createBook(
      { key: `/works/OL${run}YW`, source: 'open_library', title: 'An Invented Long Book', author: 'E. Writer', year: 2001, pages: 812, coverUrl: null },
      { chapters: null },
      'en',
    );
    await addToLibrary(book.id, 'currently_reading');
    await supabase.from('library_entries').update({ status: 'finished' }).eq('story_id', book.id).eq('user_id', data.user.id).throwOnError();
  });

  it('shows what was finished this year', async () => {
    const year = new Date().getFullYear();
    await renderScreen('en', { year: YearScreen }, `/year?year=${year}`);
    const card = within(await screen.findByTestId('year-card', {}, { timeout: 8000 }));
    expect(card.getByText(`My ${year} in reading`)).toBeOnTheScreen();
    expect(card.getByText('1 story finished')).toBeOnTheScreen();
    expect(card.getByText('1 book · 0 fics')).toBeOnTheScreen();
    expect(card.getByText('An Invented Long Book · 812 pages')).toBeOnTheScreen();
    expect(screen.getByText('Share')).toBeOnTheScreen();
  });

  // A goal that didn't load looked like "no goal", and Save goals then deleted it (found 29 Dec 2026).
  it('goals that can’t be loaded are not shown as empty, and can’t be saved over', async () => {
    const year = new Date().getFullYear();
    const { data } = await supabase.auth.getUser();
    await saveReadingGoal(data.user!.id, year, { books: 24, fics: null });
    const online = failRequests((url, method) => method === 'GET' && url.includes('/rest/v1/reading_goals'));
    try {
      await renderScreen('en', { year: YearScreen }, `/year?year=${year}`);
      expect(await screen.findByText('Couldn’t load your goals.', {}, { timeout: 15000 })).toBeOnTheScreen();
      expect(screen.getByText('1 story finished')).toBeOnTheScreen(); // the year itself still shows
      expect(screen.queryByText('Save goals')).toBeNull();
    } finally {
      online();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByDisplayValue('24', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByText('Couldn’t load your goals.')).toBeNull();
  }, 40000);
});

const story = (id: string, kind: 'book' | 'fanfic', extra: Partial<YearStory> = {}): YearStory => ({
  id,
  kind,
  title: id,
  author_name: 'Someone',
  cover_url: null,
  page_count: null,
  published_sections: null,
  total_sections: null,
  fandoms: [],
  ...extra,
});
let n = 0;
const reading = (s: YearStory, finished_on: string | null): YearReading => ({ id: `r${++n}`, finished_on, created_at: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`, story: s });

describe('summarise', () => {
  const long = story('long', 'book', { page_count: 900 });
  const short = story('short', 'book', { page_count: 200 });
  const ficA = story('ficA', 'fanfic', { published_sections: 30, fandoms: ['Invented Fandom'] });
  const ficB = story('ficB', 'fanfic', { total_sections: 10, fandoms: ['Invented Fandom', 'Other Made-Up'] });
  const all = [
    reading(short, '2025-06-01'),
    reading(short, '2026-03-02'),
    reading(long, '2026-03-20'),
    reading(ficA, '2026-07-04'),
    reading(ficB, '2026-07-05'),
    reading(ficA, null),
  ];

  it('counts the year, its pages and chapters, rereads and the rest', () => {
    const s = summarise(all, 2026, new Set(['long']));
    expect(s.finished.map((r) => r.story.id)).toEqual(['short', 'long', 'ficA', 'ficB']);
    expect([s.books, s.fics, s.pages, s.chapters, s.rereads]).toEqual([2, 2, 1100, 40, 1]);
    expect([s.busiestMonth, s.busiestMonthCount]).toEqual([3, 2]);
    expect(s.topFandom).toEqual({ name: 'Invented Fandom', count: 2 });
    expect(s.longest?.id).toBe('long');
    expect(s.favourites.map((f) => f.id)).toEqual(['long']);
    expect(s.undated).toBe(1);
    expect(s.years).toEqual([2026, 2025]);
  });

  it('an empty year', () => {
    const s = summarise(all, 2024, new Set());
    expect([s.finished.length, s.busiestMonth, s.topFandom, s.longest]).toEqual([0, null, null, null]);
  });

  it('a text to share', () => {
    const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params);
    expect(shareMessage(summarise(all, 2026, new Set()), t, 'en')).toBe(
      'My 2026 in reading on Livami: 4 stories finished (2 books · 2 fics). 1,100 pages. 40 fic chapters. https://livami.app',
    );
  });
});

it('January shows last year; digits are grouped', () => {
  expect(defaultYear(new Date(2027, 0, 10))).toBe(2026);
  expect(defaultYear(new Date(2026, 11, 16))).toBe(2026);
  expect(groupDigits(12480, 'en')).toBe('12,480');
  expect(groupDigits(12480, 'bg')).toBe('12 480');
});

describe('goals (optional)', () => {
  it('how far a goal got', () => {
    expect(goalProgress(18, 24)).toEqual({ share: 0.75, reached: false });
    expect(goalProgress(30, 24)).toEqual({ share: 1, reached: true });
    expect(goalProgress(5, null)).toBeNull();
  });

  it('the shareable image has a section per kind, with the goal', () => {
    const books = [1, 2, 3].map((i) => reading(story(`gb${i}`, 'book', { page_count: 100 }), `2026-0${i}-10`));
    const fic = reading(story('gf1', 'fanfic', { total_sections: 20, fandoms: ['Invented Fandom'] }), '2026-05-01');
    const s = summarise([...books, fic], 2026, new Set(), { books: 3, fics: 10 });
    const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params);
    const image = yearImageOf(s, t, 'en');
    expect(image.sections.map((x) => x.title)).toEqual(['Books', 'Fanfiction', 'Highlights']);
    expect(image.sections[0].goal?.text).toBe('Goal of 3 reached! 🎉');
    expect(image.sections[1].goal?.text).toBe('1 of 10 · goal');
    expect(image.fileName).toBe('livami-2026.png');
  });
});

it('the Home banner: December for this year, January for last year, never otherwise', () => {
  expect(bannerYear(new Date(2026, 11, 27))).toBe(2026);
  expect(bannerYear(new Date(2027, 0, 5))).toBe(2026);
  expect(bannerYear(new Date(2027, 5, 5))).toBeNull();
});

