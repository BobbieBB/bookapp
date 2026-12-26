// The reading journal (docs/DECISIONS.md, "Reading journal"): a reader's own notes and quotes about a story, each
// tied to a chapter or to the whole story. Private to their author (the database's journal_entries policies).
import { supabase } from './supabase';

export type JournalKind = 'note' | 'quote';

export type JournalEntry = {
  id: string;
  story_id: string;
  /** The chapter (or part, act); null = the story as a whole. */
  section: number | null;
  kind: JournalKind;
  body: string;
  /** Where a quote is ("p. 214"); optional. */
  page: string | null;
  created_at: string;
};

export type JournalDraft = { section: number | null; kind: JournalKind; body: string; page: string | null };

const COLUMNS = 'id, story_id, section, kind, body, page, created_at';

export const JOURNAL_MAX = 2000;

export async function listJournal(storyId: string): Promise<JournalEntry[]> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select(COLUMNS)
    .eq('story_id', storyId)
    .order('section', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as JournalEntry[];
}

export async function addJournalEntry(storyId: string, draft: JournalDraft): Promise<JournalEntry> {
  const { data, error } = await supabase
    .from('journal_entries')
    .insert({ story_id: storyId, ...clean(draft) })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return data as JournalEntry;
}

export async function updateJournalEntry(id: string, draft: JournalDraft): Promise<void> {
  const { error } = await supabase.from('journal_entries').update(clean(draft)).eq('id', id);
  if (error) throw error;
}

export async function deleteJournalEntry(id: string): Promise<void> {
  const { error } = await supabase.from('journal_entries').delete().eq('id', id);
  if (error) throw error;
}

function clean(d: JournalDraft): JournalDraft {
  const page = d.kind === 'quote' ? d.page?.trim() || null : null;
  return { section: d.section, kind: d.kind, body: d.body.trim(), page };
}

/**
 * Entries grouped for the story page: chapter by chapter in reading order, then the whole-story ones last (they are
 * usually written at the end). Within a group, oldest first.
 */
export function groupJournal(entries: JournalEntry[]): { section: number | null; entries: JournalEntry[] }[] {
  const groups = new Map<number | null, JournalEntry[]>();
  for (const e of entries) groups.set(e.section, [...(groups.get(e.section) ?? []), e]);
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a - b))
    .map(([section, list]) => ({ section, entries: list }));
}
