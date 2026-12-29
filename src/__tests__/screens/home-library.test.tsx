import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Share } from 'react-native';

import Home from '../../../app/(tabs)/index';
import Library from '../../../app/(tabs)/library';
import { failRequests } from '../../../test/network';
import { renderScreen as renderRoute } from '../../../test/router';
import type { Language } from '../../i18n';
import { addToLibrary, createBook, createFic } from '../../lib/stories';
import { HOME_FIRST_STORAGE_KEY } from '../../lib/homeFirst';
import { supabase } from '../../lib/supabase';

// A real reader in the local Supabase stack with a 10-chapter book in progress (chapter 3 done),
// a 60-page book split into 25-page parts, and a fic on hold.
const password = 'test-password-1234';
const run = Date.now().toString(36);
const email = `screens-${run}@example.test`;
const username = `screens_${run}`;

beforeAll(async () => {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  const { error: profileError } = await supabase.from('profiles').insert({ id: data.user.id, username });
  if (profileError) throw profileError;

  const book = (key: string, title: string) => ({
    key: `/works/OL${run}${key}W`,
    source: 'open_library' as const,
    title,
    author: 'An Author',
    year: 2000,
    pages: 60,
    coverUrl: null,
  });
  const chaptered = await createBook(book('A', 'Chaptered'), { chapters: 10 }, 'en');
  await addToLibrary(chaptered.id, 'currently_reading');
  await supabase.from('library_entries').update({ progress_section: 3 }).eq('story_id', chaptered.id).throwOnError();

  const paged = await createBook(book('B', 'Paged'), { pages: 60 }, 'en');
  await addToLibrary(paged.id, 'currently_reading');
  await supabase.from('library_entries').update({ progress_page: 30 }).eq('story_id', paged.id).throwOnError();

  const fic = await createFic({
    ao3Link: `https://archiveofourown.org/works/${parseInt(run, 36) % 1_000_000_000}`,
    title: 'Held fic',
    author: 'someone',
    fandom: 'Some Fandom',
    ship: '',
    complete: false,
    chapters: 3,
    rating: 'General Audiences',
    warnings: [],
  });
  await addToLibrary(fic.id, 'on_hold');
});

// Real timers (test/router): the screens wait on the real database, and fake timers expire findBy early.
function renderScreen(language: Language, Screen: () => ReactElement) {
  return renderRoute(language, { index: Screen }, '/');
}

describe('Home', () => {
  it('in English', async () => {
    await renderScreen('en', Home);
    expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
    expect(screen.getByText('REPLIES TO YOU')).toBeOnTheScreen();
    expect(screen.getByText('CONTINUE READING · BOOKS')).toBeOnTheScreen();
    expect(screen.getByText('Finished chapter 3 of 10')).toBeOnTheScreen();
    expect(screen.getByText('Finished part 1 of 3')).toBeOnTheScreen();
    expect(await screen.findByText(`Hi, ${username}`, {}, { timeout: 8000 })).toBeOnTheScreen(); // the profile loads after the library
    expect(screen.getByText('When someone replies to you or mentions you, you’ll see it here.')).toBeOnTheScreen();
  });

  it('in Bulgarian', async () => {
    await renderScreen('bg', Home);
    expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
    expect(screen.getByText('ОТГОВОРИ ЗА ТЕБ')).toBeOnTheScreen();
    expect(screen.getByText('ПРОДЪЛЖИ ДА ЧЕТЕШ · КНИГИ')).toBeOnTheScreen();
    expect(screen.getByText('Прочетена глава 3 от 10')).toBeOnTheScreen();
    expect(screen.getByText('Прочетена част 1 от 3')).toBeOnTheScreen();
    expect(await screen.findByText(`Здравей, ${username}`, {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByText('REPLIES TO YOU')).toBeNull();
  });

  // PO, 4 Dec 2026: the kind read last leads, but a reader can pin the other one on top.
  it('a reader can put fics (or books) on top, and it stays', async () => {
    // Home shows what is being read: the fic, on hold so far, is picked up again for this test.
    const { data: held } = await supabase.from('library_entries').select('story_id, stories!inner(title)').eq('stories.title', 'Held fic').throwOnError();
    const ficId = held![0].story_id as string;
    await supabase.from('library_entries').update({ status: 'currently_reading' }).eq('story_id', ficId).throwOnError();
    const { data: me } = await supabase.auth.getUser();
    // Home shows only the kinds a reader said they read.
    await supabase.from('profiles').update({ reads_books: true, reads_fanfic: true }).eq('id', me.user!.id).throwOnError();
    // Then the books are touched again, so they are the kind read last.
    await supabase.from('library_entries').update({ progress_page: 31 }).eq('progress_page', 30).throwOnError();
    try {
      await renderScreen('en', Home);
      expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
      const order = () => screen.getAllByText(/^CONTINUE READING · /).map((n) => n.props.children);
      await waitFor(() => expect(order()).toEqual(['CONTINUE READING · BOOKS', 'CONTINUE READING · FANFICTION']), { timeout: 8000 });
      await fireEvent.press(screen.getByRole('button', { name: 'Fics on top ↑' }));
      expect(order()).toEqual(['CONTINUE READING · FANFICTION', 'CONTINUE READING · BOOKS']);
      expect(await AsyncStorage.getItem(HOME_FIRST_STORAGE_KEY)).toBe('fanfic'); // remembered on the device
      await fireEvent.press(screen.getByRole('button', { name: 'Books on top ↑' }));
      expect(order()).toEqual(['CONTINUE READING · BOOKS', 'CONTINUE READING · FANFICTION']);
    } finally {
      await AsyncStorage.removeItem(HOME_FIRST_STORAGE_KEY);
      await supabase.from('library_entries').update({ status: 'on_hold' }).eq('story_id', ficId).throwOnError();
      await supabase.from('profiles').update({ reads_fanfic: false }).eq('id', me.user!.id).throwOnError();
      await supabase.from('library_entries').update({ progress_page: 30 }).eq('progress_page', 31).throwOnError();
    }
  });
});

describe('Library', () => {
  it('in English: title, kinds, status chips, progress, fic list', async () => {
    await renderScreen('en', Library);
    expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
    expect(screen.getByText('My Library')).toBeOnTheScreen();
    for (const chip of ['Books', 'Fanfiction', 'All', 'Currently Reading', 'Want to Read', 'Finished', 'DNF']) {
      expect(screen.getByRole('button', { name: chip })).toBeOnTheScreen();
    }
    expect(screen.queryByRole('button', { name: 'On Hold' })).toBeNull();
    expect(screen.getByText('Currently Reading · Finished chapter 3 of 10')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Fanfiction' }));
    expect(screen.queryByRole('button', { name: 'On Hold' })).toBeNull(); // no On Hold for fics either (PO, 22 Nov)
    await waitFor(() => expect(screen.getAllByText('Held fic')).not.toHaveLength(0));
  });

  it('in Bulgarian: title, kinds, status chips, progress, fic list', async () => {
    await renderScreen('bg', Library);
    expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
    expect(screen.getByText('Моята библиотека')).toBeOnTheScreen();
    for (const chip of ['Книги', 'Фенфикшън', 'Всички', 'Чета в момента', 'Искам да прочета', 'Прочетено', 'DNF']) {
      expect(screen.getByRole('button', { name: chip })).toBeOnTheScreen();
    }
    expect(screen.queryByRole('button', { name: 'На пауза' })).toBeNull();
    expect(screen.getByText('Чета в момента · Прочетена глава 3 от 10')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Фенфикшън' }));
    expect(screen.queryByRole('button', { name: 'На пауза' })).toBeNull(); // no On Hold for fics either (PO, 22 Nov)
    await waitFor(() => expect(screen.getAllByText('Held fic')).not.toHaveLength(0));
  });

  it('arranges books in my own order and saves it', async () => {
    await renderScreen('en', Library);
    expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
    const titles = () => screen.getAllByRole('link').map((l) => l.props.accessibilityLabel);
    expect(titles().indexOf('Paged')).toBeLessThan(titles().indexOf('Chaptered')); // Recent: Paged changed last

    await fireEvent.press(screen.getByRole('button', { name: 'Arrange' }));
    expect(screen.getByRole('button', { name: 'My order' })).toBeSelected();
    expect(screen.getByText('Hold ≡ and drag to the right place. New ones appear at the top.')).toBeOnTheScreen();
    // Screen readers move a book with the handle's actions; a finger drags the same handle.
    await fireEvent(screen.getByLabelText('Drag Chaptered'), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } });
    await waitFor(async () => {
      const { data: now } = await supabase.from('library_entries').select('position, story:stories(title)');
      const rows = now as unknown as { position: number | null; story: { title: string } }[];
      const pos = (title: string) => rows.find((r) => r.story.title === title)?.position;
      expect(pos('Chaptered')).toBe(1);
      expect(pos('Paged')).toBe(2);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByLabelText('Drag Chaptered')).toBeNull();
    expect(titles().indexOf('Chaptered')).toBeLessThan(titles().indexOf('Paged'));
  });

  it('shares the list it shows, as text', async () => {
    const spy = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    try {
      await renderScreen('en', Library);
      expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
      await fireEvent.press(screen.getByRole('button', { name: 'Share this list' }));
      const message: string = spy.mock.calls[0][0].message!;
      expect(message).toMatch(/^Books from my library on Livami:/);
      expect(message).toContain('• Chaptered — An Author');
      expect(message).not.toContain('Held fic'); // books and fics are separate lists
      expect(message).not.toMatch(/chapter \d|\d+ of \d+/i); // never how far you've read
    } finally {
      spy.mockRestore();
    }
  });
});

// Offline, Library said "No books here yet" and Home "Nothing on the go yet", with a raw "TypeError: Failed to fetch".
describe('when the library can’t be loaded', () => {
  const libraryReads = (url: string, method: string) => method === 'GET' && url.includes('/rest/v1/library_entries');
  const LOST = 'We couldn’t load your library. Check your connection and try again.';

  it.each([
    ['Library', Library, 'No books here yet'],
    ['Home', Home, 'Nothing on the go yet'],
  ])('%s says so instead of looking empty, and can try again', async (_name, Screen, empty) => {
    const online = failRequests(libraryReads);
    try {
      await renderScreen('en', Screen);
      expect(await screen.findByText(LOST, {}, { timeout: 15000 })).toBeOnTheScreen();
      expect(screen.queryByText(empty)).toBeNull();
      expect(screen.queryByText(/TypeError|Network request failed|fetch/i)).toBeNull();
    } finally {
      online();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByText('Chaptered', {}, { timeout: 8000 })).not.toHaveLength(0);
    expect(screen.queryByText(LOST)).toBeNull();
  }, 40000);
});
