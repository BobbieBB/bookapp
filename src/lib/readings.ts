// Readings (docs/DECISIONS.md, "Readings: dates and rereads"): each time a reader finished a story, with when they
// started and finished. The database records one when a library entry becomes Finished (readings table); the
// reader can change its dates, add a reread or delete one. Private to the reader.
import { supabase } from './supabase';

export type Reading = {
  id: string;
  story_id: string;
  /** YYYY-MM-DD, or null when not known. */
  started_on: string | null;
  finished_on: string | null;
  created_at: string;
};

export type ReadingDates = { started_on: string | null; finished_on: string | null };

const COLUMNS = 'id, story_id, started_on, finished_on, created_at';

/** Oldest first: the first reading, then the rereads. Undated ones keep the order they were recorded in. */
export async function listReadings(storyId: string): Promise<Reading[]> {
  const { data, error } = await supabase.from('readings').select(COLUMNS).eq('story_id', storyId).order('created_at');
  if (error) throw error;
  return sortReadings((data ?? []) as Reading[]);
}

export function sortReadings(list: Reading[]): Reading[] {
  const key = (r: Reading) => r.finished_on ?? r.started_on;
  return [...list].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka && kb && ka !== kb) return ka < kb ? -1 : 1;
    return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
  });
}

export async function addReading(storyId: string, dates: ReadingDates): Promise<void> {
  const { error } = await supabase.from('readings').insert({ story_id: storyId, ...dates });
  if (error) throw error;
}

export async function updateReading(id: string, dates: ReadingDates): Promise<void> {
  const { error } = await supabase.from('readings').update(dates).eq('id', id);
  if (error) throw error;
}

export async function deleteReading(id: string): Promise<void> {
  const { error } = await supabase.from('readings').delete().eq('id', id);
  if (error) throw error;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Today on the reader's phone, YYYY-MM-DD. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "14.12.2026" for a YYYY-MM-DD day: how it is shown in a date field. */
export function dayToField(day: string | null): string {
  if (!day) return '';
  const [y, m, d] = day.split('-');
  return `${Number(d)}.${Number(m)}.${y}`;
}

/**
 * A day typed by the reader: "14.12.2026", "14/12/2026", "14-12-2026" (day first, as in Bulgaria and most of
 * Europe) or "2026-12-14". Returns YYYY-MM-DD, '' for an empty field, or null when it isn't a real day, is before
 * 1900 or is after today.
 */
export function parseDay(text: string, now = new Date()): string | null | '' {
  const s = text.trim();
  if (s === '') return '';
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  const day = `${y}-${pad(m)}-${pad(d)}`;
  if (y < 1900 || day > today(now)) return null;
  return day;
}
