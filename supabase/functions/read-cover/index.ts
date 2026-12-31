// Read a book cover from a photo or screenshot, for signed-in readers (PO, 30 Dec 2026). docs/DECISIONS.md,
// "Book from a cover photo". The image goes from the app to here and on to Claude (Anthropic's API, secret
// ANTHROPIC_API_KEY), which returns the title and author; the app then searches for the book as usual. The image is
// not stored and not logged. 20 reads a day per reader, 300 for the app (cover_read_take). verify_jwt stays on.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { allowedOrigin, cleanImage, MODEL, parseReply, PROMPT } from './cover.ts';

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

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json(503, { error: 'ANTHROPIC_API_KEY is not set' });
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set' });
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const { data: auth } = await db.auth.getUser(token);
  if (!auth.user) return json(401, { error: 'sign in first' });

  let body: { image?: unknown; media_type?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'expected JSON' });
  }
  const image = cleanImage(body);
  if (typeof image === 'string') return json(400, { error: image });

  const { data: allowed, error: limitError } = await db.rpc('cover_read_take', { p_user: auth.user.id });
  if (limitError) return json(500, { error: 'could not check the daily limit' });
  if (allowed !== 'ok') return json(429, { error: allowed });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 300,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!res) return json(502, { error: 'Claude did not answer' });
  if (!res.ok) {
    console.error('Claude read failed', res.status); // never the image or the key
    return json(502, { error: `Claude read failed (${res.status})` });
  }
  const reply = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = (reply.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  const read = parseReply(text);
  return json(200, read ? { book: read } : { book: null });
});
