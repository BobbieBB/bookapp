// The year in reading (docs/DECISIONS.md, "Year in reading"): what the reader finished in a year, from their
// readings (src/lib/readings.ts). Private: everything here is the reader's own data, read with their session.
import { supabase } from './supabase';

export type YearStory = {
  id: string;
  kind: 'book' | 'fanfic';
  title: string;
  author_name: string;
  cover_url: string | null;
  page_count: number | null;
  published_sections: number | null;
  total_sections: number | null;
  fandoms: string[];
};

export type YearReading = { id: string; finished_on: string | null; created_at: string; story: YearStory };

export type YearSummary = {
  year: number;
  /** Readings finished that year, in the order they were finished. */
  finished: YearReading[];
  books: number;
  fics: number;
  /** Readings that year of a story already read before. */
  rereads: number;
  /** Pages of the books whose page count we know. */
  pages: number;
  /** Chapters of the fics. */
  chapters: number;
  /** 1–12, the month with the most finished; null when nothing was finished. */
  busiestMonth: number | null;
  busiestMonthCount: number;
  topFandom: { name: string; count: number } | null;
  /** The longest book by pages. */
  longest: YearStory | null;
  /** Rated 5 stars or marked favourite, finished that year. */
  favourites: YearStory[];
  /** Readings with no finish date (not counted in any year). */
  undated: number;
  /** Years that have a dated reading, newest first. */
  years: number[];
  /** The reader's goals for the year, if they set any (each is optional). Null: they couldn't be loaded. */
  goal: ReadingGoal | null;
};

/** Optional goals for a year (reading_goals): how many books, how many fics. Null: no goal. */
export type ReadingGoal = { books: number | null; fics: number | null };

export const NO_GOAL: ReadingGoal = { books: null, fics: null };

/** Set or change a year's goals; with neither, the goal is removed. */
export async function saveReadingGoal(userId: string, year: number, goal: ReadingGoal): Promise<void> {
  if (goal.books === null && goal.fics === null) {
    await supabase.from('reading_goals').delete().eq('user_id', userId).eq('year', year).throwOnError();
    return;
  }
  await supabase
    .from('reading_goals')
    .upsert({ user_id: userId, year, books: goal.books, fics: goal.fics, updated_at: new Date().toISOString() })
    .throwOnError();
}

/** How far a goal got: the share done (0 to 1) and whether it is reached; null without a goal. */
export function goalProgress(done: number, target: number | null): { share: number; reached: boolean } | null {
  if (!target) return null;
  return { share: Math.min(1, done / target), reached: done >= target };
}

type RawReading = { id: string; finished_on: string | null; created_at: string; story: YearStory | null };

/** Everything the summary needs, in four queries. */
export async function loadYearInReading(userId: string, year: number): Promise<YearSummary> {
  const [readings, ratings, favourites, goals] = await Promise.all([
    supabase
      .from('readings')
      .select(
        'id, finished_on, created_at, story:stories(id, kind, title, author_name, cover_url, page_count, published_sections, total_sections, fandoms)',
      )
      .eq('user_id', userId)
      .throwOnError(),
    supabase.from('ratings').select('story_id, rating').eq('user_id', userId).throwOnError(),
    supabase.from('library_entries').select('story_id').eq('user_id', userId).eq('is_favourite', true).throwOnError(),
    supabase.from('reading_goals').select('books, fics').eq('user_id', userId).eq('year', year).maybeSingle(),
  ]);
  const all = ((readings.data ?? []) as unknown as RawReading[]).filter((r): r is YearReading => r.story !== null);
  const loved = new Set<string>([
    ...((ratings.data ?? []) as { story_id: string; rating: number | string }[]).filter((r) => Number(r.rating) >= 5).map((r) => r.story_id),
    ...((favourites.data ?? []) as { story_id: string }[]).map((r) => r.story_id),
  ]);
  // Not "no goal": the form would show empty, and saving it would delete the goal the reader has.
  const goal = goals.error ? null : ((goals.data as ReadingGoal | null) ?? NO_GOAL);
  return { ...summarise(all, year, loved), goal };
}

const sections = (s: YearStory) => s.published_sections ?? s.total_sections ?? 0;

export function summarise(all: YearReading[], year: number, loved: Set<string>, goal: ReadingGoal | null = NO_GOAL): YearSummary {
  const prefix = `${year}-`;
  const finished = all
    .filter((r) => r.finished_on?.startsWith(prefix))
    .sort((a, b) => (a.finished_on! < b.finished_on! ? -1 : a.finished_on! > b.finished_on! ? 1 : a.created_at < b.created_at ? -1 : 1));

  // A reread: the same story has a reading finished before this one (or an undated one recorded before it).
  const isReread = (r: YearReading) =>
    all.some(
      (o) =>
        o.id !== r.id &&
        o.story.id === r.story.id &&
        (o.finished_on ? o.finished_on < r.finished_on! || (o.finished_on === r.finished_on && o.created_at < r.created_at) : o.created_at < r.created_at),
    );

  const months = new Array<number>(12).fill(0);
  const fandoms = new Map<string, number>();
  let pages = 0;
  let chapters = 0;
  let longest: YearStory | null = null;
  const seen = new Set<string>();
  const favourites: YearStory[] = [];
  for (const r of finished) {
    months[Number(r.finished_on!.slice(5, 7)) - 1]++;
    if (r.story.kind === 'book') {
      pages += r.story.page_count ?? 0;
      if (r.story.page_count && (!longest || r.story.page_count > (longest.page_count ?? 0))) longest = r.story;
    } else {
      chapters += sections(r.story);
    }
    if (!seen.has(r.story.id)) {
      seen.add(r.story.id);
      if (r.story.kind === 'fanfic') for (const f of r.story.fandoms ?? []) fandoms.set(f, (fandoms.get(f) ?? 0) + 1);
      if (loved.has(r.story.id)) favourites.push(r.story);
    }
  }
  const busiest = Math.max(...months);
  const top = [...fandoms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const years = [...new Set(all.filter((r) => r.finished_on).map((r) => Number(r.finished_on!.slice(0, 4))))].sort((a, b) => b - a);

  return {
    year,
    finished,
    books: finished.filter((r) => r.story.kind === 'book').length,
    fics: finished.filter((r) => r.story.kind === 'fanfic').length,
    rereads: finished.filter(isReread).length,
    pages,
    chapters,
    busiestMonth: busiest > 0 ? months.indexOf(busiest) + 1 : null,
    busiestMonthCount: busiest,
    topFandom: top ? { name: top[0], count: top[1] } : null,
    longest,
    favourites,
    undated: all.filter((r) => !r.finished_on).length,
    years,
    goal,
  };
}
