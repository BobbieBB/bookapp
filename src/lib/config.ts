import app from '../../app.json';

// Public connection settings for Supabase.
// The publishable key is meant to ship inside the app: what each user can see is
// decided by the Row Level Security rules in supabase/migrations, not by this key.
// NEVER put the secret / service_role key or the database password in the app.
//
// To point the app at another project, create a .env file with
// EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY (see .env.example).

export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://dfgqkyyelttwflupoyun.supabase.co';

export const SUPABASE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_1p5aIfgobmFhCK4j9AZu_Q_5YRjPlt-';

export const APP_NAME = 'Livami'; // see docs/DECISIONS.md, "Name"
export const APP_VERSION = app.expo.version;
export const PROJECT_URL = 'https://github.com/BobbieBB/bookapp';

/** Open Library's base URL; tests point it at a local stand-in so they never call the real API. */
export const openLibraryUrl = () => process.env.EXPO_PUBLIC_OPEN_LIBRARY_URL ?? 'https://openlibrary.org';

/** Google Books search (through our google-books Edge Function); tests turn it off with 'off'. */
export const googleBooksEnabled = () => process.env.EXPO_PUBLIC_GOOGLE_BOOKS !== 'off';
/** Biblioman's Bulgarian editions, through our biblioman Edge Function (off in tests: no Edge Functions there). */
export const bibliomanEnabled = () => process.env.EXPO_PUBLIC_BIBLIOMAN !== 'off';
