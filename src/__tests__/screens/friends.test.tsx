import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import FriendPage from '../../../app/friend/[id]';
import Friends from '../../../app/friends';
import Invite from '../../../app/invite/[token]';
import { renderScreen } from '../../../test/router';
import { myInviteToken } from '../../lib/friends';
import { addToLibrary, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// Friends (docs/DECISIONS.md, "Friends"). Real readers on the local Supabase stack, invented books.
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

let asker: User;
let friend: User;
let inviter: User;
const title = `Invented Friendly Book ${run}`;

beforeAll(async () => {
  asker = await signUp('frask');
  friend = await signUp('frfri');
  inviter = await signUp('frinv');
  await as(friend);
  const book = await createManualBook({ title, author: 'A. Writer', chapters: 30, language: 'en' });
  await addToLibrary(book.id, 'currently_reading');
});

it('a reader finds another by username and asks; the other accepts and their reading shows', async () => {
  await as(asker);
  await renderScreen('en', { friends: Friends }, '/friends');
  fireEvent.changeText(await screen.findByLabelText('Find a reader by username'), friend.username);
  await fireEvent.press(await screen.findByText('Add friend', {}, { timeout: 8000 }));
  expect(await screen.findByText('Waiting for an answer', {}, { timeout: 8000 })).toBeOnTheScreen();

  await as(friend);
  await renderScreen('en', { friends: Friends }, '/friends');
  const requests = within(await screen.findByTestId('friend-requests', {}, { timeout: 8000 }));
  await fireEvent.press(requests.getByText('Accept'));
  await waitFor(() => expect(screen.queryByTestId('friend-requests')).toBeNull(), { timeout: 8000 });

  await as(asker);
  await renderScreen('en', { 'friend/[id]': FriendPage }, `/friend/${friend.id}`);
  const reading = within(await screen.findByTestId('friend-reading', {}, { timeout: 8000 }));
  expect(reading.getAllByText(title).length).toBeGreaterThan(0);
});

it('an invite link makes friends at once', async () => {
  await as(inviter);
  const token = await myInviteToken();
  await as(asker);
  await renderScreen('en', { 'invite/[token]': Invite, 'friend/[id]': FriendPage }, `/invite/${token}`);
  expect(await screen.findByText(`${inviter.username} wants to be friends`, {}, { timeout: 8000 })).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Accept'));
  await waitFor(
    async () => expect((await supabase.rpc('friend_relation', { p_other: inviter.id })).data).toBe('friends'),
    { timeout: 8000 },
  );
});
