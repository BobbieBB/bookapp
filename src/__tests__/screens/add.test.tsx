import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Text } from 'react-native';

import type { Language } from '../../i18n';
import * as analytics from '../../lib/analytics';
import { createFic } from '../../lib/stories';
import { supabase } from '../../lib/supabase';
import { sql } from '../../../test/database';
import { renderScreen } from '../../../test/router';
import AddStory from '../../../app/add';
import FinishedScreen from '../../../app/finished/[id]';
import StoryScreen from '../../../app/story/[id]';

// A real reader on the local Supabase stack; Open Library is a local stand-in server.
const password = 'test-password-1234';
const run = Date.now().toString(36);

let server: Server;
let docs: object[] = [];

beforeAll(async () => {
  const email = `adder-${run}@example.test`;
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  const { error: profileError } = await supabase.from('profiles').insert({ id: data.user.id, username: `adder_${run}` });
  if (profileError) throw profileError;

  server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ docs }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.EXPO_PUBLIC_OPEN_LIBRARY_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  delete process.env.EXPO_PUBLIC_OPEN_LIBRARY_URL;
  await new Promise((resolve) => server.close(resolve));
  await supabase.auth.signOut();
});

beforeEach(() => {
  docs = [];
});

function open(language: Language) {
  return renderScreen(language, { add: AddStory }, '/add');
}

const AUTHOR_OK = /^(I checked the author’s notes|Проверих бележките на автора)/;
/** Ticks "I checked the author's notes" when the fic form shows it, then adds. */
async function pressAdd() {
  const ok = screen.queryByRole('checkbox', { name: AUTHOR_OK });
  if (ok && !ok.props.accessibilityState?.checked) await fireEvent.press(ok);
  await fireEvent.press(screen.getByRole('button', { name: 'Add to my library' }));
}

const words = {
  en: {
    title: 'Add a story',
    book: 'Book',
    fanfic: 'Fanfiction',
    search: 'Search',
    hobbit: 'The Hobbit',
    pages: '310 pages',
    cantFind: 'Can’t find it?',
    noBooks: 'No books found',
    byHand: 'Add it by hand',
    link: 'AO3 link',
    badLink: 'That doesn’t look like an AO3 work link.',
    chapters: 'Chapters',
    add: 'Add to my library',
    authorOk: 'I checked the author’s notes: they don’t ask to keep this work off other sites (like Goodreads or StoryGraph).',
    errorChapters: 'Enter the number of chapters (1 to 5000).',
    errorTitle: 'Add the title.',
    statusLabel: 'Add it as',
  },
  bg: {
    title: 'Добави история',
    book: 'Книга',
    fanfic: 'Фенфикшън',
    search: 'Търсене',
    hobbit: 'The Hobbit',
    pages: '310 страници',
    cantFind: 'Не я намираш?',
    noBooks: 'Не намерихме книги',
    byHand: 'Добави я ръчно',
    link: 'Линк към AO3',
    badLink: 'Това не прилича на линк към работа в AO3.',
    chapters: 'Глави',
    add: 'Добави в моята библиотека',
    authorOk: 'Проверих бележките на автора: не моли творбата да не се добавя в други сайтове (като Goodreads или StoryGraph).',
    errorChapters: 'Въведи броя на главите (от 1 до 5000).',
    errorTitle: 'Добави заглавието.',
    statusLabel: 'Добави като',
  },
} as const;

describe.each(['en', 'bg'] as const)('add-story screen in %s', (lang) => {
  const w = words[lang];

  it('shows the title and the book / fanfiction switch', async () => {
    await open(lang);
    expect(await screen.findByText(w.title)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: w.book })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: w.fanfic })).toBeOnTheScreen();
  });

  it('searches Open Library from three letters, then offers the hand-add at the end', async () => {
    docs = [{ key: '/works/OL1W', title: 'The Hobbit', author_name: ['J. R. R. Tolkien'], first_publish_year: 1937, number_of_pages_median: 310 }];
    await open(lang);
    await fireEvent.changeText(await screen.findByLabelText(w.search), 'hob');
    expect(await screen.findByText(new RegExp(w.pages), {}, { timeout: 3000 })).toBeOnTheScreen();
    expect(screen.getAllByText(w.hobbit).length).toBeGreaterThan(0);
    expect(await screen.findByText(w.cantFind)).toBeOnTheScreen();
  });

  it('with no results, "add it by hand" is the card\'s main action', async () => {
    await open(lang);
    await fireEvent.changeText(await screen.findByLabelText(w.search), 'zzzz');
    expect(await screen.findByText(w.noBooks, {}, { timeout: 3000 })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: w.byHand })).toBeOnTheScreen();
  });

  it('flags a link that is not an AO3 work', async () => {
    await open(lang);
    await fireEvent.press(await screen.findByRole('button', { name: w.fanfic }));
    await fireEvent.changeText(await screen.findByLabelText(w.link), 'https://example.com/nope');
    await waitFor(() => expect(screen.getByText(w.badLink)).toBeOnTheScreen());
  });

  it('a new fic: field errors show right under each field, warnings are optional', async () => {
    await open(lang);
    await fireEvent.press(await screen.findByRole('button', { name: w.fanfic }));
    await fireEvent.changeText(await screen.findByLabelText(w.link), `https://archiveofourown.org/works/9${Date.now() % 1e8}`);
    const chapters = await screen.findByLabelText(w.chapters, {}, { timeout: 8000 });
    expect(screen.getByText(w.statusLabel)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'DNF' })).toBeOnTheScreen(); // every status, not only reading / want to read
    // A wrong chapter count shows at once, without pressing save.
    await fireEvent.changeText(chapters, '86292');
    expect(await screen.findByText(w.errorChapters)).toBeOnTheScreen();
    // Empty required fields show only once the reader tries to save; no error for archive warnings.
    expect(screen.queryByText(w.errorTitle)).toBeNull();
    // Adding waits for the reader to confirm the author doesn't ask to stay off other sites (PO, 27 Nov 2026).
    expect(screen.getByRole('button', { name: w.add })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: w.authorOk }));
    await fireEvent.press(screen.getByRole('button', { name: w.add }));
    expect(await screen.findByText(w.errorTitle)).toBeOnTheScreen();
    expect(screen.queryByText(/Pick the archive warnings|Избери предупрежденията/)).toBeNull();
  });
});

it('a fic without a link: "I don’t have a link" opens the same form; it is saved without one', async () => {
  const title = `No Link Fic ${run}`;
  await open('en');
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'I don’t have a link' }));
  expect(screen.queryByLabelText('AO3 link')).toBeNull();
  expect(screen.getByText(/joins its rooms/)).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Title'), title);
  await fireEvent.changeText(screen.getByLabelText('Author'), 'someone');
  await fireEvent.changeText(screen.getByLabelText('Fandom'), `Linkless Fandom ${run}`);
  await fireEvent.changeText(screen.getByLabelText('Chapters'), '4');
  await pressAdd();
  await waitFor(
    async () => {
      const { data } = await supabase.from('stories').select('kind, source, source_url, published_sections').eq('title', title);
      expect(data).toEqual([{ kind: 'fanfic', source: 'manual', source_url: null, published_sections: 4 }]);
    },
    { timeout: 8000 },
  );
});

// PO, 22 Nov 2026: fics are not in Livami search, so the same title and author is how a second reader without a
// link finds the first one's rooms.
describe('a fic without a link that is already in Livami', () => {
  const title = `Shared Linkless ${run}`;
  const author = 'Ink And Quill';
  let firstId: string;

  beforeAll(async () => {
    firstId = (
      await createFic({ ao3Link: null, title, author, fandom: `Shared Fandom ${run}`, ship: '', complete: false, chapters: 3, rating: 'Not Rated', warnings: [] })
    ).id;
  });

  async function typeIt() {
    jest.useRealTimers();
    await open('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'I don’t have a link' }));
    await fireEvent.changeText(screen.getByLabelText('Title'), `  ${title.toUpperCase()} `);
    await fireEvent.changeText(screen.getByLabelText('Author'), author.toLowerCase());
  }

  it('the same title and author (case aside) joins it instead of making a second one', async () => {
    await typeIt();
    expect(await screen.findByText('Already on Livami', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Fandom')).toBeNull(); // nothing more to fill in
    await pressAdd();
    await waitFor(
      async () => {
        const { data } = await supabase.from('library_entries').select('story_id').eq('story_id', firstId);
        expect(data).toHaveLength(1);
      },
      { timeout: 8000 },
    );
    const { data } = await supabase.from('stories').select('id').ilike('title', title);
    expect(data).toEqual([{ id: firstId }]);
  });

  it('a title spelt a little differently is offered as "Did you mean one of these?"', async () => {
    jest.useRealTimers();
    await open('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'I don’t have a link' }));
    await fireEvent.changeText(screen.getByLabelText('Title'), `Shared Linkles ${run}`); // one letter short
    await fireEvent.changeText(screen.getByLabelText('Author'), author);
    expect(await screen.findByText('Did you mean one of these?', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.getByLabelText('Fandom')).toBeOnTheScreen(); // nothing is decided until the reader picks
    await fireEvent.press(screen.getByTestId(`same-fic-${firstId}`));
    expect(screen.getByText('Already on Livami')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Fandom')).toBeNull();
  });

  it('a reader with a new AO3 link joins it and adds the link', async () => {
    const link = `https://archiveofourown.org/works/8${Date.now() % 1e8}`;
    jest.useRealTimers();
    await open('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
    await fireEvent.changeText(await screen.findByLabelText('AO3 link'), link);
    await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), title);
    await fireEvent.changeText(screen.getByLabelText('Author'), author);
    expect(await screen.findByText(/your AO3 link is added to it/, {}, { timeout: 8000 })).toBeOnTheScreen();
    await pressAdd();
    await waitFor(
      async () => {
        const { data } = await supabase.from('stories').select('source_url').eq('id', firstId).single();
        expect(data?.source_url).toBe(link);
      },
      { timeout: 8000 },
    );
  });

  it('"It’s a different fic" brings the form back', async () => {
    await typeIt();
    await fireEvent.press(await screen.findByRole('button', { name: 'It’s a different fic' }, { timeout: 8000 }));
    expect(screen.queryByText('Already on Livami')).toBeNull();
    expect(screen.getByLabelText('Fandom')).toBeOnTheScreen();
  });
});

// Issue #115: a fic only for logged-in AO3 users is seen only by readers who add it themselves.
describe('a fic locked to logged-in AO3 users', () => {
  const work = (Date.now() % 1e8) + 1e9;
  const link = `https://archiveofourown.org/works/${work}`;
  const title = `Locked Lantern ${run}`;
  const row = async (t: string) => (await supabase.from('stories').select('id, title, is_locked').eq('title', t).maybeSingle().throwOnError()).data;

  async function fill(url: string, name: string) {
    jest.useRealTimers();
    await open('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
    await fireEvent.changeText(await screen.findByLabelText('AO3 link'), url);
    await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), name);
    await fireEvent.changeText(screen.getByLabelText('Author'), 'velvet_invented');
    await fireEvent.changeText(screen.getByLabelText('Fandom'), `Lock Fandom ${run}`);
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '3');
  }

  it.each(['Yes', 'Not sure'])('%s locks it', async (answer) => {
    const name = `${title} ${answer}`;
    await fill(`https://archiveofourown.org/works/${work + (answer === 'Yes' ? 1 : 2)}`, name);
    expect(screen.queryByText(/Only readers who add this fic themselves/)).toBeNull(); // No is the default
    await fireEvent.press(screen.getByRole('button', { name: answer }));
    expect(screen.getByText(/Only readers who add this fic themselves/)).toBeOnTheScreen();
    await pressAdd();
    await waitFor(async () => expect(await row(name)).toMatchObject({ is_locked: true }), { timeout: 8000 });
  });

  it('No leaves it as it was', async () => {
    await fill(`https://archiveofourown.org/works/${work + 3}`, `${title} open`);
    await pressAdd();
    await waitFor(async () => expect(await row(`${title} open`)).toMatchObject({ is_locked: false }), { timeout: 8000 });
  });

  it('someone else’s is not given away by its link; adding it joins the same fic, still locked after "No"', async () => {
    const id = sql(
      `insert into public.stories (kind, title, author_name, source, source_url, status, has_chapters, published_sections, total_sections, is_locked)
       values ('fanfic', '${title}', 'velvet_invented', 'ao3', '${link}', 'completed', true, 3, 3, true) returning id;`,
    ).match(/[0-9a-f-]{36}/)![0];
    await fill(link, 'What I call it');
    expect(screen.queryByText('Already on Livami')).toBeNull();
    expect(screen.queryByText(title)).toBeNull();
    await pressAdd();
    await waitFor(async () => expect(await row(title)).toEqual({ id, title, is_locked: true }), { timeout: 8000 });
    expect(await row('What I call it')).toBeNull();
    const { data } = await supabase.from('library_entries').select('status').eq('story_id', id).single();
    expect(data).toEqual({ status: 'currently_reading' });
  });
});

it('"I have a link after all" brings the link field back', async () => {
  await open('bg');
  await fireEvent.press(await screen.findByRole('button', { name: 'Фенфикшън' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Нямам линк' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Все пак имам линк' }));
  expect(await screen.findByLabelText('Линк към AO3')).toBeOnTheScreen();
});

it('adding a fic adds its fandom to "Your fandoms"', async () => {
  const fandom = `Followed Fandom ${run}`;
  await open('en');
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.changeText(await screen.findByLabelText('AO3 link'), `https://archiveofourown.org/works/8${Date.now() % 1e8}`);
  await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), 'Followed Fic');
  await fireEvent.changeText(screen.getByLabelText('Author'), 'someone');
  await fireEvent.changeText(screen.getByLabelText('Fandom'), fandom);
  await fireEvent.changeText(screen.getByLabelText('Chapters'), '3');
  await pressAdd();
  // If it never saves, say what the screen shows (errors under fields, a save error).
  const shown = () => JSON.stringify(screen.toJSON()).match(/"children":\["[^"]+"\]/g)?.join(' ') ?? '';
  await waitFor(
    async () => {
      const added = await supabase.from('stories').select('id').eq('title', 'Followed Fic');
      if (!added.data?.length) throw new Error(`not added; screen: ${shown()}`);
      const me = (await supabase.auth.getUser()).data.user!.id;
      const { data } = await supabase.from('profiles').select('favourite_fandoms').eq('id', me).single().throwOnError();
      expect(data!.favourite_fandoms).toContain(fandom);
    },
    { timeout: 8000 },
  );
});

it('a WIP fic cannot be added as Finished: its reader stays Currently Reading (PO, 22 Nov)', async () => {
  jest.useRealTimers();
  await renderScreen('en', { add: AddStory }, '/add');
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.changeText(await screen.findByLabelText('AO3 link'), `https://archiveofourown.org/works/6${Date.now() % 1e8}`);
  await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), `WIP Add ${run}`);
  await fireEvent.press(screen.getByText('Finished'));
  await fireEvent.press(screen.getByText('WIP'));
  expect(screen.queryByText('Caught up')).toBeNull();
  expect(screen.queryByText('Finished')).toBeNull();
  expect(screen.queryByText('On Hold')).toBeNull();
});

it('after adding, the story page opens in place of Add; Back lands on what was under it', async () => {
  jest.useRealTimers();
  const routes = { index: () => <Text>home</Text>, add: AddStory, 'finished/[id]': FinishedScreen, 'story/[id]': StoryScreen };
  await renderScreen('en', routes, '/');
  await act(async () => router.push('/add'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.changeText(await screen.findByLabelText('AO3 link'), `https://archiveofourown.org/works/8${Date.now() % 1e8}`);
  await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), `Opened After Add ${run}`);
  await fireEvent.changeText(screen.getByLabelText('Author'), 'someone');
  await fireEvent.changeText(screen.getByLabelText('Fandom'), `Opened Fandom ${run}`);
  await fireEvent.changeText(screen.getByLabelText('Chapters'), '3');
  await pressAdd();
  expect(await screen.findByTestId('story-title', {}, { timeout: 8000 })).toBeOnTheScreen();
  await act(async () => router.back());
  expect(await screen.findByText('home', {}, { timeout: 8000 })).toBeOnTheScreen();
});

it('Add opened with nothing under it (a reload on the web): the story page still has a Back, to Home', async () => {
  jest.useRealTimers();
  const routes = { index: () => <Text>home</Text>, add: AddStory, 'finished/[id]': FinishedScreen, 'story/[id]': StoryScreen };
  await renderScreen('en', routes, '/add');
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.changeText(await screen.findByLabelText('AO3 link'), `https://archiveofourown.org/works/7${Date.now() % 1e8}`);
  await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), `Reloaded Add ${run}`);
  await fireEvent.changeText(screen.getByLabelText('Author'), 'someone');
  await fireEvent.changeText(screen.getByLabelText('Fandom'), `Reloaded Fandom ${run}`);
  await fireEvent.changeText(screen.getByLabelText('Chapters'), '3');
  await pressAdd();
  expect(await screen.findByTestId('story-title', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(router.canGoBack()).toBe(true);
  await act(async () => router.back());
  expect(await screen.findByText('home', {}, { timeout: 8000 })).toBeOnTheScreen();
});

it('a fic whose add to the library fails leaves its fandom out of "Your fandoms"', async () => {
  const fandom = `Refused Fandom ${run}`;
  // The database refuses the library entry for this one story, as an honest failure would.
  sql(`create function public.test_refuse_${run}() returns trigger language plpgsql as $$ begin
    if exists (select 1 from public.stories where id = new.story_id and title = 'Refused Fic ${run}') then
      raise exception 'library entry refused';
    end if;
    return new;
  end $$;
  create trigger test_refuse_${run} before insert on public.library_entries for each row execute function public.test_refuse_${run}();`);
  try {
    await open('en');
    jest.useRealTimers();
    await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
    await fireEvent.changeText(await screen.findByLabelText('AO3 link'), `https://archiveofourown.org/works/7${Date.now() % 1e8}`);
    await fireEvent.changeText(await screen.findByLabelText('Title', {}, { timeout: 8000 }), `Refused Fic ${run}`);
    await fireEvent.changeText(screen.getByLabelText('Author'), 'someone');
    await fireEvent.changeText(screen.getByLabelText('Fandom'), fandom);
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '3');
    await pressAdd();
    expect(await screen.findByText('library entry refused', {}, { timeout: 8000 })).toBeOnTheScreen();
    const me = (await supabase.auth.getUser()).data.user!.id;
    const { data } = await supabase.from('profiles').select('favourite_fandoms').eq('id', me).single().throwOnError();
    expect(data!.favourite_fandoms).not.toContain(fandom);
  } finally {
    sql(`drop trigger test_refuse_${run} on public.library_entries; drop function public.test_refuse_${run}();`);
  }
});

it('pasting AO3’s Share text fills in the fic (nothing is fetched from AO3)', async () => {
  const id = `7${Date.now() % 1e8}`;
  const share =
    `<a href="https://archiveofourown.org/works/${id}"><strong>The Lantern Keeper</strong></a> (45000 words) by ` +
    '<a href="https://archiveofourown.org/users/inkwell_writer"><strong>inkwell_writer</strong></a><br />Chapters: 53/?<br />' +
    'Fandom: <a href="x">Harry Potter - J. K. Rowling</a><br />Rating: Explicit<br />Warnings: Graphic Depictions Of Violence<br />' +
    'Relationships: Hermione Granger/Draco Malfoy';
  await open('en');
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.changeText(await screen.findByLabelText('AO3 link'), share);
  expect(await screen.findByText('Filled in from AO3’s Share text. Check it, then add.')).toBeOnTheScreen();
  expect(await screen.findByDisplayValue('The Lantern Keeper', {}, { timeout: 8000 })).toBeOnTheScreen();
  expect(screen.getByDisplayValue('inkwell_writer')).toBeOnTheScreen();
  expect(screen.getByDisplayValue('Harry Potter - J. K. Rowling')).toBeOnTheScreen();
  expect(screen.getByDisplayValue('Hermione Granger/Draco Malfoy')).toBeOnTheScreen();
  expect(screen.getByDisplayValue('53')).toBeOnTheScreen();
  expect(screen.getByDisplayValue(`https://archiveofourown.org/works/${id}`)).toBeOnTheScreen();
});

// story_added carries the edition language, for the PO's "BG vs EN" number (docs/DECISIONS.md, Analytics).
it('a play: "No chapters?" lets a book be split into acts; the main path stays "Chapters"', async () => {
  const title = `A Play ${run}`;
  await open('en');
  await fireEvent.changeText(await screen.findByLabelText('Search'), 'zzzz');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add it by hand' }, { timeout: 3000 }));
  expect(screen.getByLabelText('Chapters')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'No chapters?' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Acts (a play)' }));
  await fireEvent.changeText(await screen.findByLabelText('Acts'), '4');
  await fireEvent.changeText(screen.getByLabelText('Title'), title);
  await fireEvent.changeText(screen.getByLabelText('Author'), 'Someone');
  await pressAdd();
  await waitFor(
    async () => {
      const { data } = await supabase.from('stories').select('has_chapters, section_label, total_sections').eq('title', title);
      expect(data).toEqual([{ has_chapters: true, section_label: 'act', total_sections: 4 }]);
    },
    { timeout: 8000 },
  );
});

it('a book with no division at all is split by pages', async () => {
  const title = `No Division ${run}`;
  await open('bg');
  await fireEvent.changeText(await screen.findByLabelText('Търсене'), 'zzzz');
  await fireEvent.press(await screen.findByRole('button', { name: 'Добави я ръчно' }, { timeout: 3000 }));
  await fireEvent.press(screen.getByRole('button', { name: 'Няма глави?' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Няма деление (по страници)' }));
  await fireEvent.changeText(await screen.findByLabelText('Страници'), '200');
  await fireEvent.changeText(screen.getByLabelText('Заглавие'), title);
  await fireEvent.changeText(screen.getByLabelText('Автор'), 'Някой');
  await fireEvent.press(screen.getByRole('button', { name: 'Добави в моята библиотека' }));
  await waitFor(
    async () => {
      const { data } = await supabase.from('stories').select('has_chapters, page_count, total_sections').eq('title', title);
      expect(data).toEqual([{ has_chapters: false, page_count: 200, total_sections: null }]);
    },
    { timeout: 8000 },
  );
});

// PO, 4 Dec 2026: a book heard on Storytel could only be marked as listened after adding it.
it('a book can be added as listened to, with the wording for one already finished', async () => {
  const title = `Heard Book ${run}`;
  await open('en');
  await fireEvent.changeText(await screen.findByLabelText('Search'), 'zzzz');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add it by hand' }, { timeout: 3000 }));
  await fireEvent.changeText(screen.getByLabelText('Title'), title);
  await fireEvent.changeText(screen.getByLabelText('Author'), 'Someone');
  await fireEvent.changeText(screen.getByLabelText('Chapters'), '12');
  expect(screen.getByLabelText('I listen to it as an audiobook 🎧')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'TBR (to be read)' }));
  await fireEvent(screen.getByLabelText('I listen to it as an audiobook 🎧'), 'valueChange', true);
  await pressAdd();
  await waitFor(
    async () => {
      const { data } = await supabase.from('library_entries').select('listened, stories!inner(title)').eq('stories.title', title);
      expect(data?.map((r) => r.listened)).toEqual([true]);
    },
    { timeout: 8000 },
  );
});

// PO, 4 Dec 2026: a fic the Goodreads import skipped opens here with its title, author and shelf filled in.
it('a fic from the Goodreads import comes with its title, author and status filled in', async () => {
  await renderScreen('en', { add: AddStory }, `/add?kind=fanfic&title=${encodeURIComponent('A Skipped Fic')}&author=someone_invented&status=finished`);
  await fireEvent.press(await screen.findByText('I don’t have a link', {}, { timeout: 3000 }));
  expect(screen.getByLabelText('Title').props.value).toBe('A Skipped Fic');
  expect(screen.getByLabelText('Author').props.value).toBe('someone_invented');
  expect(screen.getByRole('button', { name: 'Finished' })).toBeSelected();
});

// PO, 27 Dec 2026: the story page opened before its cover was saved, and showed none until a reload.
it('a Biblioman book’s cover shows on the confirm step, and on its page as soon as that opens', async () => {
  jest.useRealTimers();
  process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
  const id = String(Date.now() % 1e9);
  const answer = async (body: { q?: string; preview?: string; cover?: string }) => {
    if (body.q) return { books: [{ key: id, source: 'biblioman', title: `Измислена ${run}`, author: 'Някой', year: 2020, pages: 300, coverUrl: null }] };
    if (body.preview) return { url: `https://ours.example/bm-${id}.jpg` };
    await new Promise((resolve) => setTimeout(resolve, 1000)); // a slow connection
    const cover_url = `livami-cover:${body.cover}-bm.jpg`;
    sql(`update public.stories set cover_url = '${cover_url}' where id = '${body.cover}';`);
    return { cover_url };
  };
  const functions = jest
    .spyOn(supabase, 'functions', 'get')
    .mockReturnValue({ invoke: async (_: string, o: { body: object }) => ({ data: await answer(o.body), error: null }) } as unknown as typeof supabase.functions);
  try {
    const routes = { index: () => <Text>home</Text>, add: AddStory, 'finished/[id]': FinishedScreen, 'story/[id]': StoryScreen };
    await renderScreen('en', routes, '/add');
    await fireEvent.changeText(await screen.findByLabelText('Search'), `Измислена ${run}`);
    await fireEvent.press(await screen.findByRole('button', { name: `Add: Измислена ${run}` }, { timeout: 5000 }));
    await waitFor(() => expect(screen.getByLabelText(`Измислена ${run} cover`).props.source).toEqual({ uri: `https://ours.example/bm-${id}.jpg` }));
    await fireEvent.changeText(await screen.findByLabelText('Chapters', {}, { timeout: 8000 }), '3');
    await pressAdd();
    expect(await screen.findByTestId('story-title', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.getByLabelText(`Измислена ${run} cover`).props.source?.uri).toMatch(/public-covers\/.*-bm\.jpg$/);
  } finally {
    functions.mockRestore();
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
  }
});

// 27 Dec 2026: a pause after each letter spent Biblioman's 3 requests on "Вре", "Врем"…, so the whole title found nothing.
it('typing slowly asks Biblioman once, for the whole title; the other sources show meanwhile', async () => {
  jest.useRealTimers();
  process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
  const title = `Бавна ${run}`;
  docs = [{ key: `/works/OLSLOW${run}W`, title: `${title} (друго издание)`, author_name: ['Друг'], first_publish_year: 2001 }];
  const asked: string[] = [];
  const invoke = async (_: string, o: { body: { q: string } }) => {
    asked.push(o.body.q);
    return { data: { books: [{ key: '102', source: 'biblioman', title, author: 'Някой', year: 2020, pages: 300, coverUrl: null }] }, error: null };
  };
  const functions = jest.spyOn(supabase, 'functions', 'get').mockReturnValue({ invoke } as unknown as typeof supabase.functions);
  try {
    await open('en');
    const field = await screen.findByLabelText('Search');
    for (const typed of ['Бав', 'Бавн', 'Бавна', title]) {
      await fireEvent.changeText(field, typed);
      await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    }
    expect(await screen.findByRole('button', { name: `Add: ${title} (друго издание)` })).toBeOnTheScreen();
    expect(asked).toEqual([]);
    expect(await screen.findByRole('button', { name: `Add: ${title}` }, { timeout: 5000 })).toBeOnTheScreen();
    expect(asked).toEqual([title]);
  } finally {
    functions.mockRestore();
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
  }
});

it('a Biblioman edition already listed stays while the reader types the rest of its title', async () => {
  jest.useRealTimers();
  process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
  const title = `Трайна ${run}`;
  docs = [{ key: `/works/OLSTAY${run}W`, title: `${title} (друго издание)`, author_name: ['Друг'], first_publish_year: 2001 }];
  const books = [
    { key: '103', source: 'biblioman', title, author: 'Някой', year: 2020, pages: 300, coverUrl: null },
    { key: '104', source: 'biblioman', title: 'Трайност', author: 'Някой', year: 2020, pages: 300, coverUrl: null },
  ];
  const invoke = jest.fn(async () => ({ data: { books }, error: null }));
  const functions = jest.spyOn(supabase, 'functions', 'get').mockReturnValue({ invoke } as unknown as typeof supabase.functions);
  try {
    await open('en');
    const field = await screen.findByLabelText('Search');
    await fireEvent.changeText(field, 'Трайн');
    await screen.findByRole('button', { name: `Add: ${title}` }, { timeout: 5000 });
    await screen.findByRole('button', { name: `Add: ${title} (друго издание)` });
    await fireEvent.changeText(field, title);
    // The other sources have answered for the whole title; Biblioman hasn't been asked yet.
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: `Add: ${title}` })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add: Трайност' })).toBeNull();
  } finally {
    functions.mockRestore();
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
  }
});

it('"No books found" waits for Biblioman’s answer', async () => {
  jest.useRealTimers();
  process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const invoke = jest.fn(async () => {
    await answered;
    return { data: { books: [] }, error: null };
  });
  const functions = jest.spyOn(supabase, 'functions', 'get').mockReturnValue({ invoke } as unknown as typeof supabase.functions);
  try {
    await open('en');
    await fireEvent.changeText(await screen.findByLabelText('Search'), `Няма ${run}`);
    await waitFor(() => expect(invoke).toHaveBeenCalled(), { timeout: 5000 });
    expect(screen.queryByText('No books found')).toBeNull();
    answer();
    expect(await screen.findByText('No books found', {}, { timeout: 5000 })).toBeOnTheScreen();
  } finally {
    functions.mockRestore();
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
  }
});

it('a Biblioman book in parts: one tap divides it into parts', async () => {
  jest.useRealTimers();
  process.env.EXPO_PUBLIC_BIBLIOMAN = 'on';
  const id = String((Date.now() + 7) % 1e9);
  const title = `Разделена ${run}`;
  const book = { key: id, source: 'biblioman', title, author: 'Някой', year: 2020, pages: 372, coverUrl: null, chapters: null, parts: 5 };
  const invoke = async (_: string, o: { body: { q?: string } }) => ({ data: o.body.q ? { books: [book] } : { url: null, cover_url: null }, error: null });
  const functions = jest.spyOn(supabase, 'functions', 'get').mockReturnValue({ invoke } as unknown as typeof supabase.functions);
  try {
    await open('en');
    await fireEvent.changeText(await screen.findByLabelText('Search'), title);
    await fireEvent.press(await screen.findByRole('button', { name: `Add: ${title}` }, { timeout: 5000 }));
    await fireEvent.press(await screen.findByText('5 parts · Biblioman contents', {}, { timeout: 8000 }));
    expect(screen.getByLabelText('Parts').props.value).toBe('5');
    await pressAdd();
    await waitFor(
      async () => {
        const { data } = await supabase.from('stories').select('total_sections, section_label').eq('source_id', `${id}#bg`).maybeSingle();
        expect(data).toEqual({ total_sections: 5, section_label: 'part' });
      },
      { timeout: 8000 },
    );
  } finally {
    functions.mockRestore();
    process.env.EXPO_PUBLIC_BIBLIOMAN = 'off';
  }
});

// 27 Dec 2026: Reading now and Finished need a chapter count, so a reader who didn't know it couldn't add the book.
describe('a reader who doesn’t know the chapter count', () => {
  const asked = async (title: string) => {
    const { data } = await supabase.from('stories').select('id, total_sections, missing_chapter_counts(story_id)').eq('title', title).maybeSingle();
    return data && { count: data.total_sections, asked: data.missing_chapter_counts.length };
  };
  async function byHand(title: string) {
    await open('en');
    await fireEvent.changeText(await screen.findByLabelText('Search'), title);
    await fireEvent.press(await screen.findByRole('button', { name: 'Add it by hand' }, { timeout: 8000 }));
    await fireEvent.changeText(screen.getByLabelText('Author'), 'Mira Vale');
  }

  it('adds the book anyway, and the team is asked for the count', async () => {
    const title = `Countless ${run}`;
    await byHand(title);
    await fireEvent.press(screen.getByText('I don’t know how many'));
    expect(screen.queryByLabelText('Chapters')).toBeNull();
    expect(screen.getByText(/The Livami team will look for the count/)).toBeOnTheScreen();
    await pressAdd();
    await waitFor(async () => expect(await asked(title)).toEqual({ count: null, asked: 1 }), { timeout: 8000 });
  });

  it('can change their mind and type it', async () => {
    const title = `Counted After All ${run}`;
    await byHand(title);
    await fireEvent.press(screen.getByText('I don’t know how many'));
    await fireEvent.press(screen.getByText('I know it after all'));
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '9');
    await pressAdd();
    await waitFor(async () => expect(await asked(title)).toEqual({ count: 9, asked: 0 }), { timeout: 8000 });
  });
});

describe('the story_added event', () => {
  let tracked: jest.SpyInstance;
  beforeEach(() => {
    tracked = jest.spyOn(analytics, 'track');
  });
  afterEach(() => {
    tracked.mockRestore();
  });

  it('says which language a book added by hand is read in', async () => {
    await open('en');
    await fireEvent.changeText(await screen.findByLabelText('Search'), 'zzzz');
    await fireEvent.press(await screen.findByRole('button', { name: 'Add it by hand' }, { timeout: 3000 }));
    await fireEvent.changeText(screen.getByLabelText('Title'), `Hand Book ${run}`);
    await fireEvent.changeText(screen.getByLabelText('Author'), 'Someone');
    await fireEvent.changeText(screen.getByLabelText('Chapters'), '12');
    await fireEvent.press(screen.getByRole('button', { name: 'Bulgarian' }));
    await pressAdd();
    await waitFor(() =>
      expect(tracked).toHaveBeenCalledWith('story_added', { kind: 'book', source: 'manual', status: 'currently_reading', language: 'bg' }),
    );
  });

  it('says which language a book found by search is read in', async () => {
    docs = [{ key: `/works/OL${run}W`, title: `Found Book ${run}`, author_name: ['Someone'], first_publish_year: 2001 }];
    await open('en');
    await fireEvent.changeText(await screen.findByLabelText('Search'), 'found');
    await fireEvent.press(await screen.findByRole('button', { name: `Add: Found Book ${run}` }, { timeout: 3000 }));
    await fireEvent.press(await screen.findByRole('button', { name: 'English' }));
    await fireEvent.changeText(await screen.findByLabelText('Chapters'), '9');
    await pressAdd();
    await waitFor(() =>
      expect(tracked).toHaveBeenCalledWith('story_added', { kind: 'book', source: 'open_library', status: 'currently_reading', language: 'en' }),
    );
  });
});

it('a ship nickname in the Ship field is offered as the full tag readers already use', async () => {
  // Offered only once a fic in Livami uses the tag (nothing is made up from the nickname list).
  await createFic({
    ao3Link: `https://archiveofourown.org/works/5${Date.now() % 1e8}`,
    title: `Nickname Source ${run}`,
    author: 'someone',
    fandom: `Nickname Fandom ${run}`,
    ship: 'Hermione Granger/Draco Malfoy',
    complete: true,
    chapters: 1,
    rating: 'Not Rated',
    warnings: [],
  });
  await open('en');
  jest.useRealTimers();
  await fireEvent.press(await screen.findByRole('button', { name: 'Fanfiction' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'I don’t have a link' }, { timeout: 8000 }));
  await fireEvent.changeText(await screen.findByLabelText('Ship (optional)', {}, { timeout: 8000 }), 'Dramione');
  const offer = await screen.findByText(/^Use “.*Draco Malfoy.*”$/, {}, { timeout: 8000 });
  await fireEvent.press(offer);
  expect(screen.getByDisplayValue(/Draco Malfoy/)).toBeOnTheScreen();
  expect(screen.queryByText(/^Use “/)).toBeNull();
});
