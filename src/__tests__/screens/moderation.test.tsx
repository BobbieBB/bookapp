import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import Profile from '../../../app/(tabs)/profile';
import Moderation from '../../../app/moderation';
import { ModerationQueue } from '../../components/ModerationQueue';
import { setAdmin, sql } from '../../../test/database';
import { renderIn } from '../../../test/i18n';
import { renderScreen } from '../../../test/router';
import { openRoom, postComment } from '../../lib/discussions';
import * as missingCounts from '../../lib/missingCounts';
import * as moderation from '../../lib/moderation';
import { fetchQueue, requestChapterCount } from '../../lib/moderation';
import { reportComment, sendFeedback } from '../../lib/safety';
import { addToLibrary, createManualBook } from '../../lib/stories';
import { supabase } from '../../lib/supabase';

// Profile > Moderation (docs/DECISIONS.md, "Moderation in v1"): the open reports and requests,
// for admins only. Real readers on local Supabase. The queue is shared with every other test file,
// so each test looks for its own items by id.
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

let admin: User;
let reader: User;
let troll: User;
let storyId: string;
let hideCommentId: string;
let dismissCommentId: string;
let hideReportId: string;
let dismissReportId: string;
let countRequestId: string;
let feedbackId: string;
let refuseCountId: string;
let countlessId: string;
let playId: string;

const openId = (table: string, column: string, value: string) =>
  sql(`select id from public.${table} where ${column} = '${value}' and status = 'open' limit 1;`).trim();

beforeAll(async () => {
  admin = await signUp('modadmin');
  reader = await signUp('modreader');
  troll = await signUp('modtroll');
  setAdmin(admin.id, true);

  await as(troll);
  storyId = (await createManualBook({ title: 'Moderated Book', author: 'x', chapters: 4, language: 'en' })).id;
  await addToLibrary(storyId, 'finished');
  const room = (await openRoom(storyId, 'chapter', 1)).id;
  hideCommentId = (await postComment(room, 'This comment is rude')).id;
  dismissCommentId = (await postComment(room, 'This comment is fine')).id;

  await as(reader);
  await addToLibrary(storyId, 'finished');
  await reportComment(hideCommentId, 'harassment', 'Insults everyone in the thread');
  await reportComment(dismissCommentId, 'spam');
  await requestChapterCount(storyId, 12);
  await sendFeedback('idea', 'Please add dark mode');
  const refuseBookId = (await createManualBook({ title: 'Refused Book', author: 'x', chapters: 4, language: 'en' })).id;
  await addToLibrary(refuseBookId, 'finished');
  await requestChapterCount(refuseBookId, 7);
  refuseCountId = openId('chapter_count_requests', 'story_id', refuseBookId);
  countlessId = (await createManualBook({ title: `Countless ${run}`, author: 'Mira Vale', chapters: null, language: 'en' })).id;
  playId = (await createManualBook({ title: `Countless Play ${run}`, author: 'Ivo Stern', chapters: null, language: 'bg' })).id;
  for (const id of [countlessId, playId]) {
    await addToLibrary(id, 'currently_reading');
    await missingCounts.askForCount(id);
  }
  // The book loses its count after the request: accepting it is refused, and the request stays open.
  sql(`update public.stories set total_sections = null where id = '${refuseBookId}';`);
  hideReportId = openId('reports', 'comment_id', hideCommentId);
  dismissReportId = openId('reports', 'comment_id', dismissCommentId);
  countRequestId = openId('chapter_count_requests', 'story_id', storyId);
  feedbackId = openId('feedback', 'user_id', reader.id);
});

afterAll(async () => {
  await supabase.auth.signOut();
});

const card = (kind: string, id: string) => screen.findByTestId(`queue-${kind}-${id}`, {}, { timeout: 8000 });

describe('as an admin', () => {
  beforeAll(async () => {
    await as(admin);
  });

  it('Profile links to the moderation queue', async () => {
    await renderScreen('en', { profile: Profile, moderation: Moderation }, '/profile');
    await fireEvent.press(await screen.findByRole('button', { name: 'Moderation' }, { timeout: 8000 }));
    expect(await card('comment_report', hideReportId)).toBeOnTheScreen();
  });

  it('shows a reported comment with what a moderator needs', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('comment_report', hideReportId);
    expect(within(item).getByText('Reported comment')).toBeOnTheScreen();
    expect(within(item).getByText('Moderated Book')).toBeOnTheScreen();
    expect(within(item).getByText(troll.username)).toBeOnTheScreen();
    expect(within(item).getByText('This comment is rude')).toBeOnTheScreen();
    expect(within(item).getByText('Harassment')).toBeOnTheScreen();
    expect(within(item).getByText('Insults everyone in the thread')).toBeOnTheScreen();
    expect(within(item).getByRole('button', { name: /^Hide the comment/ })).toBeOnTheScreen();
    expect(within(item).getByRole('button', { name: /^Dismiss/ })).toBeOnTheScreen();
    expect(within(item).queryByText(/reports$/)).toBeNull(); // one report: no count
  });

  it('shows the chapter count change and the feedback', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const count = await card('chapter_count', countRequestId);
    expect(within(count).getByText('Chapter count')).toBeOnTheScreen();
    expect(within(count).getByText('4 → 12 chapters')).toBeOnTheScreen();
    expect(within(count).getByText(reader.username)).toBeOnTheScreen();
    expect(within(count).getByRole('button', { name: /^Accept the new count/ })).toBeOnTheScreen();
    const feedback = await card('feedback', feedbackId);
    expect(within(feedback).getByText('Please add dark mode')).toBeOnTheScreen();
    expect(within(feedback).getByText('Idea')).toBeOnTheScreen();
  });

  describe('books without a chapter count', () => {
    const book = (id: string) => screen.findByTestId(`missing-count-${id}`, {}, { timeout: 8000 });
    const saved = async (id: string) => (await supabase.from('stories').select('total_sections, section_label').eq('id', id).single().throwOnError()).data;

    it('fills one in: saved for everyone, and off the list', async () => {
      await renderScreen('en', { moderation: Moderation }, '/moderation');
      const item = await book(countlessId);
      expect(within(item).getByText(`Countless ${run}`)).toBeOnTheScreen();
      expect(within(item).getByText(/Mira Vale/)).toBeOnTheScreen();
      expect(within(item).getByText('1 reader is waiting')).toBeOnTheScreen();
      expect(within(item).queryByText(reader.username)).toBeNull();
      await fireEvent.press(within(item).getByRole('button', { name: `Save the count: Countless ${run}` }));
      expect(await within(item).findByText('Enter how many there are (1 to 5000).')).toBeOnTheScreen();
      await fireEvent.changeText(within(item).getByLabelText('How many'), '21');
      await fireEvent.press(within(item).getByRole('button', { name: `Save the count: Countless ${run}` }));
      await waitFor(() => expect(screen.queryByTestId(`missing-count-${countlessId}`)).toBeNull(), { timeout: 8000 });
      expect(await saved(countlessId)).toEqual({ total_sections: 21, section_label: 'chapter' });
    });

    it('in parts or acts too', async () => {
      await renderScreen('en', { moderation: Moderation }, '/moderation');
      const item = await book(playId);
      await fireEvent.press(within(item).getByRole('button', { name: 'Acts (a play)' }));
      await fireEvent.changeText(within(item).getByLabelText('How many'), '4');
      await fireEvent.press(within(item).getByRole('button', { name: `Save the count: Countless Play ${run}` }));
      await waitFor(async () => expect(await saved(playId)).toEqual({ total_sections: 4, section_label: 'act' }), { timeout: 8000 });
    });
  });

  it('in Bulgarian', async () => {
    await renderScreen('bg', { moderation: Moderation }, '/moderation');
    const item = await card('comment_report', hideReportId);
    expect(within(item).getByText('Докладван коментар')).toBeOnTheScreen();
    expect(within(item).getByText('Тормоз')).toBeOnTheScreen();
    expect(within(item).getByRole('button', { name: /^Скрий коментара/ })).toBeOnTheScreen();
    expect(within(item).getByRole('button', { name: /^Отхвърли/ })).toBeOnTheScreen();
    expect(within(await card('chapter_count', countRequestId)).getByText('4 → 12 глави')).toBeOnTheScreen();
  });

  it('names each button after its card, so a screen reader can tell them apart', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('comment_report', hideReportId);
    expect(within(item).getByRole('button', { name: `Hide the comment: Reported comment, Moderated Book, ${troll.username}` })).toBeOnTheScreen();
    expect(within(item).getByRole('button', { name: `Dismiss: Reported comment, Moderated Book, ${troll.username}` })).toBeOnTheScreen();
  });

  it('feedback buttons are named after the feedback, not "Feedback" twice', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('feedback', feedbackId);
    expect(within(item).getByRole('button', { name: 'Done: Feedback, Idea, Please add dark mode' })).toBeOnTheScreen();
    expect(within(item).getByRole('button', { name: 'Dismiss: Feedback, Idea, Please add dark mode' })).toBeOnTheScreen();
  });

  it('long feedback names its buttons after the start of it, cut at a word', async () => {
    const longId = sql(
      `insert into public.feedback (user_id, kind, body) values ('${reader.id}', 'problem', 'The reading list will not scroll on my phone at all, whatever I try') returning id;`,
    ).split('\n')[0];
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('feedback', longId);
    expect(within(item).getByRole('button', { name: 'Done: Feedback, Problem, The reading list will not scroll on my…' })).toBeOnTheScreen();
  });

  it('a card that was dealt with leaves the list even when the list cannot be reloaded', async () => {
    const doneId = sql(
      `insert into public.feedback (user_id, kind, body) values ('${reader.id}', 'problem', 'The chapter list will not scroll on my phone at all, whatever I try') returning id;`,
    ).split('\n')[0];
    const items = (await fetchQueue()).filter((i) => i.id === doneId || i.id === feedbackId);
    expect(items).toHaveLength(2);
    // The reload after the action never comes (it failed): nothing gives the list new items.
    await renderIn('en', <ModerationQueue items={items} onResolved={() => undefined} />);
    const item = await card('feedback', doneId);
    await fireEvent.press(within(item).getByRole('button', { name: /^Done/ }));
    await waitFor(() => expect(screen.queryByTestId(`queue-feedback-${doneId}`)).toBeNull(), { timeout: 8000 });
    expect(sql(`select status from public.feedback where id = '${doneId}';`).trim()).toBe('actioned');
    expect(screen.getByTestId(`queue-feedback-${feedbackId}`)).toBeOnTheScreen(); // the others stay
  });

  it('Hide takes the report off the list and hides the comment', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('comment_report', hideReportId);
    await fireEvent.press(within(item).getByRole('button', { name: /^Hide the comment/ }));
    await waitFor(() => expect(screen.queryByTestId(`queue-comment_report-${hideReportId}`)).toBeNull(), { timeout: 8000 });
    expect(sql(`select is_hidden from public.comments where id = '${hideCommentId}';`).trim()).toBe('t');
    expect(screen.getByTestId(`queue-comment_report-${dismissReportId}`)).toBeOnTheScreen(); // the others stay
  });

  it('Dismiss takes an item off the list and leaves the comment alone', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('comment_report', dismissReportId);
    await fireEvent.press(within(item).getByRole('button', { name: /^Dismiss/ }));
    await waitFor(() => expect(screen.queryByTestId(`queue-comment_report-${dismissReportId}`)).toBeNull(), { timeout: 8000 });
    expect(sql(`select is_hidden from public.comments where id = '${dismissCommentId}';`).trim()).toBe('f');
  });

  it('Accept sets the new chapter count and the item goes', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('chapter_count', countRequestId);
    await fireEvent.press(within(item).getByRole('button', { name: /^Accept the new count/ }));
    await waitFor(() => expect(screen.queryByTestId(`queue-chapter_count-${countRequestId}`)).toBeNull(), { timeout: 8000 });
    expect(sql(`select total_sections from public.stories where id = '${storyId}';`).trim()).toBe('12');
  });

  it('a count the book cannot take is refused with its own message, and the request stays', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('chapter_count', refuseCountId);
    await fireEvent.press(within(item).getByRole('button', { name: /^Accept the new count/ }));
    expect(await within(item).findByText(/can’t take that count/, {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(within(item).queryByText(/already dealt with/)).toBeNull();
    expect(screen.getByTestId(`queue-chapter_count-${refuseCountId}`)).toBeOnTheScreen();
  });

  it('a failed action stays on the card with a reason', async () => {
    const link = `https://archiveofourown.org/works/${(parseInt(run, 36) % 1_000_000_000) + 7}`;
    const requestId = sql(
      `insert into public.removal_requests (story_url, contact, message) values ('${link}', 'author@example.test', 'Please remove my fic') returning id;`,
    ).split('\n')[0];
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    const item = await card('removal_request', requestId);
    expect(within(item).getByText('author@example.test')).toBeOnTheScreen();
    expect(within(item).getByText(link)).toBeOnTheScreen();
    await fireEvent.press(within(item).getByRole('button', { name: /^Hide the fic/ }));
    expect(await within(item).findByText(/No fic in the app matches this link/, {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.getByTestId(`queue-removal_request-${requestId}`)).toBeOnTheScreen();
  });
});

describe('as a reader who is not an admin', () => {
  beforeAll(async () => {
    await as(reader);
  });

  it('Profile has no Moderation link', async () => {
    await renderScreen('en', { profile: Profile }, '/profile');
    await screen.findByLabelText('Help us improve the app', {}, { timeout: 8000 });
    expect(screen.queryByRole('button', { name: 'Moderation' })).toBeNull();
  });

  it('the screen itself refuses', async () => {
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    expect(await screen.findByText('The moderation queue is only for the Livami team.', {}, { timeout: 8000 })).toBeOnTheScreen();
    expect(screen.queryByTestId(/^queue-/)).toBeNull();
  });
});

// Resend can refuse a mail after the database has committed (unverified domain, wrong key, quota), so
// the database logs the answers and the screen warns the moderator. Looked at through the real
// moderation_email_health; the log rows and the setting are written directly, because no mail can be
// sent from the local stack.
describe('the e-mail health banner', () => {
  const failing = /^E-mails to support@livami.app are failing/;
  const setEmail = (enabled: boolean, status: string | null) =>
    sql(`delete from public.moderation_email_log;
      update public.moderation_email_settings set enabled = ${enabled};
      ${status === null ? '' : `insert into public.moderation_email_log (request_id, kind, checked, status_code) values (1, 'report', true, ${status});`}`);

  beforeAll(async () => {
    await as(admin);
  });
  afterAll(() => {
    sql('delete from public.moderation_email_log; update public.moderation_email_settings set enabled = false;');
  });

  it('warns with the last status code when mail is failing', async () => {
    setEmail(true, '403');
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    expect(
      await screen.findByText('E-mails to support@livami.app are failing (last: 403). Check the Resend key and domain.', {}, { timeout: 8000 }),
    ).toBeOnTheScreen();
  });

  it('in Bulgarian', async () => {
    setEmail(true, '429');
    await renderScreen('bg', { moderation: Moderation }, '/moderation');
    expect(
      await screen.findByText('Имейлите до support@livami.app не се доставят (последно: 429). Провери ключа и домейна в Resend.', {}, { timeout: 8000 }),
    ).toBeOnTheScreen();
  });

  it('says so when Resend gave no answer at all', async () => {
    setEmail(true, 'null');
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    expect(
      await screen.findByText('E-mails to support@livami.app are failing (no answer from Resend). Check the Resend key and domain.', {}, { timeout: 8000 }),
    ).toBeOnTheScreen();
  });

  it('is not shown when mail is healthy', async () => {
    setEmail(true, '200');
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    await card('chapter_count', refuseCountId);
    expect(screen.queryByText(failing)).toBeNull();
  });

  it('is not shown while sending is off, whatever the log says', async () => {
    setEmail(false, '403');
    await renderScreen('en', { moderation: Moderation }, '/moderation');
    await card('chapter_count', refuseCountId);
    expect(screen.queryByText(failing)).toBeNull();
  });
});

describe('moderation_email_health', () => {
  it('refuses a reader who is not an admin', async () => {
    await as(reader);
    const { error } = await supabase.rpc('moderation_email_health');
    expect(error?.code).toBe('42501');
  });
});

// The queue is shared with every other test file running at the same time, so "nothing open" can't be
// produced in the database from here; the list is rendered with no items instead. That the database
// returns only open items is covered by supabase/tests/moderation.test.sql.
describe('an empty queue', () => {
  it.each([
    ['en', 'Nothing to moderate'],
    ['bg', 'Няма нищо за модериране'],
  ] as const)('says so in %s', async (language, text) => {
    await renderIn(language, <ModerationQueue items={[]} onResolved={() => undefined} />);
    expect(await screen.findByText(text)).toBeOnTheScreen();
    expect(screen.queryByTestId(/^queue-/)).toBeNull();
  });

  it('doesn’t say so above books that wait for a count', async () => {
    await as(admin);
    const book = { story_id: '1', title: 'Waiting', author_name: 'x', language: 'en', source: 'manual', source_id: null, publication_year: null, page_count: null, waiting: 1, asked_at: '' };
    jest.spyOn(moderation, 'fetchQueue').mockResolvedValue([]);
    const books = jest.spyOn(missingCounts, 'booksWithoutCount').mockResolvedValue([book]);
    try {
      await renderScreen('en', { moderation: Moderation }, '/moderation');
      expect(await screen.findByText('Waiting', {}, { timeout: 8000 })).toBeOnTheScreen();
      await waitFor(() => expect(screen.queryByText('Nothing to moderate')).toBeNull());
      books.mockResolvedValue([]);
      await renderScreen('en', { moderation: Moderation }, '/moderation');
      expect(await screen.findByText('Nothing to moderate', {}, { timeout: 8000 })).toBeOnTheScreen();
    } finally {
      jest.restoreAllMocks();
    }
  });
});
