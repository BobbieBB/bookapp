// The PO's weekly numbers (docs/DECISIONS.md, "Analytics"), for admins only: admin_numbers refuses
// everyone else. Counted from analytics events alone, so readers who opted out are never in them.
import { supabase } from './supabase';

export type WeekNumbers = {
  week: string; // the Monday the week starts on (UTC), YYYY-MM-DD
  active: number;
  signed_up: number;
  returned_week1: number | null; // null until every reader who signed up that week has had days 7 to 13
  discussion_readers: number;
  added_search: number;
  added_manual: number;
  added_ao3: number;
  added_bg: number;
  added_en: number;
  added_unknown: number;
};

/** The last `weeks` weeks, oldest first; the last row is the current week. */
export async function fetchNumbers(weeks: number): Promise<WeekNumbers[]> {
  const { data, error } = await supabase.rpc('admin_numbers', { p_weeks: weeks });
  if (error) throw error;
  return (data ?? []) as WeekNumbers[];
}

/** What a moderator sees about a story before hiding or deleting it (admin_story_facts refuses everyone else). */
export type StoryFacts = {
  added_by: string | null;
  added_by_me: boolean;
  added_at: string;
  readers: number;
  other_readers: number;
  comments: number;
  reviews: number;
  /** Nobody else reads it and nothing was written about it: it can be deleted for good. */
  can_delete: boolean;
};

export async function storyFacts(storyId: string): Promise<StoryFacts> {
  const { data, error } = await supabase.rpc('admin_story_facts', { p_story: storyId });
  if (error) throw error;
  return (data as StoryFacts[])[0];
}

/** Delete a story for good; the database refuses when others read it or wrote about it. */
export async function deleteStory(storyId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_story', { p_story: storyId });
  if (error) throw error;
}

/** A moderator's decision about a fic's lock: locked, visible, or null to go back to what readers marked. */
export async function decideFicLock(storyId: string, locked: boolean | null): Promise<void> {
  const { error } = await supabase.rpc('admin_set_fic_lock', { p_story: storyId, p_locked: locked });
  if (error) throw error;
}

/** Hide a story from everyone but its readers' own libraries, or show it again. */
export async function setStoryHidden(storyId: string, hidden: boolean): Promise<void> {
  const { error } = await supabase.from('stories').update({ is_hidden: hidden }).eq('id', storyId);
  if (error) throw error;
}
