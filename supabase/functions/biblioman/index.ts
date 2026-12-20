// Bulgarian editions from Biblioman (biblioman.chitanka.info), for signed-in readers (PO, 20 Dec 2026).
// The app never talks to Biblioman itself. This function keeps to Biblioman's terms (docs/DECISIONS.md "Biblioman"):
// one shared budget of 3 requests per 10 seconds (biblioman_take_slot), answers kept for a week (biblioman_cache),
// and covers copied once to our public-covers bucket, so readers' phones never load Biblioman's server.
// verify_jwt stays on (the default), so only requests with a reader's session get in.
//
//   { q }      → { books, busy? }   search (busy: the budget was used up; try again shortly)
//   { cover }  → { cover_url }      copy a Biblioman book's cover (story id) to our side, once
import { createClient } from 'npm:@supabase/supabase-js@2';

import { bookUrl, cacheKey, cleanQuery, coverFileName, coverOf, extensionOf, mapResults, searchUrl } from './biblioman.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_COVER_BYTES = 5 * 1024 * 1024;
// Biblioman asked to know who is calling; this is how they can reach us.
const HEADERS = { 'User-Agent': 'Livami/1.0 (https://livami.app; support@livami.app)', Accept: 'application/json' };

// The web version (livami.expo.app) calls this from a browser, which first asks whether it may (CORS).
const WEB_ORIGINS = new Set(['https://livami.expo.app', 'http://localhost:8081']);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  if (!WEB_ORIGINS.has(origin)) return {};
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

  let body: { q?: unknown; cover?: unknown } = {};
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

  // Search.
  if (body.q !== undefined) {
    const q = cleanQuery(body.q);
    if (!q) return json(400, { error: 'q must be 3 to 200 characters' });
    const key = cacheKey(q);
    const { data: cached } = await db.from('biblioman_cache').select('books, fetched_at').eq('query', key).maybeSingle();
    if (cached && Date.now() - Date.parse(cached.fetched_at) < WEEK_MS) return json(200, { books: cached.books });
    if (!(await takeSlot())) return json(200, { books: cached?.books ?? [], busy: true });

    const res = await get(searchUrl(q));
    if (!res) return json(502, { error: 'Biblioman did not answer' });
    if (!res.ok) {
      console.error('Biblioman search failed', res.status);
      return json(502, { error: `Biblioman search failed (${res.status})` });
    }
    const books = mapResults(await res.json().catch(() => null));
    await db.from('biblioman_cache').upsert({ query: key, books, fetched_at: new Date().toISOString() });
    return json(200, { books });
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

    if (!(await takeSlot())) return json(200, { cover_url: null, busy: true });
    const info = await get(address);
    if (!info?.ok) return json(502, { error: 'Biblioman did not answer' });
    const image = coverOf(await info.json().catch(() => null));
    if (!image) return json(200, { cover_url: null });

    if (!(await takeSlot())) return json(200, { cover_url: null, busy: true });
    const file = await fetch(image, { headers: { 'User-Agent': HEADERS['User-Agent'] }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const ext = extensionOf(file?.headers.get('Content-Type') ?? null);
    if (!file?.ok || !ext) return json(200, { cover_url: null });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) return json(200, { cover_url: null });

    const name = coverFileName(story.id, ext);
    const { error: uploadError } = await db.storage
      .from('public-covers')
      .upload(name, bytes, { contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: true });
    if (uploadError) {
      console.error('cover upload failed', uploadError.message);
      return json(500, { error: 'could not keep the cover' });
    }
    const cover_url = `livami-cover:${name}`;
    // Only if nobody (an admin) set one meanwhile.
    await db.from('stories').update({ cover_url }).eq('id', story.id).is('cover_url', null);
    return json(200, { cover_url });
  }

  return json(400, { error: 'expected q or cover' });
});
