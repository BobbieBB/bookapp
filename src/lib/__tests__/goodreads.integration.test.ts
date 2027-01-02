import { importGoodreads, type GoodreadsBook } from '../goodreads';
import type { BookResult } from '../sources';
import { addToLibrary, createManualBook } from '../stories';
import { supabase } from '../supabase';

// Import from Goodreads into a real reader's library on local Supabase. Search is faked (no network), with
// invented books only.
const password = 'test-password-1234';
const run = Date.now().toString(36);

let me: string;

beforeAll(async () => {
  const email = `importer-${run}@example.test`;
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('could not sign up');
  me = data.user.id;
  await supabase.from('profiles').insert({ id: me, username: `importer_${run}` }).throwOnError();
});

const result = (title: string, author: string): BookResult => ({
  key: `/works/OL${run}${title.length}W`,
  source: 'open_library',
  title,
  author,
  year: 2020,
  pages: 300,
  coverUrl: null,
});

it('adds matched books with their status and stars, skips ones already there, lists the rest', async () => {
  const lantern: GoodreadsBook = { title: `Lantern ${run}`, author: 'Mira Vale', isbn: null, shelf: 'read', rating: 4, read: { on: '2024-03-15', times: 2 } };
  const wings: GoodreadsBook = { title: `Wings of Paper ${run}`, author: 'Ivo Stern', isbn: null, shelf: 'to-read', rating: null };
  const missing: GoodreadsBook = { title: `Nowhere ${run}`, author: 'No One', isbn: null, shelf: 'read', rating: 5 };
  const search = async (q: string) =>
    q.startsWith('Lantern') ? [result(lantern.title, 'Mira Vale')] : q.startsWith('Wings') ? [result(wings.title, 'Ivo Stern')] : [];
  const progress: number[] = [];

  const first = await importGoodreads(me, [lantern, wings, missing], { search, pauseMs: 0, onProgress: (done) => progress.push(done) });
  expect(first.added).toEqual([lantern, wings]);
  expect(first.notFound).toEqual([missing]);
  expect(first.failed).toEqual([]);
  expect(progress).toEqual([1, 2, 3]);

  const { data: entries } = await supabase
    .from('library_entries')
    .select('status, stories(title, total_sections)')
    .eq('user_id', me)
    .throwOnError();
  expect(entries).toHaveLength(2);
  expect(entries).toEqual(
    expect.arrayContaining([
      { status: 'want_to_read', stories: { title: wings.title, total_sections: null } },
      { status: 'finished', stories: { title: lantern.title, total_sections: null } },
    ]),
  );
  const { data: ratings } = await supabase.from('ratings').select('rating').eq('user_id', me).throwOnError();
  expect(ratings?.map((r) => Number(r.rating))).toEqual([4]);
  // Read twice, last on 15 March 2024 (Goodreads's "Date Read"): one dated reading, one not.
  const { data: readings } = await supabase.from('readings').select('finished_on').eq('user_id', me).throwOnError();
  expect(readings?.map((r) => r.finished_on).sort()).toEqual(['2024-03-15', null]);

  // Again: nothing doubles.
  const again = await importGoodreads(me, [lantern], { search, pauseMs: 0 });
  expect(again.already).toEqual([lantern]);
  expect(again.added).toEqual([]);
});

it('stops when asked, keeping what is done', async () => {
  let n = 0;
  const r = await importGoodreads(
    me,
    [1, 2, 3].map((i) => ({ title: `Stop ${i} ${run}`, author: 'A. B', isbn: null, shelf: 'to-read' as const, rating: null })),
    { search: async () => [], pauseMs: 0, shouldStop: () => n++ >= 1 },
  );
  expect(r.notFound).toHaveLength(1);
});

it('does not double a book added by hand: joins the one on Livami, with its chapters', async () => {
  // On Livami already, added by hand with its chapter count (series in the title, like Goodreads writes it).
  const handmade = await createManualBook({ title: `Quiet Harbour ${run}`, author: 'Tess Lorn', chapters: 24, language: 'en' });
  const mineByHand = await createManualBook({ title: `Glass Orchard ${run}`, author: 'Pia Rook', chapters: 12, language: 'en' });
  await addToLibrary(mineByHand.id, 'currently_reading');

  const harbour: GoodreadsBook = { title: `Quiet Harbour ${run}`, author: 'Tess Lorn', isbn: null, shelf: 'read', rating: null };
  const orchard: GoodreadsBook = { title: `Glass Orchard ${run}`, author: 'P. Rook', isbn: null, shelf: 'read', rating: null };
  const searched: string[] = [];
  const search = async (q: string) => {
    searched.push(q);
    return q.startsWith('Quiet') ? [result(harbour.title, 'Tess Lorn')] : [];
  };

  const r = await importGoodreads(me, [harbour, orchard], { search, pauseMs: 0 });
  expect(r.added).toEqual([harbour]);
  expect(r.already).toEqual([orchard]); // in my library already: not even searched for
  expect(searched.some((q) => q.startsWith('Glass'))).toBe(false);

  const { data } = await supabase
    .from('library_entries')
    .select('story_id, stories(total_sections)')
    .eq('user_id', me)
    .eq('story_id', handmade.id)
    .throwOnError();
  expect(data).toEqual([{ story_id: handmade.id, stories: { total_sections: 24 } }]);
  const { count } = await supabase.from('stories').select('id', { count: 'exact', head: true }).ilike('title', `Quiet Harbour ${run}%`);
  expect(count).toBe(1);
});

it('never runs two imports at once, and a book twice in one file is added once', async () => {
  const twice: GoodreadsBook = { title: `Twice Told ${run}`, author: 'Rae Moss', isbn: null, shelf: 'read', rating: null };
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  const search = async () => {
    await gate;
    return [result(twice.title, 'Rae Moss')];
  };
  const first = importGoodreads(me, [twice, { ...twice }], { search, pauseMs: 0 });
  await expect(importGoodreads(me, [twice], { search, pauseMs: 0 })).rejects.toThrow('already running');
  release();
  const done = await first;
  expect(done.added).toHaveLength(1);
  expect(done.already).toHaveLength(1);
});
