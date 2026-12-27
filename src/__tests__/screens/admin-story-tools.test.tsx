import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import StoryScreen from '../../../app/story/[id]';
import { setAdmin } from '../../../test/database';
import { renderScreen } from '../../../test/router';
import { addToLibrary, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// Moderator tools on a story page (docs/DECISIONS.md, "Moderator: hide or delete a book"). Real readers on the
// local Supabase stack, invented books.
const password = 'test-password-1234';
const run = Date.now().toString(36);
type User = { email: string; id: string };

async function signUp(name: string): Promise<User> {
  const email = `${name}-${run}@example.test`;
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error(`could not sign up ${email}`);
  await supabase.from('profiles').insert({ id: data.user.id, username: `${name}_${run}` }).throwOnError();
  await supabase.auth.signOut();
  return { email, id: data.user.id };
}

async function as(u: User) {
  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({ email: u.email, password });
  if (error) throw error;
}

let mod: User;
let reader: User;
let duplicate: string;
let shared: string;

beforeAll(async () => {
  mod = await signUp('stmod');
  reader = await signUp('streader');
  setAdmin(mod.id, true);
  await as(mod);
  duplicate = (await createManualBook({ title: `Invented Duplicate ${run}`, author: 'A. Writer', chapters: 5, language: 'en' })).id;
  await addToLibrary(duplicate, 'currently_reading');
  shared = (await createManualBook({ title: `Invented Shared ${run}`, author: 'B. Writer', chapters: 5, language: 'en' })).id;
  await as(reader);
  await addToLibrary(shared, 'currently_reading');
});

it('a moderator deletes a duplicate only they read', async () => {
  await as(mod);
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${duplicate}`);
  const tools = within(await screen.findByTestId('admin-story-tools', {}, { timeout: 8000 }));
  expect(await tools.findByText(/^You added it on/, {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(tools.getByText('1 in libraries · 0 comments · 0 reviews')).toBeOnTheScreen();
  await fireEvent.press(tools.getByText('Delete for good'));
  await fireEvent.press(await tools.findByText('Yes, delete it for good'));
  await waitFor(
    async () => expect((await supabase.from('stories').select('id').eq('id', duplicate)).data).toEqual([]),
    { timeout: 8000 },
  );
});

it('a book others read can only be hidden', async () => {
  await as(mod);
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${shared}`);
  const tools = within(await screen.findByTestId('admin-story-tools', {}, { timeout: 8000 }));
  expect(await tools.findByText(/can only be hidden/, {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(tools.queryByText('Delete for good')).toBeNull();
  await fireEvent.press(tools.getByText('Hide from search and other readers'));
  await waitFor(
    async () => expect((await supabase.from('stories').select('is_hidden').eq('id', shared).single()).data?.is_hidden).toBe(true),
    { timeout: 8000 },
  );
});

it('readers see no moderator tools', async () => {
  await as(reader);
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${shared}`);
  await screen.findByText(`Invented Shared ${run}`, {}, { timeout: 8000 });
  expect(screen.queryByTestId('admin-story-tools')).toBeNull();
});
