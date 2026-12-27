// "I don't know how many chapters" (docs/DECISIONS.md, "Books without a chapter count"): the book is added without a
// count, a row records that it is missing, and an admin fills it in by hand in Profile > Moderation.
import { supabase } from './supabase';

/** Asks the team for a book's count. The book must be in the reader's library; asking twice is asking once. */
export async function askForCount(storyId: string): Promise<void> {
  const { error } = await supabase.from('missing_chapter_counts').upsert({ story_id: storyId }, { onConflict: 'story_id,requester_id', ignoreDuplicates: true });
  if (error) throw error;
}

/** Whether this reader already asked about the book. */
export async function askedForCount(storyId: string): Promise<boolean> {
  const { data, error } = await supabase.from('missing_chapter_counts').select('story_id').eq('story_id', storyId).maybeSingle();
  if (error) throw error;
  return data !== null;
}

/** A book readers wait for a count of (admins only: books_missing_count refuses everyone else). */
export type BookWithoutCount = {
  story_id: string;
  title: string;
  author_name: string;
  language: string | null;
  source: string;
  source_id: string | null;
  publication_year: number | null;
  page_count: number | null;
  waiting: number;
  asked_at: string;
};

/** The ones most readers wait for first. */
export async function booksWithoutCount(): Promise<BookWithoutCount[]> {
  const { data, error } = await supabase.rpc('books_missing_count');
  if (error) throw error;
  return (data ?? []) as BookWithoutCount[];
}

/** A web search for the admin to open and read: nothing is fetched by the app. */
export function countSearchUrl(book: Pick<BookWithoutCount, 'title' | 'author_name' | 'language'>): string {
  const words = book.language === 'bg' ? 'съдържание глави' : 'table of contents chapters';
  return `https://www.google.com/search?${new URLSearchParams({ q: `"${book.title}" ${book.author_name} ${words}` })}`;
}
