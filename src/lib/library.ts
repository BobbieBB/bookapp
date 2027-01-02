import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import type { MessageKey } from '../i18n/en';
import type { Params } from '../i18n';
import { FINISHED, FINISHED_OF, sectionLabel } from './sections';
import { supabase } from './supabase';
import type { LibraryEntry, LibraryStatus } from './types';

const SELECT = `
  story_id, status, is_favourite, progress_section, progress_page, listened, position, updated_at,
  story:stories!inner (
    id, kind, title, author_name, fandoms, ships, has_chapters, section_label,
    published_sections, total_sections, page_count, status, source_url, cover_url
  )
`;

/** The signed-in user's own library, reloaded whenever the screen comes into focus. */
export function useMyLibrary(userId: string | undefined, status?: LibraryStatus) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  // What went wrong, for the screen to say in words: never the raw error.
  const [error, setError] = useState<'load' | 'order' | null>(null);

  const load = useCallback(async () => {
    if (!userId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    // Filter by user anyway: the read policy returns only the signed-in reader's own entries (library
    // entries are always private), so another reader's id yields nothing.
    // `!inner` drops entries whose story is hidden (author opt-out): the story row is
    // invisible to us then, and the entry would arrive with `story: null`.
    let query = supabase.from('library_entries').select(SELECT).eq('user_id', userId);
    if (status) query = query.eq('status', status);
    const { data, error } = await query.order('updated_at', { ascending: false });
    if (error) {
      setError('load'); // what is already on screen stays: a lost connection is not an empty library
    } else {
      setError((was) => (was === 'load' ? null : was)); // an order that wasn't saved is still worth saying
      const rows = (data as unknown as LibraryEntry[] | null) ?? [];
      setEntries(rows.filter((e) => e.story)); // belt and braces
    }
    setLoading(false);
  }, [userId, status]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /**
   * Saves the reader's own order (docs/DECISIONS.md, "Library: manual order"): storyIds from top to bottom.
   * Shown at once; the server copy follows. On failure the list is reloaded so it shows what was saved.
   */
  const saveOrder = useCallback(
    async (storyIds: string[]) => {
      setError(null);
      const place = new Map(storyIds.map((id, i) => [id, i + 1]));
      setEntries((now) => now.map((e) => (place.has(e.story_id) ? { ...e, position: place.get(e.story_id) } : e)));
      const { error } = await supabase.rpc('set_library_order', { p_story_ids: storyIds });
      if (error) {
        setError('order');
        load();
      }
    },
    [load],
  );

  return { entries, loading, error, reload: load, saveOrder };
}

/**
 * The reader's own order: never-arranged entries (new ones) first, newest first, then the arranged ones top to
 * bottom. Expects entries newest first, as useMyLibrary loads them; the sort is stable, so ties keep that order.
 */
export function inMyOrder<E extends { position?: number | null }>(entries: E[]): E[] {
  return [...entries].sort((a, b) => {
    if (a.position == null || b.position == null) return (a.position == null ? 0 : 1) - (b.position == null ? 0 : 1);
    return a.position - b.position;
  });
}

/** The list with the item at `from` taken out and put back at `to`; the same list if nothing moves. */
export function movedTo<E>(list: E[], from: number, to: number): E[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** The list with the item at `from` moved one place up (-1) or down (+1); unchanged at either end. */
export function moved<E>(list: E[], from: number, step: -1 | 1): E[] {
  return movedTo(list, from, from + step);
}

/**
 * Where a dragged row lands (drag and drop, PO, 1 Dec 2026): its place among the others, counted by how many of
 * their middles its own middle has passed. rows are the rows' tops and heights, top to bottom; dy is how far the
 * finger has moved it.
 */
export function dropIndex(rows: { y: number; h: number }[], from: number, dy: number): number {
  const centre = rows[from].y + rows[from].h / 2 + dy;
  return rows.filter((r, i) => i !== from && r.y + r.h / 2 < centre).length;
}

export function sectionTotal(entry: LibraryEntry) {
  const s = entry.story;
  if (!s.has_chapters && s.page_count) return Math.ceil(s.page_count / 25);
  return s.published_sections ?? s.total_sections ?? null;
}

/** Text for `key` in the UI language, as returned by `useT()`. */
export type Translate = (key: MessageKey, params?: Params) => string;

type StatusStory = Pick<LibraryEntry['story'], 'kind' | 'status'>;

/**
 * The word for a library status. On a WIP fic, "Finished" reads "Caught up": you've read every
 * chapter published so far, not the end of the story (PO, phone test 20 Oct 2026).
 */
export function statusKey(status: LibraryStatus, story: StatusStory): MessageKey {
  if (status === 'finished' && story.kind === 'fanfic' && story.status === 'ongoing') return 'library.status.caughtUp';
  return `library.status.${status}`;
}

export function progressLine(entry: LibraryEntry, t: Translate) {
  const total = sectionTotal(entry);
  const n = entry.progress_section;
  if (entry.status === 'finished' && entry.story.kind === 'fanfic' && entry.story.status === 'ongoing' && total) {
    // A new chapter is out: no longer caught up, so just say how far (the Home hint names the new one).
    if (entry.story.published_sections && entry.story.published_sections > n) return t('library.chaptersOf', { n, total });
    return t('library.caughtUpOf', { n: Math.min(n, total), total });
  }
  if (entry.status === 'finished') return t('library.status.finished');
  if (n === 0) return t('library.notStarted');
  const label = sectionLabel(entry.story);
  return total ? t(FINISHED_OF[label], { n, total }) : t(FINISHED[label], { n });
}
