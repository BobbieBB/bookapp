# Livami

A social reading companion for **books and fanfiction**. Readers track what they read and talk
about it **chapter by chapter, without spoilers**: you can only enter a chapter's discussion once you
have finished that chapter, and **The Epilogue** (the whole-story room) opens only when you finish
the whole story.

> **Every fic is a gift. Cherish it. Protect it.**
> We never host, scrape or sell fanfiction. We keep a link to AO3 and send readers back there to
> leave kudos and comments. Authors are welcome here, and can ask for their work to be removed at
> any time.

## Status

MVP v1 is merged into `main` (PRs #1–#13, 16–19 Oct 2026). In the app:
- **Basics:** sign up, onboarding and the English/Bulgarian UI. Profile → Appearance: Auto, Light, Dark or Calm (a beige look without pink or green), remembered per device.
- **Stories:** adding books (Open Library) and fics (AO3 link), and the story page with reading
  progress and WIP chapters.
- **Discussions:** chapter discussions and The Epilogue with replies, reactions and live updates.
- **After reading:** "You finished it!", book ratings and reviews.
- **Home and Discover:** Home with replies and @mentions, notifications, and Discover by fandom.
- **Safety:** report, block, feedback, "Authors are welcome" and deleting your account. Admins get a Moderation screen (Profile) for reports, author removal requests, feedback and "Wrong chapter count?" requests from readers.
- **Extras:** private custom covers, push notifications and first-party analytics.

Before launch:
- **Hosted database:** apply the migrations to the hosted Supabase in order (everything up to
  the newest file in `supabase/migrations`).
  Apply `20261114000400_suspend.sql` before shipping a build with suspensions: the app calls
  `my_suspension()` and reads `subject_id` from `moderation_queue()`, which older databases don't have.
- **18+ dialog (deploy order):** apply migration `20261115000100_adult_confirmed.sql` before shipping a
  build with the "Explicit content" dialog: the app reads `profiles.adult_confirmed` through `my_profile()`,
  calls `confirm_adult()` and reads `adult_only` from `story_rooms`.
- **Push setup:** create the EAS project and push credentials, then switch on `push_settings.enabled`
  (see PR #13). The push migration turns on `pg_net` and `pg_cron` itself; check that the
  `send-held-pushes` job shows up under Integrations → Cron.
- **Cover sweep:** deploy the function with `supabase functions deploy sweep-covers` (its JWT check is
  off in `supabase/config.toml`; pg_cron sends a shared secret instead). Pick one random secret and
  store it twice: `supabase secrets set COVER_SWEEP_SECRET=<secret>`, and in the SQL Editor
  `select vault.create_secret('<secret>', 'cover_sweep_secret');`. If the two differ, the nightly sweep
  gets a 401. Then switch it on: `update cover_sweep_settings set url =
  'https://<project>.supabase.co/functions/v1/sweep-covers', enabled = true where id;` (its one row's
  key is `true`).
- **Biblioman (Bulgarian editions):** apply `20261218000000_biblioman.sql`, then deploy the function with
  `supabase functions deploy biblioman`. It needs no secret of its own (Supabase gives every function its URL and
  service key) and keeps to Biblioman's terms itself (docs/DECISIONS.md, "Biblioman").
- **Admin:** make the PO an admin, which Profile → Numbers needs: `update public.profiles set
  is_admin = true where id = (select id from auth.users where email = '<PO e-mail>');`.
- **Moderation e-mail:** create a Resend account, verify the `livami.app` domain (the DNS records Resend
  shows), store the API key in Vault with `select vault.create_secret('<key>', 'resend_api_key');`, then
  `update moderation_email_settings set enabled = true where id;`. Check that the `moderation-digest` job
  shows up under Integrations → Cron.
- **Password reset e-mail:** in the Supabase dashboard (Auth → Email templates → Reset password), use the
  subject from `[auth.email.template.recovery]` in `supabase/config.toml` and paste the body of
  `supabase/templates/recovery.html`. It must show the code (`{{ .Token }}`): the app asks
  for the code and has no link handling.
- **E-mail sending:** set custom SMTP under Auth → SMTP settings (the Resend account works); Supabase's own
  mailer only sends to the team's addresses. Then set the hosted e-mail rate limit (Auth → Rate limits); the
  `email_sent` value in `supabase/config.toml` is for the local stack only.
- **Copy:** a native read of the Bulgarian copy.
- **The website (livami.app):** `site/` is published by `.github/workflows/pages.yml` on every change to
  `site/` on main (GitHub Pages: Settings → Pages → Source "GitHub Actions", custom domain `livami.app`,
  Enforce HTTPS). DNS at Porkbun: four `A` records on the root to GitHub Pages and a `www` CNAME to
  `bobbiebb.github.io`. The terms and privacy pages say "being prepared" until the final texts are in.
- **Terms and privacy:** publish the texts at `TERMS_URL` and `PRIVACY_URL` (`src/lib/legal.ts`), set
  `MIN_AGE` (the PO's call; 16 is a dev default) and bump `TERMS_VERSION` whenever the text changes, so
  every reader accepts the new version. Apply the terms migration (`20261103000000_terms_acceptance.sql`)
  to the hosted database **before** shipping an app build that includes it: the app reads
  `profiles.terms_version` at sign-in, and without the column that read fails for every reader.
  **Before the first `TERMS_VERSION` bump past a published build**, add a minimum-supported-build
  (force-upgrade) check: older builds meet a profile on a newer version, cannot write their own older one
  (the database refuses the downgrade) and loop on the terms gate (docs/DECISIONS.md, "Terms changes take
  effect on a date"). The effective-date check is phone-side UX only; the acceptance record is the proof.
- **Analytics consent:** apply `20261114000500_analytics_consent.sql` to the hosted database **before**
  shipping an app build that includes it. The new build reads `analytics_consents`; without the table its
  "Help us improve the app" switch shows an error and nothing is recorded. Older builds keep working, but
  record nothing once the migration is in (their switch shows an error: the opt-out table is gone).
- **Store release (drafts, PO to decide):** `docs/STORE_LISTING.md` has the App Store and Google Play
  listing in English and Bulgarian; `app.json` has the bundle id / package `app.livami` (confirmed by the PO, 5 Nov 2026) and the
  `livami` scheme; `eas.json` has the development, preview and production builds. Still needed from a
  person:
  - Apple Developer and Google Play Console accounts.
  - The EAS project (`eas init` adds its `projectId` to `app.json`; pushes need it) and
    `npx expo install expo-dev-client` for the development build.
  - `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` as EAS environment variables for each
    environment (`eas env:create`); no values go in `eas.json` or Git.
  - The splash image and the Play feature graphic (1024 × 500). The app icon and the Android adaptive
    icon are in `assets/` (#46).
  - The final privacy policy and terms at livami.app/privacy and /terms (Bulgarian and English drafts in
    `docs/legal`, waiting for the lawyer).
- **Android test build for friends:** `eas build -p android --profile preview` makes an APK (no Play
  account needed); the build page gives a link and a QR code to install it. Pushes need Firebase (FCM)
  credentials, which are not set up yet, so the app says notifications don't work in that version.
- **Profile privacy:** apply `20261114000000_profile_privacy.sql` to the hosted database **together with**
  shipping an app build that includes it. The new build loads the signed-in profile through `my_profile()`,
  which older databases do not have; older builds read `is_admin` and `terms_version` from the table, which
  the migration no longer grants, so their sign-in fails once it is in. Before launch, with no readers on
  older builds, apply it first and ship the build right after.
- **Discover's "Complete only" filter:** apply `20261106000000_discover_complete_only.sql` to the hosted database
  **before** shipping an app build that includes the filter. Readers with the filter off keep working without it,
  but with the filter on, Discover's list fails to load until the migration is in.
- **Ship search:** apply `20261117000300_ship_search.sql` **before** shipping a build with "Search fandoms and ships": the
  new build calls `search_ships()`, `fics_with_ship()` and `ship_for_nickname()`.
- **"[Fic] is complete" notice:** apply `20261117000100_story_completed_type.sql` and `20261117000200_story_completed_notice.sql`
  in order. Older builds never show the new notice (they skip kinds they don't know), so the order with a build doesn't matter.
- **Search by title or author (Discover):** apply `20261117000000_search_stories.sql` to the hosted database **before**
  shipping an app build that includes the search field: the app calls `search_stories()`, and the field shows an error
  until the migration is in. Older builds don't call it.
- **Discover for books:** apply `20261118000000_books_being_read.sql` **before** shipping a build with "Books | Fanfiction":
  the new build calls `books_being_read()`, and the Books list shows an error until the migration is in.
- **Locked fics:** apply `20261231200200_locked_fics.sql` **before** shipping a build that asks "Is this fic only for logged-in
  AO3 users?": the new build reads `is_locked`, so the library and story pages fail until it is in. Older builds keep
  working, except that adding a locked fic someone else already added shows an error.
- **Books without a chapter count:** apply `20261231200100_missing_chapter_counts.sql` **before** shipping a build with
  "I don't know how many": until it is in, nothing is recorded and Moderation can't load the list.
- **Parts on a book's page:** apply `20261231200000_book_parts_count.sql` **before** shipping a build that suggests "5 parts"
  there: saving parts fails until it is in. Chapters, and older builds, work either way.
- **Moderation notices:** apply `20261114000300_moderation_notices.sql` to the hosted database **before** shipping an app
  build that includes them: the app reads notifications through the new `my_notifications_v2`,
  which fails until the migration is in. Older builds keep calling `my_notifications`, which never returns the new kinds.

Planning lives on the Trello board *Book club app*.

## Stack

| Part | Choice | Why |
|---|---|---|
| Mobile app | Expo (React Native, TypeScript) | One codebase for iOS and Android |
| Backend | Supabase (Postgres, Auth, Realtime, Storage) | Spoiler rules enforced in the database with Row Level Security |
| Book data | Open Library (+ Google Books where allowed) | Free, user-initiated lookups, cached |
| Fanfic data | Manual add with a required AO3 link | No scraping; no fic text stored |

## Repository layout

```
app/                  Screens (Expo Router: one file = one screen)
  (tabs)/             Home, Library, Profile
  sign-in.tsx         Sign up / sign in
  reset-password.tsx  Forgot password: a code by e-mail, then a new password
  onboarding.tsx      Username and what you read
src/
  lib/                Supabase client, auth, data helpers, types
  components/         Shared UI
  theme.ts            Colours and spacing (prototype palette)
supabase/
  migrations/         SQL migrations (schema, functions, RLS policies)
  templates/          Auth e-mails (the password reset code)
  tests/              SQL tests for spoiler rules and privacy
  functions/          Edge Functions (sweep-covers: the daily orphan cover sweep; google-books and biblioman: book search)
test/                 Jest environment and helpers for the app tests
docs/
  DECISIONS.md        Product decisions and the reasoning behind them
  DATA_MODEL.md       Tables, spoiler logic and privacy rules explained
```

## Running the app

You need Node.js 22.13 or newer (an even-numbered release: 22, 24 or 26) on your computer and the **Expo Go** app for Expo SDK 58 on your phone (App Store / Google Play). The app runs on Expo SDK 58 (React Native 0.88).

```bash
git clone https://github.com/BobbieBB/bookapp.git
cd bookapp
npm install
npx expo install --fix     # aligns package versions with the installed Expo SDK
npx expo install expo-font @expo-google-fonts/unbounded @expo-google-fonts/sofia-sans @expo-google-fonts/cormorant-garamond   # once, if missing
npx expo start
```

Scan the QR code with the phone camera (iPhone) or the Expo Go app (Android). The phone and the
computer must be on the same Wi-Fi.

**From a GitHub Codespace** the phone is not on the same network: start Expo with `npm run phone`
instead of `npx expo start` (it points Expo Go at the Codespace's public address), and set port 8081
to **Public** in the Ports tab. The Metro line must show `exps://…app.github.dev`, not `exp://10.…`.

If Expo Go says the project uses an older SDK, upgrade it once with `npx expo install expo@latest`
followed by `npx expo install --fix`.

The app talks to the Supabase project set in `src/lib/config.ts`. Only the **publishable** key belongs
there. The database password and the secret / service_role key must never be in the app or in Git.

**Supabase setting for development:** in Authentication → Sign In / Providers → Email, turning
*Confirm email* off lets you create test accounts without clicking an email link. Turn it back on
before real users join.

## Running everything locally (no live project, no phone needed)

Needs Docker Desktop running. The local backend applies `supabase/migrations` automatically and
needs no email confirmation.

```bash
npm install
npm run db:start            # local Supabase: API :54321, Studio http://127.0.0.1:54323
```

Create `.env.local` (git-ignored) with the `PUBLISHABLE_KEY` printed by `db:start`:

```
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_...
```

```bash
npx expo start --web        # opens http://localhost:8081
```

Sign up in the app, then `npm run db:seed:dev` adds sample books and fics to every local user's
library. `npm run db:reset` wipes the local database and re-applies the migrations; `npm run db:stop`
shuts it down. To test on a phone with Expo Go against the local backend, use your Mac's LAN IP
instead of `127.0.0.1` in `.env.local`. Delete `.env.local` to go back to the live project.

## Running the database tests

Needs PostgreSQL 15+ and `psql`.

```bash
PGHOST=localhost PGUSER=postgres supabase/tests/run.sh
```

The script creates a throwaway database `bookapp_test`, adds a small stand-in for Supabase's `auth`
schema, applies every migration and runs `supabase/tests/spoiler_rules.test.sql`. It ends with
`ALL TESTS PASSED`. The same tests run on GitHub Actions for every push.

## Running the app tests

```bash
npm run test:stack                          # the whole suite on a test stack of its own
npm run test:stack -- src/lib/__tests__/x   # any Jest arguments after --
```

Or on the stack you develop against: `npm run db:start` (with `.env.local`, see above), then `npm test`.

Jest with `jest-expo` and React Native Testing Library. Tests live next to the code in
`__tests__/` folders and talk to the **local** Supabase stack with real accounts they sign up
themselves. `jest.setup.ts` refuses to run against any URL that is not `127.0.0.1` / `localhost`, so
the tests can never touch the live project. `test/network.ts` can hold one request back to force
an order of replies (a slow, stale response); every reply still comes from the real server.
`MAILPIT_URL` and `SUPABASE_DB_CONTAINER` point the mail and SQL helpers in `test/` at a test stack;
without them they use `supabase start`'s Mailpit (:54324) and database container.
Open Library is never called from tests: `EXPO_PUBLIC_OPEN_LIBRARY_URL` points the search at a
small local stand-in server inside the test.
The cover sweep tests act as the service role: they take the local stack's secret key from
`SUPABASE_SECRET_KEY` (CI exports it) or else ask `npx supabase status` for it. The
`sweep-covers` Edge Function's logic (`supabase/functions/sweep-covers/sweep.ts`) is tested by Jest
too; the Deno entry point can be tried with
`npx -y supabase@2.121.0 functions serve sweep-covers --env-file <file with COVER_SWEEP_SECRET=…>`.

### Running tests locally

`npm run test:stack` needs Docker and Docker Compose v2 (`docker compose`, or `brew install
docker-compose` with Colima), nothing else: no Supabase CLI and no network. The stack in
`tools/teststack/` is our own compose file with the same pinned images as Supabase CLI 2.121.0 (auth,
PostgREST, Realtime, Storage, Mailpit, Kong and Postgres), configured as `supabase start` configures
them from `supabase/config.toml`. Those images are already in Docker's cache once `npm run db:start`
has run once, so starting a stack downloads nothing.

- **Slots.** Up to 10 copies (slots 0 to 9) run side by side, each its own compose project
  `livami-test-<slot>` on its own ports: API `127.0.0.1:55<slot>21`, Postgres `55<slot>22`, Mailpit
  `55<slot>24`. Slots 1 to 9 are for leases, slot 0 for CI and manual use. These ports lie in the
  operating system's ephemeral range (macOS 49152-65535, Linux 32768-60999), so now and then an
  outgoing connection may hold one when a slot starts: see *A port is taken* below.
- **Leases.** `npm run test:stack` leases a free slot from 1 to 4 (`TEST_STACK_POOL` changes the
  pool), starts it if it is down, resets it, runs Jest with its env and frees the slot, however the
  run ends (on Ctrl-C or TERM, Jest gets the signal and is waited for first). A lease whose owner
  died, or that has had no owner for 10 seconds, is taken back. With `TEST_SLOT=<n>` it uses that slot without a
  lease. Several worktrees or agents can therefore test at once, each on its own database.
- **Reset.** Every run starts from clean, migrated data (like `supabase db reset`): the tables of
  `public`, `auth` and `storage` are emptied and refilled from a dump taken right after the migrations,
  in one transaction, while the services stay connected; pg_net's request queue and responses and
  pg_cron's run history are emptied, stored files whose objects are gone are deleted, and auth
  restarts (about a second) to clear its in-memory rate limits. Schema changes a test leaves behind are not
  undone (tests drop what they create). When a branch has other migrations, its first reset goes back
  to the database as the services left it, migrates it and takes a new dump (slower: a few services
  restart). The same happens when `supabase/seed.sql` changes.
- **Keys.** The stack uses the legacy JWT anon and service_role keys, signed with a fixed test-only
  secret; hosted Supabase hands out `sb_publishable_` / `sb_secret_` keys instead (no app code depends
  on the format). Their one copy is `tools/teststack/lib.sh`. They are the Supabase CLI's public
  local-development defaults, not secrets: if a secret scanner flags them, mark them as such.
- **By hand.** `tools/teststack/up.sh <slot>`, `reset.sh <slot>`, `down.sh <slot>` (deletes its
  data), `eval "$(tools/teststack/env.sh <slot>)"` for the env (then `npx jest ...`),
  `lease.sh` / `release.sh <slot>`, `compose.sh <slot> <docker compose args>` (e.g. `logs auth`).
  `npm run test:stack-scripts` tests the leases (no Docker needed).

Troubleshooting:

- *All slots are leased, waiting*: other runs hold them; `ls $TMPDIR/livami-teststack` shows the
  leases and their owners' PIDs. A stuck one can be freed with `tools/teststack/release.sh <slot>`.
- *A slot does not come up healthy*: `up.sh` shows the end of compose's log
  (`$TMPDIR/livami-teststack/up-<slot>.log`); `tools/teststack/compose.sh <slot> logs <service>`; the
  first start of a slot takes a minute or two (the services run their own migrations), later ones
  seconds. `down.sh <slot>` and run again starts it from scratch.
- *A port is taken*: another program uses `55<slot>21`/`22`/`24` (or, these being ephemeral ports, an
  outgoing connection held it for a moment: run again); use other slots
  (`TEST_SLOT=<n>`, or a smaller `TEST_STACK_POOL`).
- *Many `AuthRetryableFetchError` or timeout failures while two runs share the machine*: the Mac is
  too busy for parallel runs (seen at a load average around 30). Run one at a time with
  `TEST_STACK_POOL=1`; a single slot passed the full suite at that load.
- *Recovery e-mail without a code after changing `supabase/templates/`*: should not happen; Kong mounts
  the templates directory (not the file), so the stack always serves the current template.

Before pushing, also run `npm run typecheck` and `npm run lint` (ESLint with `eslint-config-expo`,
no warnings allowed); CI runs all three.

## Android pushes (Firebase)

Android delivers pushes through Firebase Cloud Messaging. Two files from Livami's Firebase project, both kept
**out of the repo** (`google-services.json` is in `.gitignore`):

1. **google-services.json** (app config). Firebase console → project → Add app → Android, package `app.livami` →
   download. Give it to EAS builds as a file variable, then delete the local copy:
   `npx eas-cli env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production --visibility secret`
   `app.config.ts` passes it to the build.
2. **FCM V1 service account key** (secret). Firebase → Project settings → Service accounts → Generate new private
   key. Upload it with `npx eas-cli credentials -p android` → production → Google Service Account → Manage your
   Google Service Account Key for Push Notifications (FCM V1) → upload. Then delete the downloaded file. Never put
   it in the repo, a chat or a screenshot.

A new Android build is needed after step 1.

## Applying to Supabase

Either paste the migration file into the Supabase **SQL Editor** and press Run (how the current
project was set up), or with the Supabase CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```
