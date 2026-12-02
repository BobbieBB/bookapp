import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import RoomScreen from '../../../app/room/[storyId]/[room]';
import { renderScreen } from '../../../test/router';
import * as analytics from '../../lib/analytics';
import { openRoom, postComment } from '../../lib/discussions';
import type { Language } from '../../i18n';
import { addToLibrary, createFic, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// A Chapter Discussion / The Epilogue screen (docs/DECISIONS.md: Spoiler Safe Mode, Visual design,
// naming). Route: /room/<storyId>/<chapter number | "epilogue">. Real readers on local Supabase.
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

let writer: User; // finished the book, wrote the comments
let reader: User; // finished chapter 2
let storyId: string;

beforeAll(async () => {
  writer = await signUp('writer');
  reader = await signUp('reader');
  await as(writer);
  storyId = (await createManualBook({ title: 'Room Book', author: 'x', chapters: 3, language: 'en' })).id;
  await addToLibrary(storyId, 'finished');
  const ch2 = (await openRoom(storyId, 'chapter', 2)).id;
  const top = await postComment(ch2, 'That ending of chapter 2!');
  for (const n of [1, 2, 3]) await postComment(ch2, `reply ${n}`, top.id);
  const ch3 = (await openRoom(storyId, 'chapter', 3)).id;
  await postComment(ch3, 'CHAPTER 3 SPOILER');

  await as(reader);
  await addToLibrary(storyId, 'currently_reading');
  await supabase.from('library_entries').update({ progress_section: 2 }).eq('story_id', storyId).eq('user_id', reader.id).throwOnError();
});

afterAll(async () => {
  await supabase.removeAllChannels();
  await supabase.auth.signOut();
});

async function open(language: Language, room: string) {
  await renderScreen(language, { 'room/[storyId]/[room]': RoomScreen }, `/room/${storyId}/${room}`);
  await screen.findByTestId('room-title', {}, { timeout: 20_000 }); // the first load on a freshly started CI stack is slow
}

describe('a chapter you finished', () => {
  it('shows the discussion, with long threads collapsed to the last 2 replies', async () => {
    await open('en', '2');
    expect(screen.getByTestId('room-title')).toHaveTextContent('Chapter 2');
    expect(await screen.findByText('That ending of chapter 2!', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.getAllByText(writer.username).length).toBeGreaterThan(0);
    expect(screen.queryByText('reply 1')).toBeNull();
    expect(screen.getByText('reply 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('View 1 earlier reply'));
    expect(screen.getByText('reply 1')).toBeOnTheScreen();
  });

  // PO, 20 Nov: an empty room invites the first comment.
  it('an empty room asks you to start the discussion; one with comments, to write a comment', async () => {
    await open('en', '1');
    expect(await screen.findByPlaceholderText('Start the discussion…', {}, { timeout: 8000 })).toBeOnTheScreen();
    await open('en', '2');
    await screen.findByText('That ending of chapter 2!', {}, { timeout: 8000 });
    expect(screen.getByPlaceholderText('Write a comment…')).toBeOnTheScreen();
  });

  it('you can post a comment and reply to one', async () => {
    await open('en', '2');
    await screen.findByText('That ending of chapter 2!', {}, { timeout: 8000 });
    await fireEvent.changeText(screen.getByLabelText('Write a comment…'), 'My first thought');
    await fireEvent.press(screen.getByText('Post'));
    expect(await screen.findByText('My first thought', {}, { timeout: 8000 })).toBeOnTheScreen();

    const topId = await firstCommentId('That ending of chapter 2!');
    const thread = screen.getByTestId(`thread-${topId}`);
    await fireEvent.press(within(thread).getAllByText('Reply')[0]);
    await fireEvent.changeText(screen.getByLabelText('Write a comment…'), 'A reply from me');
    await fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(within(screen.getByTestId(`thread-${topId}`)).getByText('A reply from me')).toBeOnTheScreen(), { timeout: 8000 });
  });

  // PO, 2 Dec 2026: a reply had no Reply, so readers answered it with a new comment.
  it('you can answer a reply: it goes into the same thread and names whom you answer', async () => {
    await open('en', '2');
    await screen.findByText('reply 3', {}, { timeout: 8000 });
    const topId = await firstCommentId('That ending of chapter 2!');
    const thread = screen.getByTestId(`thread-${topId}`);
    const reply3 = await firstCommentId('reply 3');
    await fireEvent.press(within(within(thread).getByTestId(`comment-${reply3}`)).getByText('Reply')); // by the writer
    const composer = screen.getByLabelText('Write a comment…');
    expect(composer.props.value).toBe(`@${writer.username} `);
    await fireEvent.changeText(composer, `@${writer.username} Same here`);
    await fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(within(screen.getByTestId(`thread-${topId}`)).getByText(`@${writer.username} Same here`)).toBeOnTheScreen(), {
      timeout: 8000,
    });
  });

  it('you can react to a comment', async () => {
    await open('en', '2');
    const id = await firstCommentId('That ending of chapter 2!');
    await fireEvent.press(screen.getByLabelText(`React 🔥 to comment ${id}`));
    // The room reloads after the reaction, so look the row up afresh each time.
    await waitFor(() => expect(within(screen.getByTestId(`reactions-${id}`)).getByText('🔥 1')).toBeOnTheScreen(), { timeout: 8000 });
  });

  it('an open room is only its discussion: no next-chapter prompts, no spoiler line under the title', async () => {
    await open('en', '2');
    expect(screen.queryByText('I finished chapter 3')).toBeNull();
    expect(screen.queryByText(/Done with chapter 3/)).toBeNull();
    expect(screen.queryByText(/spoilers and all/)).toBeNull();
  });

  it('in Bulgarian', async () => {
    await open('bg', '2');
    expect(screen.getByTestId('room-title')).toHaveTextContent('Глава 2');
  });

  it('a room still closed to you offers "I finished chapter 3" as the way in, and opens', async () => {
    await open('en', '3');
    expect(screen.getByText('Finish chapter 3 to join this discussion.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('I finished chapter 3'));
    expect(await screen.findByText('CHAPTER 3 SPOILER', {}, { timeout: 8000 })).toBeOnTheScreen();    // Back to chapter 2 for the tests below.
    await supabase.from('library_entries').update({ progress_section: 2 }).eq('story_id', storyId).eq('user_id', reader.id).throwOnError();
  });
});

// "Readers who reach a discussion" (docs/DECISIONS.md, Analytics) counts readers who only read, too.
describe('the room_opened event', () => {
  let tracked: jest.SpyInstance;
  beforeEach(() => {
    tracked = jest.spyOn(analytics, 'track');
  });
  afterEach(() => {
    tracked.mockRestore();
  });
  const roomOpened = () => tracked.mock.calls.filter(([name]) => name === 'room_opened');

  it('is recorded once when you open a discussion', async () => {
    await open('en', '2');
    await screen.findByText('That ending of chapter 2!', {}, { timeout: 8000 });
    await waitFor(() => expect(roomOpened()).toEqual([['room_opened']]));
    const id = await firstCommentId('That ending of chapter 2!');
    await fireEvent.press(screen.getByLabelText(`React 😱 to comment ${id}`));
    await waitFor(() => expect(tracked).toHaveBeenCalledWith('reaction_added'));
    expect(roomOpened()).toHaveLength(1); // reloading the room is not opening it again
  });

  it('is not recorded for a room that is still closed to you', async () => {
    await open('en', '3');
    expect(screen.getByText('Finish chapter 3 to join this discussion.')).toBeOnTheScreen();
    expect(roomOpened()).toHaveLength(0);
  });
});

describe('the spoiler wall', () => {
  it('a chapter you have not finished stays closed, even by direct link', async () => {
    await open('en', '3');
    expect(screen.getByText('Finish chapter 3 to join this discussion.')).toBeOnTheScreen();
    expect(screen.queryByText('CHAPTER 3 SPOILER')).toBeNull();
    expect(screen.queryByLabelText('Write a comment…')).toBeNull();
  });

  it('The Epilogue opens only when you finish the story', async () => {
    await open('en', 'epilogue');
    expect(screen.getByTestId('room-title')).toHaveTextContent('The Epilogue');
    expect(screen.getByText('The whole story, spoilers and all. Opens when you finish.')).toBeOnTheScreen();
    expect(screen.getByText('Finish the story to join The Epilogue.')).toBeOnTheScreen();
  });
});

async function firstCommentId(body: string) {
  const { data } = await supabase.from('comments').select('id').eq('body', body).single().throwOnError();
  return data!.id as string;
}

describe('the nudge to AO3 (PO, 22 Nov 2026)', () => {
  let ficId: string;

  beforeAll(async () => {
    await as(reader);
    ficId = (
      await createFic({
        ao3Link: `https://archiveofourown.org/works/${(parseInt(run, 36) % 1_000_000_000) + 900}`,
        title: `Nudge Fic ${run}`,
        author: 'w',
        fandom: `Nudge Fandom ${run}`,
        ship: '',
        complete: true,
        chapters: 3,
        rating: 'Not Rated',
        warnings: [],
      })
    ).id;
    await addToLibrary(ficId, 'currently_reading');
    await supabase.from('library_entries').update({ progress_section: 2 }).eq('story_id', ficId).eq('user_id', reader.id).throwOnError();
  });

  const openFic = async (room: string) => {
    await renderScreen('en', { 'room/[storyId]/[room]': RoomScreen }, `/room/${ficId}/${room}`);
    await screen.findByTestId('room-title', {}, { timeout: 20_000 });
  };

  it('chapter 1 of a fic asks once for kudos or a comment on AO3', async () => {
    await as(reader);
    await openFic('1');
    expect(await screen.findByText('Open on AO3 ↗', {}, { timeout: 8000 })).toBeOnTheScreen();
  });

  it('not in later chapters, and never in a book', async () => {
    await as(reader);
    await openFic('2');
    await screen.findByPlaceholderText(/Start the discussion|Write a comment/, {}, { timeout: 8000 });
    expect(screen.queryByText('Open on AO3 ↗')).toBeNull();
    screen.unmount();
    await open('en', '1');
    await screen.findByPlaceholderText(/Start the discussion|Write a comment/, {}, { timeout: 8000 });
    expect(screen.queryByText('Open on AO3 ↗')).toBeNull();
  });
});
