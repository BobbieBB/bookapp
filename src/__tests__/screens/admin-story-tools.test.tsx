import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import StoryScreen from '../../../app/story/[id]';
import { setAdmin } from '../../../test/database';
import { renderScreen } from '../../../test/router';
import { addToLibrary, createFic, createManualBook, setFicLock } from '../../lib/stories';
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

it('readers see no moderator tools', async () => {
  await as(reader);
  await renderScreen('en', { 'story/[id]': StoryScreen }, `/story/${shared}`);
  await screen.findByTestId('story-title', {}, { timeout: 8000 });
  expect(screen.queryByTestId('admin-story-tools')).toBeNull();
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

// Issue #115: a fic only for logged-in AO3 users. Readers change only their own mark; a moderator overrules.
describe('the AO3 lock', () => {
  const LABEL = 'Only for logged-in AO3 users';
  const route = { 'story/[id]': StoryScreen };
  let fic: string;
  const locked = async () => (await supabase.from('stories').select('is_locked').eq('id', fic).single().throwOnError()).data!.is_locked;

  beforeAll(async () => {
    await as(reader);
    fic = (
      await createFic({ ao3Link: null, title: `Invented Lock ${run}`, author: 'C. Writer', fandom: 'Invented', ship: '', complete: true, chapters: 2, rating: 'Not Rated', warnings: [] })
    ).id;
    await addToLibrary(fic, 'currently_reading');
  });

  it('a reader marks it and takes the mark back', async () => {
    await as(reader);
    await renderScreen('en', route, `/story/${fic}`);
    await fireEvent(await screen.findByLabelText(LABEL, {}, { timeout: 8000 }), 'valueChange', true);
    expect(await screen.findByText('Only readers who added this fic can see it on Livami.', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(await locked()).toBe(true);
    await waitFor(() => expect(screen.queryByText(/share (it )?with a friend/i)).toBeNull(), { timeout: 8000 });
    await waitFor(() => expect(screen.getByLabelText(LABEL)).toBeEnabled(), { timeout: 8000 });
    await fireEvent(screen.getByLabelText(LABEL), 'valueChange', false);
    await waitFor(() => expect(screen.queryByText('Only readers who added this fic can see it on Livami.')).toBeNull(), { timeout: 8000 });
    expect(await locked()).toBe(false);
  });

  it('a moderator locks it; the reader sees it isn’t their mark', async () => {
    await as(mod);
    await renderScreen('en', route, `/story/${fic}`);
    const tools = within(await screen.findByTestId('admin-story-tools', {}, { timeout: 8000 }));
    await fireEvent.press(tools.getByRole('button', { name: 'Locked' }));
    await waitFor(async () => expect(await locked()).toBe(true), { timeout: 8000 });
    screen.unmount();
    await as(reader);
    await renderScreen('en', route, `/story/${fic}`);
    expect(await screen.findByText(/another reader or a moderator marked it/, {}, { timeout: 8000 })).toBeOnTheScreen();
  });

  it('a moderator keeps it visible in spite of a mark, and can hand it back to readers', async () => {
    await as(reader);
    await setFicLock(fic, true);
    await as(mod);
    await renderScreen('en', route, `/story/${fic}`);
    const tools = within(await screen.findByTestId('admin-story-tools', {}, { timeout: 8000 }));
    await fireEvent.press(tools.getByRole('button', { name: 'Visible' }));
    await waitFor(async () => expect(await locked()).toBe(false), { timeout: 8000 });
    await waitFor(() => expect(tools.getByRole('button', { name: 'As readers marked it' })).toBeEnabled(), { timeout: 8000 });
    await waitFor(
      async () => {
        await fireEvent.press(tools.getByRole('button', { name: 'As readers marked it' }));
        expect(await locked()).toBe(true);
      },
      { timeout: 8000 },
    );
  });
});
