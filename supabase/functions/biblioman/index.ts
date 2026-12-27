// Bulgarian editions from Biblioman (biblioman.chitanka.info), for signed-in readers (PO, 20 Dec 2026).
// The app never talks to Biblioman itself. This function keeps to Biblioman's terms (docs/DECISIONS.md "Biblioman"):
// one shared budget of 3 requests per 10 seconds (biblioman_take_slot), answers kept for a week (biblioman_cache),
// and covers copied once to our public-covers bucket, so readers' phones never load Biblioman's server.
// verify_jwt stays on (the default), so only requests with a reader's session get in.
//
//   { q }      → { books, busy? }   search (busy: the budget was used up; try again shortly)
//   { contents } → { chapters, parts, busy? }  how an edition (Biblioman id) is divided, for a book's page
//   { preview } → { url, busy? }    an edition's cover (Biblioman id) for the confirm step, copied to our side once
//   { cover }  → { cover_url, busy? }  a Biblioman book's cover (story id), from that copy or from Biblioman, once
import { createClient } from 'npm:@supabase/supabase-js@2';

import {
  allowedOrigin,
  bibliomanId,
  coverDownloadUrl,
  bookUrl,
  cacheKey,
  cleanQuery,
  coverFileName,
  coverOf,
  editionKey,
  extensionOf,
  forApp,
  keptContents,
  keptCover,
  mapResults,
  previewFileName,
  searchUrl,
} from './biblioman.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_COVER_BYTES = 5 * 1024 * 1024;
// Biblioman asked to know who is calling; this is how they can reach us.
const HEADERS = { 'User-Agent': 'Livami/1.0 (https://livami.app; support@livami.app)', Accept: 'application/json' };

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  if (!allowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set' });
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: { q?: unknown; cover?: unknown; preview?: unknown; contents?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'expected JSON' });
  }

  const takeSlot = async () => {
    const { data, error } = await db.rpc('biblioman_take_slot');
    if (error) console.error('biblioman_take_slot failed', error.message);
    return data === true;
  };
  const get = (address: string) => fetch(address, { headers: HEADERS, signal: AbortSignal.timeout(6000) }).catch(() => null);
  const covers = db.storage.from('public-covers');

  /** The name of an edition's copied cover in our bucket, if it was copied before. */
  const copied = async (id: string): Promise<string | null> => {
    const { data } = await covers.list('', { search: `bm-${id}.` });
    return data?.find((f) => /^bm-[0-9]+\.(jpg|png|webp)$/.test(f.name) && f.name.startsWith(`bm-${id}.`))?.name ?? null;
  };

  /** This week's kept answers with an edition in them, the newest first. */
  const keptAnswers = async (id: string) => {
    const { data } = await db
      .from('biblioman_cache')
      .select('books')
      .contains('books', JSON.stringify([{ key: id }]))
      .gt('fetched_at', new Date(Date.now() - WEEK_MS).toISOString())
      .order('fetched_at', { ascending: false })
      .limit(5);
    return data;
  };

  /**
   * Copy an edition's cover from Biblioman to our bucket as bm-<id>.<ext>: one request from the shared budget when a
   * search already gave the cover's address (the usual case: the reader just searched), otherwise two.
   */
  const copyFromBiblioman = async (id: string): Promise<{ name: string | null; busy?: boolean }> => {
    let image = keptCover(await keptAnswers(id), id); // null: it has none; undefined: we don't know
    if (image === undefined) {
      if (!(await takeSlot())) return { name: null, busy: true };
      const info = await get(bookUrl(`${id}#bg`)!);
      if (!info?.ok) {
        console.error('Biblioman book answer', id, info?.status ?? 'no answer');
        return { name: null };
      }
      image = coverOf(await info.json().catch(() => null));
    }
    if (!image) {
      console.log('Biblioman book has no cover we can use', id);
      return { name: null };
    }
    if (!(await takeSlot())) return { name: null, busy: true };
    const file = await fetch(coverDownloadUrl(image), {
      headers: { 'User-Agent': HEADERS['User-Agent'], Accept: 'image/*' },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const ext = extensionOf(file?.headers.get('Content-Type') ?? null);
    if (!file?.ok || !ext) {
      console.error('Biblioman cover download', id, file?.status ?? 'no answer', file?.headers.get('Content-Type') ?? '');
      return { name: null };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) return { name: null };
    const name = previewFileName(id, ext);
    const { error } = await covers.upload(name, bytes, { contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: true });
    if (error) {
      console.error('cover upload failed', error.message);
      return { name: null };
    }
    return { name };
  };

  // How an edition is divided, for the page of a book that has no chapter count yet.
  if (body.contents !== undefined) {
    const id = bibliomanId(body.contents);
    if (!id) return json(400, { error: 'contents must be a Biblioman book id' });
    const kept = keptContents(await keptAnswers(id), id);
    if (kept) return json(200, kept);
    if (!(await takeSlot())) return json(200, { chapters: null, parts: null, busy: true });
    const info = await get(bookUrl(`${id}#bg`)!);
    if (!info?.ok) {
      console.error('Biblioman book answer', id, info?.status ?? 'no answer');
      return json(502, { error: 'Biblioman did not answer' });
    }
    const books = mapResults({ results: [await info.json().catch(() => null)].filter(Boolean) });
    await db.from('biblioman_cache').upsert({ query: editionKey(id), books, fetched_at: new Date().toISOString() });
    return json(200, keptContents([{ books }], id) ?? { chapters: null, parts: null });
  }

  // An edition's cover for the confirm step, before the book is added.
  if (body.preview !== undefined) {
    const id = bibliomanId(body.preview);
    if (!id) return json(400, { error: 'preview must be a Biblioman book id' });
    const kept = await copied(id);
    const { name, busy } = kept ? { name: kept } : await copyFromBiblioman(id);
    // busy: the budget is used up for now, so the app asks again shortly instead of showing no cover.
    return json(200, { url: name ? covers.getPublicUrl(name).data.publicUrl : null, ...(busy && { busy }) });
  }

  // Search.
  if (body.q !== undefined) {
    const q = cleanQuery(body.q);
    if (!q) return json(400, { error: 'q must be 3 to 200 characters' });
    const key = cacheKey(q);
    const { data: cached } = await db.from('biblioman_cache').select('books, fetched_at').eq('query', key).maybeSingle();
    if (cached && Date.now() - Date.parse(cached.fetched_at) < WEEK_MS) return json(200, { books: forApp(cached.books) });
    if (!(await takeSlot())) return json(200, { books: forApp(cached?.books ?? []), busy: true });

    const res = await get(searchUrl(q));
    if (!res) return json(502, { error: 'Biblioman did not answer' });
    if (!res.ok) {
      console.error('Biblioman search failed', res.status);
      return json(502, { error: `Biblioman search failed (${res.status})` });
    }
    const books = mapResults(await res.json().catch(() => null));
    await db.from('biblioman_cache').upsert({ query: key, books, fetched_at: new Date().toISOString() });
    return json(200, { books: forApp(books) });
  }

  // A cover, copied once for a book added from Biblioman.
  if (typeof body.cover === 'string' && /^[0-9a-f-]{36}$/.test(body.cover)) {
    const { data: story } = await db
      .from('stories')
      .select('id, kind, source, source_id, cover_url')
      .eq('id', body.cover)
      .maybeSingle();
    if (!story || story.kind !== 'book' || story.source !== 'biblioman') return json(404, { error: 'not a Biblioman book' });
    if (story.cover_url) return json(200, { cover_url: story.cover_url });
    const address = bookUrl(story.source_id ?? '');
    if (!address) return json(404, { error: 'not a Biblioman book' });

    const id = /^([0-9]{1,10})#bg$/.exec(story.source_id ?? '')![1];
    let source = await copied(id);
    if (!source) {
      const fetched = await copyFromBiblioman(id);
      if (fetched.busy) return json(200, { cover_url: null, busy: true });
      source = fetched.name;
    }
    if (!source) return json(200, { cover_url: null });
    const name = coverFileName(story.id, source.split('.').pop()!);
    const { error: copyError } = await covers.copy(source, name);
    if (copyError && !/exists/i.test(copyError.message)) {
      console.error('cover copy failed', copyError.message);
      return json(500, { error: 'could not keep the cover' });
    }
    const cover_url = `livami-cover:${name}`;
    // Only if nobody (an admin) set one meanwhile.
    await db.from('stories').update({ cover_url }).eq('id', story.id).is('cover_url', null);
    return json(200, { cover_url });
  }

  return json(400, { error: 'expected q, contents, preview or cover' });
});
