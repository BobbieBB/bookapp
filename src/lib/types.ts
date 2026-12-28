// Shapes of the rows the app reads. They mirror supabase/migrations.
import type { MessageKey } from '../i18n/en';

export type StoryKind = 'book' | 'fanfic';
export type LibraryStatus = 'currently_reading' | 'want_to_read' | 'finished' | 'dnf' | 'on_hold';

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  reads_books: boolean;
  reads_fanfic: boolean;
  is_admin: boolean; // sees Profile > Numbers (set only in the database)
  /** The terms version this reader accepted; null for readers from before the terms (src/lib/legal.ts). */
  terms_version: string | null;
  /** Said they are 18 or over, in the dialog before an Explicit work's AO3 link or discussion. Private (my_profile()). */
  adult_confirmed: boolean;
};

export type Story = {
  id: string;
  kind: StoryKind;
  title: string;
  author_name: string;
  fandoms: string[];
  ships: string[];
  has_chapters: boolean;
  /** What a section is called: chapters, or for a book, parts or acts (a play). Missing on old rows means chapters. */
  section_label?: 'chapter' | 'part' | 'act';
  published_sections: number | null;
  total_sections: number | null;
  page_count: number | null;
  status: 'completed' | 'ongoing' | null;
  source_url: string | null;
  /** A book's cover from Open Library or Google Books; never set for fics. */
  cover_url?: string | null;
  /** A fic only for logged-in AO3 users: only readers who added it see it (docs/DECISIONS.md, "Locked fics"). */
  is_locked?: boolean;
};

export type LibraryEntry = {
  story_id: string;
  status: LibraryStatus;
  is_favourite: boolean;
  progress_section: number;
  progress_page: number | null;
  /** Listened to as an audiobook or podfic (PO, 28 Nov 2026); absent where a list doesn't load it. */
  listened?: boolean;
  /** The reader's own place for it in the library (manual order, PO, 1 Dec 2026); null until arranged. */
  position?: number | null;
  updated_at: string;
  story: Story;
};

/** The translation key of each status's name (shown on chips and rows). */
export const STATUS_KEY = {
  currently_reading: 'library.status.currently_reading',
  want_to_read: 'library.status.want_to_read',
  finished: 'library.status.finished',
  dnf: 'library.status.dnf',
  on_hold: 'library.status.on_hold',
} as const satisfies Record<LibraryStatus, MessageKey>;
