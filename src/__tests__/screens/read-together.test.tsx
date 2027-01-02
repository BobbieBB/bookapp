import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import GroupScreen from '../../../app/group/[id]';
import { renderScreen } from '../../../test/router';
import { answerRequest, sendRequest } from '../../lib/friends';
import { inviteToGroup, myGroups, startGroup } from '../../lib/readTogether';
import { addToLibrary, createFic, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// Read together (docs/DECISIONS.md, "Read together"). Real readers on the local Supabase stack, an invented book.
const password = 'test-password-1234';
const run = Date.now().toString(36);
type User = { email: string; id: string; username: string };

async function signUp(name: string): Promise<User> {
  const email = `${name}-${run}@example.test`;
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error(`could not sign up ${email}`);
  const username = `${name}_${run}`;
  await supabase.from('profiles').insert({ id: data.user.id, username }).throwOnError();
  await supabase.auth.signOut();
  return { email, id: data.user.id, username };
}

async function as(u: User) {
  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({ email: u.email, password });
  if (error) throw error;
}

it('a friend is invited, accepts, and sees the group’s rooms', async () => {
  const host = await signUp('rthost');
  const guest = await signUp('rtguest');
  await as(host);
  const book = await createManualBook({ title: `Invented Group Book ${run}`, author: 'A. Writer', chapters: 12, language: 'en' });
  await addToLibrary(book.id, 'currently_reading');
  await sendRequest(guest.id);
  await as(guest);
  await answerRequest(host.id, true);
  await as(host);
  const group = await startGroup(book.id);
  await inviteToGroup(group, guest.id);

  await as(guest);
  expect((await myGroups(book.id))[0]?.relation).toBe('invited');
  await renderScreen('en', { 'group/[id]': GroupScreen }, `/group/${group}`);
  expect(await screen.findByText(`${host.username} invites you to read together`, {}, { timeout: 8000 })).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Accept'));
  const rooms = within(await screen.findByTestId('group-rooms', {}, { timeout: 8000 }));
  expect(await rooms.findByText('Chapters open here as you reach them.', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(screen.getByTestId('group-chat')).toBeOnTheScreen(); // the chat is there from chapter 0
  await waitFor(async () => expect((await myGroups(book.id))[0]?.relation).toBe('member'), { timeout: 8000 });
});

// Joining puts the story on your shelf, which would open a locked fic (docs/DECISIONS.md, "Locked fics").
it('a locked fic: no link to share, and a friend sees the invite only after adding the fic', async () => {
  const host = await signUp('rtlhost');
  const guest = await signUp('rtlguest');
  const title = `Invented Locked Fic ${run}`;
  const ao3Link = `https://archiveofourown.org/works/${(parseInt(run, 36) % 1_000_000_000) + 5_000_000_000}`;
  await as(host);
  const fic = await createFic({ ao3Link, title, author: 'someone', fandom: `Invented ${run}`, ship: '', complete: true, chapters: 3, rating: 'Not Rated', warnings: [], locked: true });
  await addToLibrary(fic.id, 'currently_reading');
  await sendRequest(guest.id);
  await as(guest);
  await answerRequest(host.id, true);
  await as(host);
  const group = await startGroup(fic.id);
  await inviteToGroup(group, guest.id);
  await renderScreen('en', { 'group/[id]': GroupScreen }, `/group/${group}`);
  expect(await screen.findByText(/^This fic is only for logged-in AO3 users\. Friends see your invite once/, {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(screen.queryByText('Share the group’s link')).toBeNull();
  screen.unmount();

  await as(guest);
  expect(await myGroups()).toEqual([]);
  await renderScreen('en', { 'group/[id]': GroupScreen }, `/group/${group}`);
  expect(await screen.findByText('This reading group isn’t available. Ask for a new link.', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(screen.queryByText(title)).toBeNull();
  screen.unmount();

  await supabase.rpc('join_locked_fic', { p_link: ao3Link, p_status: 'currently_reading' }).throwOnError();
  await renderScreen('en', { 'group/[id]': GroupScreen }, `/group/${group}`);
  expect(await screen.findByText(`${host.username} invites you to read together`, {}, { timeout: 8000 })).toBeOnTheScreen();
}, 30000);
