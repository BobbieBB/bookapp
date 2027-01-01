// Pure helpers for read-cover (tested in src/lib/__tests__/readCover.test.ts).

export const MODEL = 'claude-haiku-5-5';
/** Base64 of a ~1000 px JPEG is well under this; anything bigger is refused before it costs anything. */
export const MAX_BASE64 = 2_000_000;
export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export function allowedOrigin(origin: string): boolean {
  return origin === 'https://livami.expo.app' || origin === 'http://localhost:8081' || /^https:\/\/livami--[a-z0-9]{1,40}\.expo\.app$/.test(origin);
}

/** The image from the request, or an error message. */
export function cleanImage(body: { image?: unknown; media_type?: unknown }): { data: string; mediaType: MediaType } | string {
  const mediaType = (body.media_type ?? 'image/jpeg') as MediaType;
  if (!MEDIA_TYPES.includes(mediaType)) return 'media_type must be image/jpeg, image/png or image/webp';
  if (typeof body.image !== 'string' || body.image.length < 100) return 'image must be base64';
  const data = body.image.replace(/^data:image\/[a-z]+;base64,/, '');
  if (data.length > MAX_BASE64) return 'image is too large';
  if (!/^[A-Za-z0-9+/=\s]+$/.test(data)) return 'image must be base64';
  return { data, mediaType };
}

export const PROMPT = `This image should be a book cover (a photo or a screenshot). Read it.
Reply with JSON only, no other text:
{"is_cover": true|false, "title": "...", "author": "...", "isbn": "..."}
- title: the book's title as printed, in its own language and script (keep Cyrillic as Cyrillic). Leave out series
  names and taglines unless they are part of the title. Normal capitalisation, not ALL CAPS.
- author: the author's name as printed, normal capitalisation. Empty string if none is visible.
- isbn: digits only if an ISBN is visible, else empty string.
- is_cover: false if this is not a book cover; then title and author are empty strings.`;

export type CoverRead = { title: string; author: string; isbn: string };

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Claude's reply → what the app needs; null when it isn't a readable cover. */
export function parseReply(text: string): CoverRead | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(m[0]);
  } catch {
    return null;
  }
  if (raw.is_cover === false) return null;
  const title = clean(raw.title, 300);
  if (!title) return null;
  const isbn = clean(raw.isbn, 20).replace(/[^0-9X]/gi, '');
  return { title, author: clean(raw.author, 200), isbn: isbn.length === 10 || isbn.length === 13 ? isbn : '' };
}
