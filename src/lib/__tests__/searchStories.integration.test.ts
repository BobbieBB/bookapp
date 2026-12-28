import { serviceClient } from '../../../test/service';
import { recordRequests } from '../../../test/network';
import { searchStories } from '../discover';
import { findFicMatches } from '../sameFic';
import { addToLibrary, createFic, createManualBook, setFicLock } from '../stories';
import { supabase } from '../supabase';

// Search Livami by title or author (PO, 16 Nov 2026). Real readers on local Supabase; titles and authors
// carry the run id so other tests' stories don't interfere.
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

let n = 0;
const fic = (title: string, author: string, link = true) =>
  createFic({
    ao3Link: link ? `https://archiveofourown.org/works/${(parseInt(run, 36) % 1_000_000_000) + 900 + n++}` : null,
    title,
    author,
    fandom: `Search Fandom ${run}`,
    ship: '',
    complete: true,
    chapters: 2,
    rating: 'Not Rated',
    warnings: [],
  });

let reader: User;
let other: User;
let popularId: string;
let quietId: string;
let bookId: string;
let unlinkedId: string;
let hiddenId: string;
let startsId: string;
let containsId: string;
let byAuthorId: string;
let percentId: string;

beforeAll(async () => {
  reader = await signUp('searcher');
  other = await signUp('searched');
  await as(other);
  // Two titles that both contain the text: the one more readers have comes first, though its title sorts later.
  const quiet = await fic(`Amber Wings ${run}`, 'nobody');
  quietId = quiet.id;
  const popular = await fic(`Yonder Wings ${run}`, 'somebody');
  popularId = popular.id;
  await addToLibrary(popular.id, 'currently_reading');
  bookId = (await createManualBook({ title: `Paper Wings ${run}`, author: 'A. Writer', chapters: 10, language: 'bg' })).id;
  unlinkedId = (await fic(`No Link Wings ${run}`, 'offline', false)).id;
  hiddenId = (await fic(`Hidden Wings ${run}`, 'gone')).id;
  await fic('Something else entirely', `Penname ${run}`);
  // For "paper wings <run>": the exact title, one that starts with it, one that contains it, an author match.
  startsId = (await fic(`Paper Wings ${run} Returns`, 'later')).id;
  containsId = (await fic(`Old Paper Wings ${run}`, 'earlier')).id;
  byAuthorId = (await fic('Unrelated title', `Paper Wings ${run}`)).id;
  // % and _ are plain letters here, never wildcards.
  percentId = (await fic(`100% Wings ${run}`, 'percent')).id;
  // An author's opt-out: hidden stories never show anywhere.
  await serviceClient().from('stories').update({ is_hidden: true }).eq('id', hiddenId).throwOnError();
});

afterAll(async () => {
  await supabase.auth.signOut();
});

it('finds books and fics by title, the most read first; hidden stories never show', async () => {
  await as(reader);
  const hits = await searchStories(`wings ${run}`);
  const ids = hits.map((h) => h.id);
  expect(ids).toEqual(expect.arrayContaining([popularId, quietId, bookId, unlinkedId]));
  expect(ids).not.toContain(hiddenId);
  expect(ids.indexOf(popularId)).toBeLessThan(ids.indexOf(quietId));
  const book = hits.find((h) => h.id === bookId);
  expect(book).toMatchObject({ kind: 'book', author_name: 'A. Writer', language: 'bg' });
  expect(hits.find((h) => h.id === popularId)).toMatchObject({ kind: 'fanfic', readers: 1, fandoms: [`Search Fandom ${run}`] });
});

it('the exact title first, then titles that start with the text, then ones that contain it, then authors', async () => {
  await as(reader);
  const hits = await searchStories(`paper wings ${run}`);
  expect(hits.map((h) => h.id)).toEqual([bookId, startsId, containsId, byAuthorId]);
});

it('% and _ are matched as they are, not as wildcards', async () => {
  await as(reader);
  expect((await searchStories(`% wings ${run}`)).map((h) => h.id)).toEqual([percentId]);
  expect(await searchStories(`__ wings ${run}`)).toEqual([]);
});

it('finds stories by author, case does not matter', async () => {
  await as(reader);
  const hits = await searchStories(`PENNAME ${run}`);
  expect(hits.map((h) => h.title)).toEqual(['Something else entirely']);
});

it('a locked fic: only for a reader who has it (issue #115); it is not offered in "Did you mean…?" either', async () => {
  await as(other);
  const { id } = await fic(`Locked Wings ${run}`, 'velvet_invented');
  await addToLibrary(id, 'currently_reading');
  await setFicLock(id, true);
  expect((await searchStories(`locked wings ${run}`)).map((h) => h.id)).toEqual([id]);
  await as(reader);
  expect(await searchStories(`locked wings ${run}`)).toEqual([]);
  expect(await findFicMatches(`Locked Wings ${run}`, 'velvet_invented')).toEqual({ same: null, close: [] });
});

it('fewer than 3 letters finds nothing', async () => {
  await as(reader);
  expect(await searchStories('wi')).toEqual([]);
  expect(await searchStories('   ')).toEqual([]);
});

it('only asks Livami: nothing goes to AO3 or Open Library', async () => {
  await as(reader);
  const outside = recordRequests((url) => url.includes('archiveofourown.org') || url.includes('openlibrary.org'));
  try {
    await searchStories(`wings ${run}`);
  } finally {
    outside.stop();
  }
  expect(outside.bodies).toEqual([]);
});
