// Add a book from a photo or screenshot of its cover (docs/DECISIONS.md, "Book from a cover photo"). The reader picks
// an image; it is made small here, read by the read-cover function (Claude), and the title and author go into the
// usual book search. The same image can become the reader's own cover if the book has none.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from './supabase';

const READ_WIDTH = 1000; // enough to read a title, small enough to send quickly
const COVER_WIDTH = 1200; // as for any custom cover
const MAX_COVER_BYTES = 5 * 1024 * 1024;

export type CoverPhoto = { readBase64: string; coverBytes: ArrayBuffer | null };
export type CoverRead = { title: string; author: string; isbn: string };
export type ReadCoverError = 'denied' | 'reader_limit' | 'app_limit' | 'failed';

function decodeBase64(data: string): ArrayBuffer {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function jpeg(uri: string, width: number, compress: number): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
  if (!saved.base64) throw new Error('The resized image has no data.');
  return saved.base64;
}

/** Choose a photo or screenshot. Null when the reader cancels; 'denied' without photo access. */
export async function pickCoverPhoto(): Promise<CoverPhoto | null | 'denied'> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return 'denied';
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 1 });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const readBase64 = await jpeg(asset.uri, Math.min(READ_WIDTH, asset.width || READ_WIDTH), 0.7);
  // The cover copy is best effort: without it the book is simply added without the reader's own cover.
  const coverBase64 = await jpeg(asset.uri, Math.min(COVER_WIDTH, asset.width || COVER_WIDTH), 0.8).catch(() => null);
  const coverBytes = coverBase64 ? decodeBase64(coverBase64) : null;
  return { readBase64, coverBytes: coverBytes && coverBytes.byteLength <= MAX_COVER_BYTES ? coverBytes : null };
}

/** Title and author from the cover; null when it isn't a readable book cover. */
export async function readCover(photo: CoverPhoto): Promise<CoverRead | null> {
  const { data, error } = await supabase.functions.invoke<{ book: CoverRead | null }>('read-cover', {
    body: { image: photo.readBase64, media_type: 'image/jpeg' },
  });
  if (error) {
    const response = (error as { context?: { status?: number; json?: () => Promise<{ error?: string }> } }).context;
    if (response?.status === 429) {
      const body = await response.json?.().catch(() => ({}) as { error?: string });
      throw new ReadCoverFailure(body?.error === 'app_limit' ? 'app_limit' : 'reader_limit');
    }
    throw new ReadCoverFailure('failed');
  }
  return data?.book ?? null;
}

export class ReadCoverFailure extends Error {
  constructor(public reason: ReadCoverError) {
    super(reason);
  }
}

/** What to search for: the ISBN when one was read, else title and author. */
export function searchTextOf(read: CoverRead): string {
  return read.isbn || [read.title, read.author].filter(Boolean).join(' ');
}
