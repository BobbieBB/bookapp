import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

import AllRooms from '../../../app/rooms/[storyId]';
import StoryScreen from '../../../app/story/[id]';
import { sql } from '../../../test/database';
import { renderScreen } from '../../../test/router';
import type { Language } from '../../i18n';
import { addToLibrary, createBook, createFic, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// The story page (docs/DECISIONS.md: "Reading progress", "Who can change a WIP fic's chapters",
// "Fic details in v1"). A real reader in the local Supabase stack.
const password = 'test-password-1234';
const run = Date.now().toString(36);
const email = `story-${run}@example.test`;
let me: string;
let bookId: string;
let wipId: string;
let strangerBookId: string;

const entry = async (storyId: string) =>
  (await supabase.from('library_entries').select('status, progress_section, progress_page, listened').eq('story_id', storyId).eq('user_id', me).single().throwOnError()).data!;

beforeAll(async () => {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  me = data.user.id;
  await supabase.from('profiles').insert({ id: me, username: `story_${run}` }).throwOnError();

  const book = await createBook(
    { key: `/works/OL${run}SW`, source: 'open_library', title: 'Ten Chapters', author: 'A. Writer', year: 2001, pages: 300, coverUrl: null },
    { chapters: 10 },
    'en',
  );
  bookId = book.id;
  await addToLibrary(bookId, 'currently_reading');
  await supabase.from('library_entries').update({ progress_section: 3 }).eq('story_id', bookId).eq('user_id', me).throwOnError();

  const wip = await createFic({
    ao3Link: `https://archiveofourown.org/works/${(parseInt(run, 36) % 1_000_000_000) + 11}`,
    title: 'Ongoing Fic',
    author: 'fic_writer',
    fandom: 'Good Omens',
    ship: 'Aziraphale/Crowley',
    complete: false,
    chapters: 5,
    rating: 'Mature',
    warnings: ['Major Character Death'],
  });
  wipId = wip.id;
  await addToLibrary(wipId, 'currently_reading');
  await supabase.from('library_entries').update({ progress_section: 5 }).eq('story_id', wipId).eq('user_id', me).throwOnError();

  strangerBookId = (await createManualBook({ title: 'Not Yet Mine', author: 'B. Writer', chapters: 4, language: 'en' })).id;
});

async function open(language: Language, storyId: string) {
  await renderScreen(language, { 'story/[id]': StoryScreen }, `/story/${storyId}`);
  await screen.findByTestId('story-title', {}, { timeout: 8000 });
}

// Stands in for a discussion room: shows which room was opened.
function RoomStub() {
  const { room } = useLocalSearchParams<{ room: string }>();
  return <Text>{`room ${room}`}</Text>;
}

describe('a book you are reading', () => {
  it('shows the story and your progress', async () => {
    await open('en', bookId);
    expect(screen.getByTestId('story-title')).toHaveTextContent('Ten Chapters');
    expect(screen.getByText('A. Writer')).toBeOnTheScreen();
    expect(screen.getByText('Finished chapter 3 of 10')).toBeOnTheScreen();
  });

  it('"I finished chapter 4" moves progress on and opens its discussion', async () => {
    await renderScreen('en', { 'story/[id]': StoryScreen, 'room/[storyId]/[room]': RoomStub }, `/story/${bookId}`);
    await fireEvent.press(await screen.findByText('I finished chapter 4', {}, { timeout: 8000 }));
    expect(await screen.findByText('room 4', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect((await entry(bookId)).progress_section).toBe(4);
  });

  it('the chapter picker can move progress back', async () => {
    await open('en', bookId);
    await fireEvent.press(screen.getByText('Change'));
    await fireEvent.press(await screen.findByTestId('chapter-option-2'));
    await fireEvent.press(screen.getByText('Done'));
    expect(await screen.findByText('Finished chapter 2 of 10', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect((await entry(bookId)).progress_section).toBe(2);
  });

  it('a chaptered book has no page field (PO testing round, A)', async () => {
    await open('en', bookId);
    expect(screen.queryByText('Change page')).toBeNull();
    expect(screen.queryByTestId('page-option-1')).toBeNull();
  });

  it('can be marked as listened to: an audiobook (PO, 28 Nov 2026)', async () => {
    await open('en', bookId);
    const toggle = screen.getByLabelText('I listen to it as an audiobook 🎧');
    await fireEvent(toggle, 'valueChange', true);
    await waitFor(async () => expect(await entry(bookId)).toMatchObject({ listened: true }), { timeout: 8000 });
    await fireEvent(screen.getByLabelText('I listen to it as an audiobook 🎧'), 'valueChange', false);
    await waitFor(async () => expect(await entry(bookId)).toMatchObject({ listened: false }), { timeout: 8000 });
  });

  it('status is saved; no On Hold; no favourites in v1', async () => {
    await open('en', bookId);
    await fireEvent.press(screen.getByRole('button', { name: 'Status: Currently Reading. Change' }));
    // The sheet of statuses opens on the current one.
    expect(await screen.findByRole('button', { name: 'Currently Reading', selected: true })).toBeOnTheScreen();
    expect(screen.queryByText('On Hold')).toBeNull();
    await fireEvent.press(screen.getByText('TBR'));
    expect(await screen.findByRole('button', { name: 'Status: TBR. Change' }, { timeout: 8000 })).toBeOnTheScreen();
    expect(await entry(bookId)).toMatchObject({ status: 'want_to_read' });
    expect(screen.queryByLabelText('Add to favourites')).toBeNull();
  });

  it('in Bulgarian', async () => {
    await open('bg', bookId);
    expect(screen.getByText('Прочетена глава 2 от 10')).toBeOnTheScreen();
    expect(screen.getByText('Прочетох глава 3')).toBeOnTheScreen();
  });
});

describe('a book without chapters', () => {
  it('tracks the page on the same wheel, and its 25-page parts follow', async () => {
    const id = (
      await createBook({ key: `/works/OL${run}PG`, source: 'open_library', title: 'By Pages', author: 'P. Writer', year: 2002, pages: null, coverUrl: null }, { pages: 200 }, 'en')
    ).id;
    await addToLibrary(id, 'currently_reading');
    await open('en', id);
    expect(screen.getByTestId('progress-line')).toHaveTextContent('Not started');
    expect(screen.queryByText(/I finished chapter/)).toBeNull();
    await fireEvent.press(screen.getByText('Change'));
    await fireEvent.press(await screen.findByTestId('page-option-150'));
    await fireEvent.press(screen.getByText('Done'));
    expect(await screen.findByText('Page 150 of 200', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(await entry(id)).toMatchObject({ progress_page: 150, progress_section: 6 });
  });
});

describe('a play split into acts', () => {
  it('names its sections acts: the button, the progress and the room', async () => {
    const id = (await createManualBook({ title: `In Four Acts ${run}`, author: 'D. Writer', chapters: 4, language: 'en', split: 'act' })).id;
    await addToLibrary(id, 'currently_reading');
    await open('en', id);
    expect(screen.getByText('I finished act 1')).toBeOnTheScreen();
    await supabase.from('library_entries').update({ progress_section: 1 }).eq('story_id', id).eq('user_id', me).throwOnError();
    await open('en', id);
    expect(screen.getByText('Finished act 1 of 4')).toBeOnTheScreen();
    expect(within(await screen.findByTestId('room-chapter-1', {}, { timeout: 8000 })).getByText('Act 1')).toBeOnTheScreen();
  });

  // 27 Dec 2026: the page of a book in parts still said "5 chapters", "Wrong chapter count?", "Finish chapter 1…".
  it.each([
    ['part', '4 parts', 'Wrong number of parts?', 'The right number of parts', 'Finish part 1 and its discussion opens here.', 'The last part you finished'],
    ['act', '4 acts', 'Wrong number of acts?', 'The right number of acts', 'Finish act 1 and its discussion opens here.', 'The last act you finished'],
  ] as const)('a book in %ss never says chapters around its count', async (split, count, wrong, field, empty, picker) => {
    const id = (await createManualBook({ title: `Words ${split} ${run}`, author: 'D. Writer', chapters: 4, language: 'en', split })).id;
    await addToLibrary(id, 'currently_reading');
    await open('en', id);
    expect(screen.getByText(count)).toBeOnTheScreen();
    expect(await screen.findByText(empty, {}, { timeout: 8000 })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Book options' }));
    await fireEvent.press(screen.getByRole('link', { name: wrong }));
    expect(screen.getByLabelText(field)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Change'));
    expect(await screen.findByText(picker)).toBeOnTheScreen();
  });

  it('in Bulgarian', async () => {
    const id = (await createManualBook({ title: `Пиеса ${run}`, author: 'Д. Писател', chapters: 3, language: 'bg', split: 'act' })).id;
    await addToLibrary(id, 'currently_reading');
    await open('bg', id);
    expect(screen.getByText('Прочетох действие 1')).toBeOnTheScreen();
    expect(screen.getByText('3 действия')).toBeOnTheScreen();
  });
});

describe('a WIP fic you are caught up with', () => {
  it('shows fic details: fandom, ship, AO3 rating, archive warnings and a link to all tags', async () => {
    await open('en', wipId);
    expect(screen.getByText(/^Fandom\s+Good Omens$/)).toBeOnTheScreen();
    expect(screen.getByText(/^Ship\s+Aziraphale\/Crowley$/)).toBeOnTheScreen();
    expect(screen.getByText('Mature')).toBeOnTheScreen();
    expect(screen.getByText('Major character death')).toBeOnTheScreen();
    expect(screen.getByText('All tags on AO3 ↗')).toBeOnTheScreen();
    expect(screen.getByText('WIP')).toBeOnTheScreen();
    // A WIP reader stays Currently Reading until the story is complete: no Finished ("Caught up"), no On Hold.
    await fireEvent.press(screen.getByRole('button', { name: /^Status: / }));
    expect(await screen.findByText('DNF')).toBeOnTheScreen();
    expect(screen.queryByText('Caught up')).toBeNull();
    expect(screen.queryByText('On Hold')).toBeNull();
  });

  it('reports a newly published chapter when you finish it', async () => {
    await renderScreen('en', { 'story/[id]': StoryScreen, 'room/[storyId]/[room]': RoomStub }, `/story/${wipId}`);
    await fireEvent.press(await screen.findByText('Chapter 6 is out: I read it', {}, { timeout: 8000 }));
    // Like any finished chapter, it opens its discussion.
    expect(await screen.findByText('room 6', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect((await entry(wipId)).progress_section).toBe(6);
    const story = (await supabase.from('stories').select('published_sections').eq('id', wipId).single().throwOnError()).data!;
    expect(story.published_sections).toBe(6);
  });

  it('can be marked complete by a caught-up reader, and set back to ongoing', async () => {
    await open('en', wipId);
    await fireEvent.press(screen.getByText('The fic is complete'));
    expect(await screen.findByText('Complete', {}, { timeout: 8000 })).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Not complete after all? Set it back to ongoing'));
    expect(await screen.findByText('WIP', {}, { timeout: 8000 })).toBeOnTheScreen();
  });
});

describe('a story not in your library', () => {
  it('offers to add it', async () => {
    await open('en', strangerBookId);
    expect(screen.queryByText(/I finished chapter/)).toBeNull();
    await fireEvent.press(screen.getByText('Add to my library'));
    // The page shows the library section once the entry is saved; then check what was saved.
    expect(await screen.findByText('I finished chapter 1', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect((await entry(strangerBookId)).status).toBe('want_to_read');
  });

  it('can be taken out again, after a second "yes" (PO, 27 Nov 2026)', async () => {
    await open('en', strangerBookId);
    await fireEvent.press(await screen.findByRole('button', { name: /^Status: / }, { timeout: 8000 }));
    await fireEvent.press(await screen.findByText('Remove from my library'));
    expect(screen.getByText('Your progress and your private cover will be deleted. Your comments, rating and review stay.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Keep it'));
    expect(screen.queryByText('Yes, remove it')).toBeNull();
    await fireEvent.press(screen.getByText('Remove from my library'));
    await fireEvent.press(screen.getByText('Yes, remove it'));
    expect(await screen.findByText('Add to my library', {}, { timeout: 8000 })).toBeOnTheScreen();
    const { data } = await supabase.from('library_entries').select('story_id').eq('story_id', strangerBookId).eq('user_id', me);
    expect(data).toEqual([]);
  });
});

describe('the discussion rooms on a story page', () => {
  let roomsBookId: string;


  beforeAll(async () => {
    roomsBookId = (await createManualBook({ title: 'Three Rooms', author: 'C. Writer', chapters: 3, language: 'en' })).id;
    await addToLibrary(roomsBookId, 'currently_reading');
    await supabase.from('library_entries').update({ progress_section: 1 }).eq('story_id', roomsBookId).eq('user_id', me).throwOnError();
  });

  it('lists only the rooms you unlocked, and The Epilogue, locked, at the bottom', async () => {
    await renderScreen('en', { 'story/[id]': StoryScreen, 'room/[storyId]/[room]': RoomStub }, `/story/${roomsBookId}`);
    const ch1 = await screen.findByTestId('room-chapter-1', {}, { timeout: 8000 });
    expect(within(ch1).getByText('Chapter 1')).toBeOnTheScreen();
    expect(within(ch1).getByLabelText('1 reader')).toBeOnTheScreen();
    expect(screen.queryByTestId('room-chapter-2')).toBeNull();
    expect(screen.getByRole('button', { name: 'The Epilogue. Opens when you finish' })).toBeOnTheScreen();
    expect(screen.queryByTestId('all-rooms')).toBeNull();
  });

  it('an unlocked room opens; the locked Epilogue does not', async () => {
    await renderScreen('en', { 'story/[id]': StoryScreen, 'room/[storyId]/[room]': RoomStub }, `/story/${roomsBookId}`);
    await fireEvent.press(await screen.findByTestId('room-epilogue', {}, { timeout: 8000 }));
    expect(screen.queryByText('room epilogue')).toBeNull();
    await fireEvent.press(screen.getByTestId('room-chapter-1'));
    expect(await screen.findByText('room 1', {}, { timeout: 8000 })).toBeOnTheScreen();
  });

  it('shows the last three, newest first, and All (N) opens every one', async () => {
    const many = (await createManualBook({ title: `Five Rooms ${run}`, author: 'C. Writer', chapters: 8, language: 'en' })).id;
    await addToLibrary(many, 'currently_reading');
    await supabase.from('library_entries').update({ progress_section: 5 }).eq('story_id', many).eq('user_id', me).throwOnError();
    await renderScreen('en', { 'story/[id]': StoryScreen, 'rooms/[storyId]': AllRooms, 'room/[storyId]/[room]': RoomStub }, `/story/${many}`);
    await screen.findByTestId('room-chapter-5', {}, { timeout: 8000 });
    const shown = screen.getAllByTestId(/^room-chapter-/).map((r) => r.props.testID);
    expect(shown).toEqual(['room-chapter-5', 'room-chapter-4', 'room-chapter-3']);
    await fireEvent.press(screen.getByRole('link', { name: 'All unlocked discussions, 5' }));
    expect(await screen.findByText('Discussions', {}, { timeout: 8000 })).toBeOnTheScreen();
    await waitFor(() => expect(screen.getAllByTestId(/^room-chapter-/)).toHaveLength(5), { timeout: 8000 });
    expect(screen.queryByTestId('room-chapter-6')).toBeNull();
  });
});

describe('a Want to read book added without its chapter count', () => {
  it('asks for the count on its page, once', async () => {
    const id = (await createManualBook({ title: `Count Later ${run}`, author: 'x', chapters: null, language: 'en' })).id;
    await addToLibrary(id, 'want_to_read');
    await open('en', id);
    expect(screen.getByText('How many chapters does it have?')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '12');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(
      async () => {
        const story = (await supabase.from('stories').select('total_sections').eq('id', id).single().throwOnError()).data!;
        expect(story.total_sections).toBe(12);
      },
      { timeout: 8000 },
    );
  });

  describe('from Biblioman, whose contents say how it is divided', () => {
    let next = 0;
    async function openBiblioman(contents: { chapters: number | null; parts: number | null }) {
      process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
      const key = String((parseInt(run, 36) + ++next) % 1_000_000_000);
      const invoke = jest.fn(async (_: string, o: { body: object }) => ({ data: 'contents' in o.body ? contents : {}, error: null }));
      jest.spyOn(supabase, 'functions', 'get').mockReturnValue({ invoke } as unknown as typeof supabase.functions);
      const book = { key, source: 'biblioman' as const, title: `Contents ${run} ${next}`, author: 'A. Writer', year: 2020, pages: 300, coverUrl: null };
      const { id } = await createBook(book, { chapters: null }, 'bg');
      await addToLibrary(id, 'want_to_read');
      await open('en', id);
      return { id, key, invoke };
    }
    const saved = async (id: string) => (await supabase.from('stories').select('total_sections, section_label').eq('id', id).single().throwOnError()).data;
    afterEach(() => {
      process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
      jest.restoreAllMocks();
    });

    it('suggests its chapters', async () => {
      const { id, key, invoke } = await openBiblioman({ chapters: 14, parts: null });
      await fireEvent.press(await screen.findByText('14 · Biblioman contents', {}, { timeout: 8000 }));
      expect(invoke).toHaveBeenCalledWith('biblioman', { body: { contents: key } });
      await fireEvent.press(screen.getByText('Save'));
      await waitFor(async () => expect(await saved(id)).toEqual({ total_sections: 14, section_label: 'chapter' }), { timeout: 8000 });
    });

    it('suggests its parts, and saves them as parts', async () => {
      const { id } = await openBiblioman({ chapters: null, parts: 5 });
      await fireEvent.press(await screen.findByText('5 parts · Biblioman contents', {}, { timeout: 8000 }));
      expect(screen.getByLabelText('Parts').props.value).toBe('5');
      await fireEvent.press(screen.getByText('Save'));
      await waitFor(async () => expect(await saved(id)).toEqual({ total_sections: 5, section_label: 'part' }), { timeout: 8000 });
    });

    it('can go back to chapters after picking parts', async () => {
      const { id } = await openBiblioman({ chapters: null, parts: 5 });
      await fireEvent.press(await screen.findByText('5 parts · Biblioman contents', {}, { timeout: 8000 }));
      await fireEvent.press(screen.getByText('Count chapters instead'));
      await fireEvent.changeText(screen.getByLabelText('Chapters'), '31');
      await fireEvent.press(screen.getByText('Save'));
      await waitFor(async () => expect(await saved(id)).toEqual({ total_sections: 31, section_label: 'chapter' }), { timeout: 8000 });
    });
  });

  it('a reader who doesn’t know it asks the team, once, and can still fill it in', async () => {
    const id = (await createManualBook({ title: `Count Unknown ${run}`, author: 'x', chapters: null, language: 'en' })).id;
    await addToLibrary(id, 'currently_reading');
    await open('en', id);
    await fireEvent.press(await screen.findByText('I don’t know how many', {}, { timeout: 8000 }));
    expect(await screen.findByText(/The Livami team will look for the count/, {}, { timeout: 8000 })).toBeOnTheScreen();
    const { data } = await supabase.from('missing_chapter_counts').select('story_id').eq('story_id', id);
    expect(data).toHaveLength(1);
    // Back on the page later: still asked, and the field is still there.
    await open('en', id);
    expect(await screen.findByText(/The Livami team will look for the count/, {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByText('I don’t know how many')).toBeNull();
    expect(screen.getByLabelText('Chapters')).toBeOnTheScreen();
  });

  it('if another reader sets the count first, the count shows instead of an error', async () => {
    const id = (await createManualBook({ title: `Count Race ${run}`, author: 'x', chapters: null, language: 'en' })).id;
    await addToLibrary(id, 'want_to_read');
    await open('en', id);
    // The other reader got there first (set directly: signing a second reader in would swap this session).
    sql(`update public.stories set total_sections = 7 where id = '${id}'`);
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '12');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(screen.queryByText('How many chapters does it have?')).toBeNull(), { timeout: 8000 });
    expect(screen.queryByText('Something went wrong. Please try again.')).toBeNull();
  });

  it('a refusal that leaves no count (the book left your library mid-form) shows the error', async () => {
    const id = (await createManualBook({ title: `Count Refused ${run}`, author: 'x', chapters: null, language: 'en' })).id;
    await addToLibrary(id, 'want_to_read');
    await open('en', id);
    await supabase.from('library_entries').delete().eq('story_id', id).eq('user_id', me).throwOnError();
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '12');
    await fireEvent.press(screen.getByText('Save'));
    expect(await screen.findByText('Something went wrong. Please try again.', {}, { timeout: 8000 })).toBeOnTheScreen();
    const story = (await supabase.from('stories').select('total_sections').eq('id', id).single().throwOnError()).data!;
    expect(story.total_sections).toBeNull();
  });

  it('Save is busy while saving, so a second tap cannot follow', async () => {
    const id = (await createManualBook({ title: `Count Busy ${run}`, author: 'x', chapters: null, language: 'en' })).id;
    await addToLibrary(id, 'want_to_read');
    await open('en', id);
    // The database takes a moment over this story's update, so the busy state can be seen.
    const slow = `test_slow_${run}`;
    sql(`create function public.${slow}() returns trigger language plpgsql as $$ begin
      if new.id = '${id}' then perform pg_sleep(1.5); end if; return new; end $$;
      create trigger ${slow} before update on public.stories for each row execute function public.${slow}();`);
    try {
      await fireEvent.changeText(screen.getByLabelText('Chapters'), '12');
      const saving = fireEvent.press(screen.getByText('Save'));
      // Busy: the label gives way to a spinner (a Button that is loading ignores taps).
      await waitFor(() => expect(screen.queryByText('Save')).toBeNull());
      await saving;
    } finally {
      sql(`drop trigger ${slow} on public.stories; drop function public.${slow}();`);
    }
  });
});

// "Wrong chapter count?" (docs/DECISIONS.md, "Moderation in v1"): a reader with the book in their library
// can say the count is wrong; a moderator decides.
describe('a wrong chapter count', () => {
  // It sits in the book's menu, the "⋯" at the top right (PO, 1 Jan 2027).
  async function menuItem(name: string, menu = 'Book options') {
    await fireEvent.press(screen.getByRole('button', { name: menu }));
    return screen.getByRole('link', { name });
  }

  const requests = async (storyId: string) =>
    (await supabase.from('chapter_count_requests').select('proposed, status').eq('story_id', storyId).eq('requester_id', me).throwOnError()).data!;

  async function ownBook(title: string, status: 'currently_reading' | 'want_to_read' = 'currently_reading') {
    const id = (await createManualBook({ title: `${title} ${run}`, author: 'x', chapters: 10, language: 'en' })).id;
    await addToLibrary(id, status);
    return id;
  }

  it('is offered on a counted book in your library', async () => {
    await open('en', bookId);
    expect(await menuItem('Wrong chapter count?')).toBeOnTheScreen();
  });

  it('is not offered on a book that is not in your library, a fic, or a book without a count', async () => {
    const stranger = (await createManualBook({ title: `Not Mine ${run}`, author: 'x', chapters: 4, language: 'en' })).id;
    await open('en', stranger);
    expect(screen.getByText('Add to my library')).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Wrong chapter count?' })).toBeNull();
    await open('en', wipId);
    expect(screen.queryByRole('link', { name: 'Wrong chapter count?' })).toBeNull();
    const uncounted = (await createManualBook({ title: `No Count ${run}`, author: 'x', chapters: null, language: 'en' })).id;
    await addToLibrary(uncounted, 'want_to_read');
    await open('en', uncounted);
    expect(screen.queryByRole('link', { name: 'Wrong chapter count?' })).toBeNull();
  });

  it('checks the number before sending', async () => {
    const id = await ownBook('Validated');
    await open('en', id);
    await fireEvent.press(await menuItem('Wrong chapter count?'));
    await fireEvent.changeText(screen.getByLabelText('The right number of chapters'), '0');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Enter the number of chapters (1 to 5000).')).toBeOnTheScreen();
    expect(await requests(id)).toEqual([]);
  });

  it('can be cancelled', async () => {
    const id = await ownBook('Cancelled');
    await open('en', id);
    await fireEvent.press(await menuItem('Wrong chapter count?'));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('The right number of chapters')).toBeNull();
    expect(await menuItem('Wrong chapter count?')).toBeOnTheScreen();
  });

  it('sends the request, thanks the reader and hides the link', async () => {
    const id = await ownBook('Reported');
    await open('en', id);
    await fireEvent.press(await menuItem('Wrong chapter count?'));
    await fireEvent.changeText(screen.getByLabelText('The right number of chapters'), '12');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Thanks — a moderator will check it', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Wrong chapter count?' })).toBeNull();
    expect(await requests(id)).toEqual([{ proposed: 12, status: 'open' }]);
  });

  it('in Bulgarian', async () => {
    const id = await ownBook('Reported BG');
    await open('bg', id);
    await fireEvent.press(await menuItem('Грешен брой глави?', 'Опции за книгата'));
    await fireEvent.changeText(screen.getByLabelText('Правилният брой глави'), '8');
    await fireEvent.press(screen.getByRole('button', { name: 'Изпрати' }));
    expect(await screen.findByText('Благодарим — модератор ще го провери', {}, { timeout: 8000 })).toBeOnTheScreen();
  });

  it('says so when you already asked about this book', async () => {
    const id = await ownBook('Twice');
    await supabase.from('chapter_count_requests').insert({ story_id: id, proposed: 11 }).throwOnError();
    await open('en', id);
    await fireEvent.press(await menuItem('Wrong chapter count?'));
    await fireEvent.changeText(screen.getByLabelText('The right number of chapters'), '12');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('You already asked about this book', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.getByLabelText('The right number of chapters')).toBeOnTheScreen(); // the form stays
  });

  it('does not send the count the book already has', async () => {
    const id = await ownBook('Same');
    await open('en', id);
    await fireEvent.press(await menuItem('Wrong chapter count?'));
    await fireEvent.changeText(screen.getByLabelText('The right number of chapters'), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('That’s already the count')).toBeOnTheScreen();
    expect(await requests(id)).toEqual([]);
  });

  it('in Bulgarian, the same count is named too', async () => {
    const id = await ownBook('Same BG');
    await open('bg', id);
    await fireEvent.press(await menuItem('Грешен брой глави?', 'Опции за книгата'));
    await fireEvent.changeText(screen.getByLabelText('Правилният брой глави'), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Изпрати' }));
    expect(await screen.findByText('Това вече е броят')).toBeOnTheScreen();
  });

  it('shows a general failure for anything else (the book left your library meanwhile)', async () => {
    const id = await ownBook('Left');
    await open('en', id);
    await supabase.from('library_entries').delete().eq('story_id', id).eq('user_id', me).throwOnError();
    await fireEvent.press(await menuItem('Wrong chapter count?'));
    await fireEvent.changeText(screen.getByLabelText('The right number of chapters'), '12');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('We couldn’t send that. Please try again.', {}, { timeout: 8000 })).toBeOnTheScreen();
  });
});
