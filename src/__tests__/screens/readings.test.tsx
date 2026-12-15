import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import StoryScreen from '../../../app/story/[id]';
import { renderScreen } from '../../../test/router';
import { dayToField, parseDay, sortReadings, today, type Reading } from '../../lib/readings';
import { addToLibrary, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// Readings on a story page (docs/DECISIONS.md, "Readings: dates and rereads"). A real reader in the local Supabase
// stack, with invented books.
const password = 'test-password-1234';
const run = Date.now().toString(36);
const email = `readings-${run}@example.test`;
let bookId: string;

beforeAll(async () => {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  await supabase.from('profiles').insert({ id: data.user.id, username: `readings_${run}` }).throwOnError();
  bookId = (await createManualBook({ title: 'An Invented Book Read Before', author: 'D. Writer', chapters: 6, language: 'en' })).id;
  // Added as Finished: read some time before, so the date isn't known.
  await addToLibrary(bookId, 'finished');
});

const readings = async () =>
  (await supabase.from('readings').select('started_on, finished_on').eq('story_id', bookId).order('created_at').throwOnError()).data!;

it('a book added as finished asks when; dates can be set, a reread added and deleted', async () => {
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${bookId}`);
  let block = within(await screen.findByTestId('readings', {}, { timeout: 8000 }));
  expect(block.getByText('First read')).toBeOnTheScreen();
  expect(block.getByText('Date not known')).toBeOnTheScreen();

  await fireEvent.press(block.getByText('Change dates'));
  await fireEvent.changeText(block.getByLabelText('Started (optional)'), '20.4.2019');
  await fireEvent.changeText(block.getByLabelText('Finished'), '4.5.2019');
  await fireEvent.press(block.getByText('Save'));
  expect(await block.findByText('20 April 2019 – 4 May 2019', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(await readings()).toEqual([{ started_on: '2019-04-20', finished_on: '2019-05-04' }]);

  // Started after it finished: not saved.
  await fireEvent.press(block.getByText('Change dates'));
  await fireEvent.changeText(block.getByLabelText('Started (optional)'), '5.5.2019');
  expect(block.getByText('It can’t start after it ends.')).toBeOnTheScreen();
  await fireEvent.press(block.getByText('Cancel'));

  await fireEvent.press(block.getByText('I read it again'));
  expect(block.getByLabelText('Finished')).toHaveDisplayValue(dayToField(today()));
  await fireEvent.press(block.getByText('Save'));
  block = within(screen.getByTestId('readings'));
  expect(await block.findByText('Reread 1', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect((await readings()).map((r) => r.finished_on)).toEqual(['2019-05-04', today()]);

  await fireEvent.press(block.getAllByText('Delete')[1]);
  await fireEvent.press(block.getByText('Delete this reading'));
  await waitFor(() => expect(block.queryByText('Reread 1')).toBeNull(), { timeout: 8000 });
  expect(await readings()).toHaveLength(1);
});

describe('days typed by the reader', () => {
  const now = new Date(2026, 11, 16);
  it('day first, or year first', () => {
    expect(parseDay('14.12.2026', now)).toBe('2026-12-14');
    expect(parseDay('1/2/2020', now)).toBe('2020-02-01');
    expect(parseDay('2020-2-1', now)).toBe('2020-02-01');
    expect(parseDay('  ', now)).toBe('');
  });
  it('not a real day, too old, or in the future', () => {
    expect(parseDay('31.2.2020', now)).toBeNull();
    expect(parseDay('12.2026', now)).toBeNull();
    expect(parseDay('1.1.1899', now)).toBeNull();
    expect(parseDay('17.12.2026', now)).toBeNull();
  });
  it('shown back day first', () => {
    expect(dayToField('2026-03-09')).toBe('9.3.2026');
    expect(dayToField(null)).toBe('');
  });
});

it('readings in the order they were read; undated ones where they were recorded', () => {
  const r = (id: string, finished_on: string | null, created_at: string): Reading => ({ id, story_id: 's', started_on: null, finished_on, created_at });
  expect(sortReadings([r('b', '2024-01-01', '2'), r('a', '2019-05-04', '3'), r('c', null, '1')]).map((x) => x.id)).toEqual(['c', 'a', 'b']);
});
