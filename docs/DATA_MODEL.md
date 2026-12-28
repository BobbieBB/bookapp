# Data model

All tables live in the `public` schema of Supabase Postgres, with Row Level Security on every
table. Anonymous users (`anon`) have no access at all.

## Tables

| Table | What it holds | Who can read |
|---|---|---|
| `profiles` | Username, display name, what you read (books / fanfic), favourite genres and fandoms, which terms version you accepted and when, the age tick, the admin and suspension flags | Logged-in users read the public columns (`id`, `username`, `display_name`, `avatar_url`, `reads_books`, `reads_fanfic`, `favourite_genres`, `favourite_fandoms`, `created_at`); the terms columns, the age tick and the admin and suspension flags only you, through `my_profile()` (14 Nov 2026) |
| `stories` | One catalogue for books and fics (`kind`), metadata only, link to source | Logged-in users; hidden stories only for their creator and admins; locked fics (`is_locked`) only for readers who have them, their creator and admins |
| `fic_lock_marks` | A reader's "only for logged-in AO3 users" mark on a fic, once per reader. `stories.is_locked` follows the marks, unless a moderator decided (`stories.lock_override`). Changed only through `set_fic_lock` / `admin_set_fic_lock` | You (your own marks) |
| `library_entries` | Your status, progress, favourite flag and visibility per story | Only you: `visibility` can only be `private` (constraint `library_entries_private`, 14 Nov 2026); counts across readers go through security definer functions |
| `discussions` | One per chapter (or 25-page range) per story, plus one Epilogue room | Logged-in users (existence is not a spoiler) |
| `comments` | Comments and replies (one level of `parent_id`); `author_id` is empty once the author deleted their account | Only readers who unlocked that discussion |
| `reactions` | ❤️ 😭 😱 😂 🔥 👀 on comments | Whoever can see the comment |
| `discussion_follows` | Followed / muted discussions, last read time | You |
| `blocks` | Users you blocked | You |
| `notifications` | Replies, reactions and @mentions — **never the comment text** — and system notices: moderation notices (`content_hidden`, `report_resolved`: `content_kind`, `reason`, `outcome`, `story_id`, see Moderation notices) and account notices (`account_suspended`, `account_restored`: `suspension_id`, the `suspensions` row whose reason is shown). A system notice never has an `actor_id`; only moderation notices may lack a room, account notices never have one (the `notifications_moderation_shape` check) | You |
| `suspensions` | Every suspension and lifting of a reader: `suspended` (true / false), the reason (required to suspend, 1–500 characters, shown to the reader), `by_admin`, time. Written only by `set_reader_suspended`; deleted with the reader's account | Admins |
| `ratings` | 0.5–5 in half steps, **books only** (fanfiction is never rated) | Everyone |
| `reviews` | Book reviews, with a *contains spoilers* flag (no recs for fanfiction: they belong on AO3); `user_id` is empty once the author deleted their account | Everyone (spoilers blurred in the app) |
| `reports` | Reports on comments, reviews or users | Reporter and admins |
| `removal_requests` | Author opt-out requests | Requester and admins |
| `feedback` | In-app feedback; `status` (open / actioned / dismissed) is set only by `moderation_resolve`; `wants_reply` ("I’d like a reply by e-mail", default false) puts the account e-mail under it in the daily digest | Author and admins |
| `chapter_count_requests` | A reader's "Wrong chapter count?" for a book that has a count: the proposed number (1–5000) and a status; one open request per reader and book; no update or delete | You and admins |
| `missing_chapter_counts` | A reader's "I don't know how many" for a book without a count, once per reader and book. No status: the book waits until it has a count | You; admins see the books and how many wait (`books_missing_count`), not who |
| `push_tokens` | Your devices for push notifications (Expo token, language, platform) | Only you |
| `push_settings` | Whether pushes are sent and where (one row; off until set up) | Admins |
| `moderation_email_settings` | Whether moderation e-mail is sent, to which address and from which (one row; off until set up) | Admins |
| `moderation_email_log` | Every moderation e-mail handed to pg_net and Resend's answer (status code), and the report a report's e-mail is about; kept 30 days | Nobody (read through `moderation_email_health`) |
| `cover_sweep_settings` | Whether the daily orphan cover sweep runs and the `sweep-covers` function's address (one row; off until set up) | Admins |
| `analytics_events` | Which features get used: an event name from a fixed list (`room_opened` added for the PO's numbers) and a few short non-content properties (max 300/hour per reader) | Admins only (readers can only add their own) |
| `analytics_consents` | Readers who said yes to "Help us improve the app" (at onboarding or in Profile); events are recorded only while there is a row (replaced `analytics_opt_outs`, dropped 14 Nov 2026) | You only |
| `custom_covers` | Which private image is your cover for a story in your library (files in the private `covers` storage bucket, in a folder named after you) | Only you |
| `starter_fandoms` | Curated big fandoms for an empty app and readers who picked none | Logged-in users |

## Story rules

- A **book** is one Open Library work in one **edition language** (`language`: `en` or `bg`), so
  English and Bulgarian readers have separate rooms. Its `source_id` is `<work key>#<language>`.
  Fics have no language: AO3 translations are separate works already.
- A fic's `content_rating` and `warnings` are AO3's fixed ratings and archive warnings, stored in
  AO3's own wording (the app shows translated labels).

## Progress and sections

- `library_entries.progress_section` = the last **fully finished** chapter (0 = none).
- For books without chapters (`has_chapters = false`), the app saves `progress_page` and the
  database derives `progress_section` from it (25 pages per section).
- Marking a story **Finished** sets progress to the last section.
- Progress cannot go past the number of published sections.
- *On Hold* is only allowed for fanfiction.
- A reader who has a WIP fic can raise its number of published chapters with
  `bump_published_sections(story, count)`, at most to one past their own progress (the chapter
  they are about to read); it never goes down.
- A caught-up reader (progress at the last published chapter) can mark a WIP fic complete with
  `complete_story(story)`. Any caught-up reader can undo that with `reopen_story(story)` within
  7 days (`stories.completed_at`), as long as no chapters were added since; after that only admins can.

## The spoiler wall

`can_access_section(story, kind, section)` is the single rule used everywhere (it delegates to the
internal `user_can_access_section(user, …)`, which also decides whether a mentioned reader is told):

- **chapter N** → `progress_section >= N`, or the reader Finished a story that is not ongoing;
- **epilogue** → the reader Finished the story, and the story is not ongoing (a WIP fic has no
  Epilogue yet: readers who "finished" at different chapters would spoil each other);
- hidden stories → closed for everyone except admins.

It is used by the `comments` read and insert policies, by `open_discussion()` (which creates a
discussion on first use and refuses locked ones), and indirectly by `reactions`.
`section_reader_counts(story)` returns anonymous counts ("12 readers finished chapter 4").

Discussions exist only for chapters the story has. Replies are one level deep. Deleting a comment
replaces its text with `[deleted]`; it cannot be edited or restored afterwards.

## Story edits and limits

- Fic links must be the canonical AO3 form `https://archiveofourown.org/works/<id>` (the app
  normalises pasted links), so a fic can't be added twice. Covers only from `covers.openlibrary.org`.
- Every fic says whether it is `completed` or `ongoing`.
- The type and source of a story never change. Once another reader has a story in their library,
  only admins can edit it (changing chapters or pages would move discussions and leak spoilers).
- At most 5000 chapters and 50 000 pages. `bump_published_sections` works only on ongoing fics.
- Names are unique regardless of capitals (`Alice` = `alice`).

## Live updates

`comments` is in the `supabase_realtime` publication. Realtime applies Row Level Security to inserts
and updates, so a locked chapter's comments are never pushed to a reader who hasn't reached it.
`reactions` is deliberately **not** published: Realtime does not apply RLS to deletes, and a removed
reaction's key would reveal who reacted to what in a locked room.

## Blocking

When A blocks B, A no longer sees B's comments or reviews, neither can reply to or react to the
other, and neither gets notifications from the other. A no longer sees B's reactions or notifications from B either.

## Reports, removal requests, rate limits

- You can report a comment or review only if you can see it, never your own, and only once per
  comment, review or reader.
- A removal request needs an AO3 work link and a way to reach the author, so an admin can check
  with them before hiding the fic.
- Per-user caps: 20 reports an hour, 10 feedback messages an hour, 5 removal requests a day, 10 chapter-count requests a day.
- A chapter-count request needs: an active reader, a book with chapters that already has a count, the book in
  your library, and a number different from the current count. Once a count is set only a moderator changes it.

## Deleting an account

`delete_my_account(erase_comments)` deletes only the signed-in reader's own account (docs/DECISIONS.md,
"Deleting an account: what happens to comments"). It deletes the `auth.users` row; every table that
holds the reader's data references it, or `profiles`, with `on delete cascade`: profile, library and
progress, custom covers, ratings, reactions, follows, blocks, notifications, reports they filed,
analytics events and consent (`analytics_consents`; the comment in `20261019000000_delete_account.sql` still
says "opt-out" from before analytics became opt-in, and that table is gone), push tokens. Six keys are `on delete set null` instead, and keep the row
without its owner: `comments.author_id` and `reviews.user_id` (shown as "Deleted reader"),
`stories.created_by` (the story is shared with its other readers), `feedback.user_id`,
`removal_requests.requester_id` and `notifications.actor_id` (other readers keep their reply and
mention notifications, signed "Deleted reader"). With `erase_comments`, the reader's comments are first
soft-deleted (the text is erased, the place in the thread stays) and their reviews deleted. Removal
requests also lose their contact details. The function locks the reader's profile row first, so a
comment being posted from another device at the same moment is erased too, or refused. A comment's
author can never be changed, except to empty by that `set null`. Queries compare authors with
`is distinct from`, so a comment without an author still counts as new, can be reported and replied to.
Storage files can't be removed from SQL: the app removes the reader's `covers/<user id>/` files before
calling the function, and goes on if that fails.

## Who reads which profile columns

Postgres has no per-row column rights, so `profiles` grants `select` only on its public columns (see
Tables) to every signed-in reader, and nobody can read `is_admin`, `is_suspended`, `terms_version`,
`terms_accepted_at` or `age_confirmed` from the table, not even their own: `select('*')` on `profiles`
is refused (42501), so every query names its columns, and filtering on a hidden column is refused too.
A reader's whole own row comes from `my_profile()` (security definer, the caller's row or none); the app
loads the signed-in profile through it (`src/lib/auth.tsx`). Security definer functions (`is_admin()`,
`is_active_user()`, moderation, Discover) and RLS policies read every column as before. Updates are
unchanged (column grants, as before); an update that returns rows may return only public columns.

## Accounts without a profile

Signing up creates the `auth.users` row (with the e-mail address); the `profiles` row comes only when the
reader accepts the terms. An account that never gets a profile is deleted once 30 days have passed since
its sign-up and its last sign-in (docs/DECISIONS.md, "Retention: accounts that never finish signing up"):
every day at 03:41 UTC `pg_cron` (job `sweep-profileless-accounts`) runs
`sweep_profileless_accounts(older_than = '30 days')`, which deletes `auth.users` rows with no `profiles`
row whose `greatest(created_at, coalesce(last_sign_in_at, created_at))` is older than that, and returns
how many it deleted. So a confirmed reader who keeps signing in without accepting the terms is kept, while
an unconfirmed account (never signed in) goes 30 days after sign-up; accounts created by an admin are
swept the same way. The 30 days are the function's default and nowhere else. Only the database owner
runs it (the cron job); `anon`, `authenticated` and `service_role` cannot. Accounts with neither date are
kept. Accounts with a profile are
never swept, however old or inactive (a PO decision). What such an account can have made goes with it
through `on delete cascade`: analytics events and the analytics consent (both reference `auth.users`;
everything else needs a profile, so there are no cover files in Storage). A reader accepting the terms
at that very moment keeps the account: the function locks its candidates `for update skip locked` (a
profile insert in progress holds a lock on the user row, so that account is skipped), then deletes
with a fresh `not exists` check on `profiles`; a profile insert that starts after the lock waits and
then fails on the missing user.

## Terms and age

`profiles.terms_version` is the version of the terms and privacy policy the reader accepted (the app's
`TERMS_VERSION`, `src/lib/legal.ts`), `terms_accepted_at` when, and `age_confirmed` their yes to "I'm at
least {MIN_AGE}" (docs/DECISIONS.md, "Terms and age: ticked at sign-up"). No birth date is stored. The
trigger `profiles_guard_terms` stamps `terms_accepted_at` with the server's time whenever a version is
set or changes, on insert too, and ignores any time the app sends; otherwise the time never changes,
not even for the database owner (and readers have no update grant on it). A version needs
`age_confirmed`, and neither the version nor the age tick can be taken back; leaving means deleting
the account. Versions are 1–40 characters and date-prefixed (`YYYY-MM-DD`, optionally `-suffix`, e.g. `2026-11-03`), so a
newer one sorts later (byte order); a version that sorts before the accepted one is refused, so nobody
can re-stamp the time with an old or invented version. Refusals use SQLSTATE `LV001`. The rules hold
for every role, the owner and `service_role` included: a backfill must set `terms_version` and
`age_confirmed` together, or it gets `LV001` too. Profiles from before this have no version, and the app
asks those readers once. After a `TERMS_VERSION` bump the app asks readers on an older version from
`TERMS_EFFECTIVE` on and only shows a notice before that (docs/DECISIONS.md, "Terms changes take effect on
a date"); accepting early is an ordinary forward move of the version. Dismissing that notice is kept on the
phone, per reader (AsyncStorage `livami.terms.noticeDismissed.<user id>` = the dismissed version), not in the
database.

## Moderation notices

`moderation_resolve` writes them (docs/DECISIONS.md, Moderation notices):
- hiding a comment or review: `content_hidden` to its author with `content_kind` (comment / review), `reason` (the
  report's), `story_id`, and `discussion_id` (the room) for a comment. Only when it actually becomes hidden.
- every report it closes (actioned or dismissed, on a comment, review or reader): `report_resolved` to that report's
  reporter, with `content_kind`, `outcome` and the story (none for a reader).
- `actor_id` is always empty (a check constraint holds it), so neither notice can name the reporter or the reported
  reader, and they are sent across blocks. `discussion_id` may be empty only for these two kinds and the account notices
  (`account_suspended`, `account_restored`, which never have one; see DECISIONS.md, Suspending a reader).
- They are always visible to their reader (no spoiler-wall check: no comment text, only a story and chapter they
  already knew) and never pushed: `notifications_send_push` and `send_held_pushes` only handle replies and mentions.
- Hiding a fic on a removal request notifies nobody, and neither does hiding a comment its author had already deleted
  (it is still hidden).
- The app reads them through `my_notifications_v2`; `my_notifications` never returns them (older app builds).

`profiles.adult_confirmed` (boolean, not null, default false) is the reader's yes to "I'm 18 or over", given
in the dialog before an Explicit work's AO3 link or discussion (docs/DECISIONS.md, "Explicit works: an 18+
confirmation"). It is private: no column grant, the reader reads it through `my_profile()`. It is set only by
`confirm_adult()` (security definer, the caller's own row, to yes), and the trigger `profiles_guard_adult`
refuses a new profile at yes, a yes without the reader's own session, and any change from yes back to no, the
owner and `service_role` included (`LV001`). `user_can_access_section` requires it for the rooms of a story
whose `content_rating` is `Explicit` (through `user_reached_section`, the reading-progress rule, and
`user_needs_adult`); `story_rooms` returns `adult_only` for such a room the reader has reached, so the app can ask.

## Push notifications

When a reply or @mention notification is created, `notifications_send_push` builds one Expo push per
device of the recipient (`push_messages`): who, which story and which chapter, in the device's
language, never the comment text, and a link to the room (which checks the spoiler wall again). It is
sent with `pg_net` (in batches of 100) only when `push_settings.enabled` is on, and a failed send never
loses the comment. Pushes only go out for rooms the reader can still open. Reactions don't send pushes.
Replies close together become one push (PO, 18 Oct 2026): if the reader got a push of the same kind
about the same room in the last 10 minutes, the notification waits (`notifications.pushed_at` stays
empty), and `send_held_pushes`, run every minute by `pg_cron`, sends what waited as one push
("3 new replies in <story> · Chapter 12") once those 10 minutes are up. Anything still waiting after
30 minutes is dropped without a push, so switching sending on never floods anyone.
Devices are added only through `claim_push_token` (at most 10 per reader) and forgotten with
`release_push_token`, which also works from a signed-out phone. Only migrations or the service role can
change `push_settings`.

## Orphan cover files

A file in the private `covers` bucket is an orphan once no `custom_covers` row points to it: the
account was deleted, or an old cover could not be removed when it was replaced. Once a day `pg_cron`
runs `request_cover_sweep`, which (when `cover_sweep_settings.enabled` is on) asks the `sweep-covers`
Edge Function to run, with the secret stored in Vault as `cover_sweep_secret` in the `x-sweep-secret`
header. The function lists orphans with `orphan_cover_paths(older_than, limit)` (default: older than
1 day, at most 500, oldest first), which only the service role may call, and removes them through the
Storage API, 100 per request. The 1-day grace period protects a cover being uploaded at that moment:
its file is stored before the `custom_covers` row that points to it. Only migrations or the service
role can change `cover_sweep_settings`.

## Moderation e-mail

The PO is e-mailed about moderation work, from the database through Resend (`pg_net`), only when
`moderation_email_settings.enabled` is on and the API key is in Vault as `resend_api_key`. Without
`pg_net` or Vault the functions do nothing; without the key they raise a warning. Two triggers send at
once: `reports_send_email` (kind, reason, story title, the reporter's text cut at 500 characters; only while no
other open report on the same comment, review or reader was mailed: one filed while sending was off, or whose
mail Resend refused, does not count) and `removal_requests_send_email` (story, AO3 link, the
author's contact and message, so the PO can reply). Reader-written text has its control characters turned into
spaces, so it cannot add lines to the mail. A failed hand-over is a warning (with the SQLSTATE only), never a
failed insert. `moderation_digest()` runs from `pg_cron` every day at 07:00 UTC (job `moderation-digest`) and
sends one e-mail with the open feedback and chapter-count requests that came after the last digest
(`moderation_email_settings.digest_sent_through`; the first time, the last 24 hours), or nothing when there are
none. pg_net answers after the commit, so `moderation_email_check()` (hourly, job `moderation-email-check`) copies
Resend's status codes from `net._http_response` into `moderation_email_log`; a request with no answer after 2 hours
counts as lost. `moderation_email_health()` (admins only, 42501 otherwise) returns the failures of the last 24
hours that came after the latest e-mail that went through (2xx), the latest status code and the recipient, and zero while sending is off; the Moderation screen warns on it.
`send_moderation_email`, `moderation_digest` and `moderation_email_check` can be called by nobody but the
database owner (not even `service_role`). No e-mail names the reporter or contains a reader's address. Only
migrations or the service role can change `moderation_email_settings`.

## Functions the app calls

| Function | Purpose |
|---|---|
| `open_discussion(story, kind, section)` | Get or create a discussion the user has unlocked |
| `can_access_section(story, kind, section)` | Show locked / unlocked state in the UI |
| `section_reader_counts(story)` | Anonymous "N readers are here" counts |
| `story_rooms(story)` | The story page's rooms: every chapter (or 25-page part) and The Epilogue, with your lock state, anonymous reader counts, and comment counts only for rooms you unlocked |
| `my_notifications(limit, types)` | Your replies/mentions/reactions with who, story and room — no text, only rooms you can open now. Only these three kinds, ever: it is what app builds from before 14 Nov 2026 call, and they can't render other kinds |
| `my_notifications_v2(limit, types)` | What the app calls now: every kind, the social ones under the same rules, plus system notices (moderation and account notices, always shown) with `content_kind`, `reason` (a report reason), `outcome`, `story_id` without a room, and `suspension_reason` (the admin's words, `account_suspended` only). New notification kinds go here, with any new columns added to its result |
| `mark_notifications_read()` | Mark all your notifications read |
| `delete_my_account(erase_comments)` | Delete your own account for good (see Deleting an account) |
| `continue_reading_hints()` | "N new comments in chapter X" for stories you're reading (your latest finished chapter only) |
| `my_profile()` | Your own profile row, every column (the admin flag and the terms columns are not readable from the table); no row before onboarding |
| `my_fandoms()` | Discover's YOUR FANDOMS: picked ones, then fandoms of fics in your library (max 6); the starter list if none |
| `suggested_fandoms()` | Fandoms of fics in your library you haven't picked (Profile's "+" chips) |
| `search_fandoms(text)` | All fandoms in the app matching the text, most discussed this week first |
| `lively_in_fandoms(fandoms, complete_only = false)` | Fics you don't read yet in those fandoms: discussion this week → 30 days → most read → starter fandoms. `complete_only` keeps only complete fics in every tier, so the list widens the same way; it is empty only when no complete fic is left even in the starter fandoms |
| `bump_published_sections(story, count)` | A new WIP chapter came out |
| `complete_story(story, total?)` | A WIP fic was finished by its author |
| `reopen_story(story)` | Undo a completion (within 7 days) |
| `admin_numbers(weeks)` | Admins only (Profile > Numbers): the PO's weekly numbers from `analytics_events` (see DECISIONS.md, Analytics); everyone else is refused |
| `moderation_queue()` | Admins only (Profile > Moderation): every open report, removal request, feedback message and chapter-count request, newest first, in one shape (kind, id, story, who, excerpt of up to 280 characters, reason, contact, current and proposed count); everyone else gets 42501 |
| `moderation_resolve(kind, id, action)` | Admins only: comment or review report hide / dismiss (hide also actions every other open report on it); user report dismiss; removal request hide / dismiss; chapter count accept / dismiss; feedback done / dismiss. Comment and review hides notify the author (`content_hidden`) and every closed report notifies its reporter (`report_resolved`), in the same transaction. Raises on an unknown kind or action (22023), a missing id (P0002), an item that is not open (55000), a removal request with no fic to hide (MD001), or a book that cannot take the count (MD002). Accepting a count moves readers' progress so nobody is beyond the end (see DECISIONS.md) |
| `moderation_queue()` | Admins only (Profile > Moderation): every open report, removal request, feedback message and chapter-count request, newest first, in one shape (kind, id, story, who, excerpt of up to 280 characters, reason, contact, current and proposed count, and for comment / review / reader reports the reader's id and whether they are suspended); everyone else gets 42501 |
| `set_reader_suspended(user, suspended, reason)` | Admins only (42501): suspend a reader (reason required, 22023; at most 500 characters, 22001) or lift it; never yourself or another admin (22023); unknown reader P0002; already in that state 55000. Sets `profiles.is_suspended`, logs it in `suspensions` and notifies the reader in the app (no push) |
| `my_suspension()` | Whether you are suspended now, and the latest reason and time (Home's banner) |
| `moderation_resolve(kind, id, action)` | Admins only: comment or review report hide / dismiss (hide also actions every other open report on it); user report dismiss; removal request hide / dismiss; chapter count accept / dismiss; feedback done / dismiss. Raises on an unknown kind or action (22023), a missing id (P0002), an item that is not open (55000), a removal request with no fic to hide (MD001), or a book that cannot take the count (MD002). Accepting a count moves readers' progress so nobody is beyond the end (see DECISIONS.md) |

## Tests

`supabase/tests/spoiler_rules.test.sql` checks the locks (chapters, 25-page ranges, WIP fics,
The Epilogue, moving progress back), blocking, notifications, private fic ratings, admin-only fields,
anonymous access and author opt-out.
`supabase/tests/account_cleanup.test.sql` checks the profileless-account sweep (age, profiles kept,
last sign-in, cascade, who may run it, the cron job) and `account_cleanup_race.test.sh` a profile created during it.
`supabase/tests/moderation.test.sql` checks the moderation queue, every resolve action and its effect, and each
rule for chapter-count requests.
