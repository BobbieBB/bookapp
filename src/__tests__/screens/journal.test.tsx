import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import StoryScreen from '../../../app/story/[id]';
import { renderScreen } from '../../../test/router';
import { defaultSection } from '../../components/Journal';
import { groupJournal, type JournalEntry } from '../../lib/journal';
import { addToLibrary, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// The reading journal on a story page (docs/DECISIONS.md, "Reading journal"). A real reader in the local Supabase
// stack, with an invented book.
const password = 'test-password-1234';
const run = Date.now().toString(36);
const email = `journal-${run}@example.test`;
let me: string;
let bookId: string;

beforeAll(async () => {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  me = data.user.id;
  await supabase.from('profiles').insert({ id: me, username: `journal_${run}` }).throwOnError();
  bookId = (await createManualBook({ title: 'An Invented Journal Book', author: 'C. Writer', chapters: 12, language: 'en' })).id;
  await addToLibrary(bookId, 'currently_reading');
  await supabase.from('library_entries').update({ progress_section: 4 }).eq('story_id', bookId).eq('user_id', me).throwOnError();
});

async function open() {
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${bookId}`);
  return within(await screen.findByTestId('journal', {}, { timeout: 8000 }));
}

it('keeps a quote for the chapter being read, then edits and deletes it', async () => {
  let journal = await open();
  expect(journal.getByText(/Only you can see your notes and quotes/)).toBeOnTheScreen();

  await fireEvent.press(journal.getByText('Add a note or quote'));
  await fireEvent.press(journal.getByText('Quote'));
  await fireEvent.changeText(journal.getByPlaceholderText('The words exactly as in the book…'), 'An invented line to keep.');
  expect(journal.getByText('For: Chapter 5')).toBeOnTheScreen();
  await fireEvent.changeText(journal.getByLabelText('Page (optional)'), 'p. 42');
  await fireEvent.press(journal.getByText('Save'));

  expect(await journal.findByText('“An invented line to keep.”', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(journal.getByText('Chapter 5')).toBeOnTheScreen();
  expect(journal.getByText('p. 42')).toBeOnTheScreen();
  const saved = (await supabase.from('journal_entries').select('kind, section, page, user_id').eq('story_id', bookId).single().throwOnError()).data!;
  expect(saved).toEqual({ kind: 'quote', section: 5, page: 'p. 42', user_id: me });

  await fireEvent.press(journal.getByText('Edit'));
  await fireEvent.changeText(journal.getByDisplayValue('5'), '');
  expect(journal.getByText('For: The whole story')).toBeOnTheScreen();
  await fireEvent.press(journal.getByText('Save'));
  await waitFor(() => expect(journal.getByText('The whole story')).toBeOnTheScreen(), { timeout: 8000 });

  await fireEvent.press(journal.getByText('Delete'));
  await fireEvent.press(journal.getByText('Delete it for good'));
  await waitFor(() => expect(journal.queryByText('“An invented line to keep.”')).toBeNull(), { timeout: 8000 });
  const left = await supabase.from('journal_entries').select('id').eq('story_id', bookId).throwOnError();
  expect(left.data).toEqual([]);
  journal = within(screen.getByTestId('journal'));
  expect(journal.getByText(/Keep a thought or a line you loved/)).toBeOnTheScreen();
});

it('a new entry is about the chapter being read; the whole story once finished', () => {
  expect(defaultSection({ count: 12, progress: 4, finished: false })).toBe(5);
  expect(defaultSection({ count: 12, progress: 12, finished: false })).toBe(12);
  expect(defaultSection({ count: null, progress: 0, finished: false })).toBe(1);
  expect(defaultSection({ count: 12, progress: 12, finished: true })).toBeNull();
});

it('groups entries chapter by chapter, the whole story last', () => {
  const e = (id: string, section: number | null): JournalEntry => ({ id, section, story_id: 's', kind: 'note', body: id, page: null, created_at: '' });
  expect(groupJournal([e('a', null), e('b', 7), e('c', 2), e('d', 7)]).map((g) => [g.section, g.entries.map((x) => x.id)])).toEqual([
    [2, ['c']],
    [7, ['b', 'd']],
    [null, ['a']],
  ]);
});
