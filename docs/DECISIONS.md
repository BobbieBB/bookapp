# Product decisions

Decided 12 Oct 2026. The source of truth for open questions is the Trello card
*✅ Решения преди разработка*.

## Naming and wording

- **Name: Livami** (18 Oct 2026, PO). Domain **livami.app** (Porkbun, owned by Boryana). Replaces the working name
  Fictionally (a plain English word: hard to find in search, .com taken). Checks: no app or book/reading business uses the
  name; the only registered "livami" mark (DPMA, class 9) covers phone cases and screen protectors only. Readfellow was
  dropped: readfellow.com is an active book blog for the same readers. Not registering a trademark for now.
- **Finished** instead of "Read" — clearer about what unlocks discussions.
- **Chapter Discussion** instead of "Chapter Chat".
- **The Epilogue** for the whole-story room, one name for books and fics, always shown with the
  subtitle *"The whole story, spoilers and all. Opens when you finish."* so it is not mistaken for
  a final chapter called "Epilogue". (We avoid "Reflection Room", which
  Fable uses).

## Visual design (14 Oct 2026)

- **Ink & Bloom**: light mode "Fresh Ink" (hot pink + fresh mint, night-violet ink outlines and hard
  "sticker" shadows), dark mode "Midnight Bloom" (neon rose + electric mint on violet night).
  Same colour roles in both; tokens live in `src/theme.ts`. Design file: claude.ai artifact
  "Livami — Style Directions".
- Type (replaced 18 Oct 2026, see "Fonts: Unbounded + Sofia Sans" below): Bricolage Grotesque (UI headings), Cormorant Garamond italic (moments: chapter titles,
  The Epilogue), Atkinson Hyperlegible (reading text).
- The discussion comes first: "I finished chapter N+1" is a small pill in the header plus a quiet
  row at the end of the comments, never the main button on the screen.
- No content rating badge inside a chapter discussion; the rating belongs on the story page.
- Replies are one level deep; long threads show the last 2 replies + "View N earlier replies".
- Covers: books use the real cover from Open Library when there is one; otherwise, and for every
  fic, a typographic cover (title + author), because fanart is someone else's work. Cover colour comes from the story id (6 brand
  colours), the same everywhere for everyone; not by fandom.
- No Liquid Glass: a plain tab bar keeps one consistent character.

## Profiles

- **One name per reader** (13 Oct 2026): a single unique *Name* (letters, numbers, `_`), shown
  everywhere. No separate display name, because two name fields confused people. Uniqueness is
  needed for blocking, reporting and future @mentions. The `display_name` column stays unused in
  case names with spaces are wanted later.

## Spoiler Safe Mode

1. A reader can open the discussion for chapter *N* only after fully finishing chapter *N*.
   Progress means *the last fully finished chapter*.
2. Discussions are by chapter only (15 Oct 2026). The schema can still split a book into page
   ranges, but the app doesn't offer it in v1.
3. The Epilogue opens only when the story is marked **Finished**.
4. There is **no manual unlock** and no "show spoilers anyway" switch.
5. Direct links and notifications follow the same rule. Notifications never contain comment text.
6. Moving progress back locks the later chapters again.
7. For **ongoing (WIP) fanfiction**, "Finished" does not unlock chapters published later; each new
   chapter opens once the reader has read it.
8. All of this is enforced in the database (`can_access_section`), not only in the app.

## Fandom etiquette by design

- Books and fanfiction live in **separate sections**, never mixed in one feed.
- **No public star ratings for fanfiction.** Readers can rate a fic privately and write a public
  *rec*. Books get public ratings (half stars) and reviews.
- Every fic **must link to AO3**; we store metadata only, never the text. No scraping.
  Auto-filling fic details will only be added if the OTW agrees.
- Remind readers to leave **kudos and comments on AO3**.
- **Authors can opt out**: removal requests hide the fic everywhere in the app.
  *23 Nov 2026 (PO):* a request needs only the fic's title and the author name, no AO3 link and no contact details
  (another app's recent scandal made authors wary of handing them over). The PO checks it by hand and replies to the
  requester's account e-mail; Hide finds the fic when exactly one matches, otherwise she hides it by hand.
- Everything is behind login and not indexed by search engines.
- Fanfiction is never sold or paywalled.
- An *Authors are welcome* page explains all of the above.

## Scope of MVP v1

In: sign up and onboarding, add a story (book search / manual fanfic), full library with statuses
(Currently Reading, Want to Read, Finished, DNF, On Hold for fics), reading progress,
chapter discussions with replies and reactions, The Epilogue, ratings and reviews for books, basic
discover, home screen, push notifications, report and block, feedback, analytics.
(Updated 18 Oct 2026: no Favourites in v1; no fic ratings or recs, see "Finishing a fic".)

Later (v1.1+): an in-app reader for the user's own EPUB/PDF files, friends and private groups,
fic auto-fill from AO3 (only with OTW permission).

## Data sources

- **Open Library:** lookups only when a user searches, results cached in `stories`, requests carry a
  `User-Agent` with the app name and contact email, at most ~3 requests/second. At scale, switch to
  the Open Library data dumps.
- **Google Books:** a second source since 19 Nov 2026 (see "Google Books for Bulgarian editions"); their terms forbid charging users for the data without permission.

## Home: replies to you, not all discussions (14 Oct 2026)
- Home shows only what needs you: replies and @mentions, max 3, with "See all" leading to notifications. Section title: "REPLIES TO YOU".
- All discussions live inside the book/fic, chapter by chapter. The Continue Reading card carries a quiet "N new comments in chapter X" hint.
- Spoiler Safe applies: Home never surfaces anything from a chapter you haven't reached.
- Why: signal over noise. The start screen lists only things that ask for an action from you.

## Discover: which fandoms to show (14 Oct 2026)
- AO3 alone has tens of thousands of fandom tags, so there is no fixed list.
- Discover shows "YOUR FANDOMS" first: the ones picked in onboarding/profile plus the fandoms of fics in your library (max ~6 chips).
- "All fandoms" opens a search over fandoms that exist in our app, sorted by activity (discussion in the last 7 days).
- Before launch the app is empty, so we seed a short curated list of big fandoms for people who haven't picked any.
- Where fandoms get added: no extra onboarding step (keep onboarding short). When you add a fic, its fandom is suggested in Profile > Your fandoms (dashed chip with +); one tap adds it. You can also add/remove via Edit. Stored in profiles.favourite_fandoms.

## Discover: "Lively in your fandoms" (14 Oct 2026)
- Replaces "New chapters today" (WIP-only). Discover is for stories you don't read yet; new chapters of stories you DO read go to Home and notifications.
- Shows complete and WIP fics (DONE/WIP tag), ranked by discussion activity this week, in your fandoms.
- Never empty: if this week is quiet, widen to 30 days, then to all-time most-read in your fandoms, then to the curated starter list.
- Readers who don't follow WIPs: if your library is (almost) all complete fics, complete ones rank first.
- **"Complete only" filter (built, 6 Nov 2026):** a chip under the section heading („Само завършени“). On, the list shows only
  complete fics and still never empties the same way (7 days → 30 days → most read → starter fandoms, all complete only); if even
  the starter fandoms have none you don't read, a short message suggests turning the filter off. Off by default for everyone (also
  readers whose library is all complete fics: they already see complete ones first); the choice is remembered on this device only,
  like Appearance, never on the server.

## Add a book: "Can't find it? Add it by hand" (14 Oct 2026)
- Hidden before the first search. After a search it always sits at the END of the results list (not sticky).
- Results capped at ~10 so the end is always reachable; refining the search is the main path.
- No results: the empty state makes "Add it by hand" the main (primary) button, with the search text pre-filled as the title.
- Why: manual entries create duplicates and messy data, so we offer them at the moment the person has actually looked through the results.

## Search-as-you-type (14 Oct 2026)
- Suggestions start at 3 characters, after the person pauses typing for ~350 ms (debounce). Each new keystroke cancels the previous request.
- Fewer than 3 characters: no search; show "Type at least 3 letters" only if they press Search.
- A pasted ISBN (10/13 digits) searches Open Library immediately.
- Why: Open Library is a free, volunteer-run API; we don't send a request per keystroke. 1–2 letters return thousands of useless results anyway.

## Add a fic: what happens when you paste an AO3 link (14 Oct 2026)
- We do NOT fetch anything from AO3 (no scraping, see above). The link is looked up in OUR database only.
- Found (someone already added it): fields are filled in from our record, with a line "Already on Livami, so we filled in the details. Check they look right." The person joins the same story, so no duplicate rooms.
- Not found: fields stay empty for manual entry; the work id is taken from the link so the same fic can't be added twice.
- Loading state: the lookup is one fast query (<0.5 s). Show a small spinner inside the link field with "Checking…"; the other fields stay usable. No full-screen loader.
- Invalid link: inline error under the field: "That doesn't look like an AO3 work link."
- v2: real auto-fill from AO3 only with OTW permission.

## Fic details in v1 (14 Oct 2026)
- No scraping, so v1 keeps only what a reader can enter in seconds: title, author, fandom, ship, status, chapters, rating, and AO3 Archive Warnings (fixed chips, stored in stories.warnings).
- Warnings matter for safety: readers check them before starting, so they show on the fic page.
- Full tags and summary are the author's work: we link to them ("All tags ↗") instead of copying.
- No cover images for fics (fanart is someone else's art); typographic covers instead.
- v2: if OTW gives permission, or an author claims their fic in the app, show full tags, summary and cover. Agreed with Boryana 14 Oct.

## Custom covers (14 Oct 2026)
- v1: a reader can upload their own cover for a story in their library. Only they see it (private Supabase Storage bucket, owner-only RLS). Everyone else sees the typographic cover (or the Open Library cover for books).
- No public user-uploaded covers: that would be redistributing someone else's art; reposting fanart without permission is a strong taboo in fandom, and credit is not permission. Private images also avoid App Store UGC moderation requirements.
- Copy shown before picking an image: "A cover just for you. Only you will see this cover. We never share it or show it to other readers, because the art belongs to the person who made it." Under a custom cover: "Only you see this cover".
- Reverse image search to find the artist: no (no usable free API, unreliable, and attribution still isn't permission).
- v2: public covers only from people with the right: the fic's author (claimed fic) or an artist uploading their own fanart with a link to their profile.

## Who can change a WIP fic's chapters or finish it (15 Oct 2026)
- New chapter: only a reader who has the fic, and at most their own progress + 1.
- Mark complete: only a caught-up reader (has read every published chapter).
- Undo: any caught-up reader can set it back to ongoing within 7 days, if no chapters were added since. After that, only moderators.
- Why: fast for readers, but one mistaken or hostile tap can't end a WIP for everyone. Implemented in PR #1 (review, 15 Oct).

## Finishing a fic: no ratings, no recs (15 Oct 2026)
- No star ratings for fanfiction at all (not even private). Books keep ratings on the book page.
- No recs in the app: recs, kudos and comments belong to the author on AO3. The "You finished it!" screen points readers there ("Leave kudos, a comment, or bookmark it as a rec on AO3").
- Our job is the discussion: the screen's main button is "Join The Epilogue".
- Later cleanup: the fic part of `ratings` and the `recs` feature in the schema are unused by the app.

## Visual refresh: "Modern A, bold colours" (15 Oct 2026)
- Replaces the neo-brutalist look (thick ink outlines, hard offset shadows), which felt retro.
- Keeps the bold palette: hot pink #FF4F84, mint #3DBE95, ink #1E1328; light ground #F6F8F7, white cards.
- No outlines; soft shadows (0 1px 2px + 0 12px 28px, low opacity); radii 14–22 px; round icon buttons.
- Tab bar: white, active tab = pink pill with icon + label, others icon only.
- Dark mode: ground #120C17, cards #1F1726, pink #FF6B97, mint #4FD1A6, same shapes.
- Fonts: see "Fonts: Unbounded + Sofia Sans" (18 Oct 2026).
- Code (src/theme.ts, components) still uses the old style: update in the next coding session.

## Add a story: details (15 Oct 2026, decided by the PO)
- Book discussions are by chapter. A book new to Livami asks for its chapter count (Open Library doesn't know it). No "by pages" option in v1; the schema still supports page-based parts for later.
- Every add ends with the same short step: pick "Reading now" (default) or "Want to read". Also for books already on Livami (no silent default).
## Reading progress: chapters unlock, pages are personal (15 Oct 2026, PO: option B)
- Discussions unlock only with "I finished chapter X" (and the chapter picker). That is the key to the rooms.
- Book readers may also log a page ("I'm on page 143") to see a percentage. Pages never unlock anything: we don't know which page is in which chapter, and page numbers differ between editions.
- Fanfiction: chapters only.
- Schema already supports this: `library_entries.progress_page` is personal; `progress_section` is what the spoiler wall checks.

## Language: English and Bulgarian, separate rooms per edition language (15 Oct 2026)
- The app UI comes in English and Bulgarian (phone language by default, switchable in Profile).
- Discussions are separate per edition language: a Bulgarian and an English reader of the same book are in different rooms. Translations can merge or split chapters, so "chapter 12" must mean the same thing for everyone in a room; it also keeps each room in one language.
- Books: a story = Open Library work + language (`source_id` = `<work key>#<lang>`, `stories.language`). The reader picks the edition language when adding (guessed from the title's script).
- Fics: AO3 translations are separate works with their own links, so they are separate stories already.

## Dev defaults (pending PO review)
Choices made during development where the decisions above don't say. Each one is easy to change.
- **Moderation e-mail (2 Nov 2026):** goes to support@livami.app from `Livami <moderation@livami.app>`; the daily digest
  leaves at 07:00 UTC and covers the last 24 hours. A report e-mail carries its kind, reason, story title and the
  reporter's text (cut at 500 characters), never who reported; a removal-request e-mail carries the AO3 link and the
  author's contact, because the PO answers authors herself. No reader's address is ever included.
  An immediate e-mail goes out only for the first open report on a comment, review or reader that was really mailed
  (a pile-on costs one e-mail; the queue shows the count; reports filed while sending was off, or whose mail Resend
  refused, do not keep the next one quiet). Even so, one reader can file about 20 reports an hour on different targets, so
  a single reader alone can use up Resend's free tier (100 a day): use a paid plan, or ask for a cap.
- **E-mail failures are shown (2 Nov 2026):** pg_net sends after commit, so a refusal from Resend (unverified domain,
  wrong key, quota) would be invisible. Every send is logged, an hourly job reads Resend's answers back, and the
  Moderation screen warns admins when any e-mail failed in the last 24 hours (not while sending is off), counting
  only failures after the latest e-mail that went through, so the warning goes as soon as the setup is fixed.
- **Open Library contact (16 Oct 2026):** the `User-Agent` names the project page
  (`Livami/<version> (https://github.com/BobbieBB/bookapp)`) instead of an e-mail, until there is
  a project contact address to publish. Browsers don't let web pages set `User-Agent`, so this only
  reaches Open Library from the iOS and Android apps.
- **Old fic ratings and recs (16 Oct 2026):** from now on ratings and reviews can only be written
  for books. Fic ratings or recs made before stay visible only as before and can be deleted, but not
  edited. Nothing is deleted automatically.
- **Discover details (16 Oct 2026):** the starter list is eight big AO3 fandoms (Harry Potter, MCU,
  Good Omens, Sherlock, Star Wars, My Hero Academia, Genshin Impact, Percy Jackson), stored in
  `starter_fandoms` so it can be edited without an app release. "Library (almost) all complete fics"
  means at least 2 fics and at least 80% of them complete. Ties in a ranking go to the newest story.
- **Reviews can be reported (2 Nov 2026):** every review on a book page, except your own, has the same Report action and reasons
  as a comment (Apple expects reporting on all user-generated content); a moderator hides or dismisses it from the queue.
- **User reports are dismiss-only (2 Nov 2026):** there is no banning in v1, so a report on a reader can only be closed;
  the moderator's tools against a person are the comments they hide and the readers who block them. *Superseded
  14 Nov 2026: a moderator can now suspend the reader (see "Suspending a reader"); the report itself is still
  closed by dismissing it.*
- **A lowered chapter count (2 Nov 2026):** accepting a count below what readers already reached would leave them "beyond
  the end" (and make their next library update fail). The moderator accepts anyway, and readers past the new count are
  moved back to it; readers who finished the book follow the count up or down and stay finished. Nothing else is
  deleted (discussion rooms past the new count and their comments stay). A request for a count a book cannot take
  (it is not a book with chapters) is refused.
- **Removal request for a fic we do not have (2 Nov 2026):** "Hide" looks the AO3 link up when the moderator resolves
  it, so a fic added after the request is still found. With no match there is nothing to hide, so the moderator can
  only dismiss.
- **Chapter-count request limit (2 Nov 2026):** at most 10 a day per reader, one open request per reader and book.
- **Orphan cover files (19 Oct 2026):** cover files nothing points to any more (a deleted account, an
  old cover that could not be removed) are swept daily after a 1-day grace period, at most 500 a
  day. The grace period keeps a cover that is being uploaded right now, whose file lands a moment
  before the row that points to it.

## Bulgarian books: where the data comes from (18 Oct 2026, PO)
- Tested 7 Bulgarian titles (new romantasy/dark academia translations, Harry Potter, Wheel of Time, Foundation). No source covers them:
  Open Library found only Harry Potter; Google Books refuses every request without our own API key, and where it has Bulgarian
  editions they are old, without covers and duplicated; Biblioman has some and not others.
- v1: search Open Library; **adding by hand is the main path for Bulgarian books**, not a fallback. A book added by hand shows up
  in search for every later reader, so the catalogue grows from readers and nobody ends up in a duplicate room.
- No data or covers from pirate sites or scraped shops: covers belong to illustrators and publishers, and it would break the
  "we respect creators" promise the app is built on.
- Next: ask Biblioman for their bibliographic data (no covers); look into bookstore affiliate feeds (legal covers + a "Buy" link);
  revisit Google Books only if readers often type in books Google has.

## Fonts: Unbounded + Sofia Sans, the same in both languages (18 Oct 2026, PO)
- Replaces Bricolage Grotesque and Atkinson Hyperlegible, which have no Cyrillic: Bulgarian titles and comments would fall back
  to the system font, even inside the English UI.
- **Unbounded** (600/700) for the big headings (22 px and up), counts and the wordmark: bold, wide, matches the bold colours.
  Short text only; it is too wide for paragraphs.
- **Screen titles** (top bars, sheet titles, ~18–19 px) use **Sofia Sans ExtraBold 800**, 3 px larger than the Unbounded size
  they replace (e.g. 21 px). At that size Unbounded looked squashed (wide, low letters); Sofia Sans is taller (19 Oct 2026, PO).
  Bricolage Grotesque was looked at again and dropped: still no Cyrillic.
- **Sofia Sans** (400/700/800) for everything else: comments, buttons, labels. Made by a Bulgarian designer; reads well in both
  scripts. It is narrow, so body text is 15 px rather than 14.
- **Cormorant Garamond** italic stays for "moments" (The Epilogue, typographic covers); it has Cyrillic.
- One font set for both languages: no per-language switch. Replaces the "Fonts for Bulgarian" dev default (Onest) from PR #4.
- **Bulgarian Cyrillic letterforms** (д like g, т like m, и like u), which Sofia Sans shows when the app is in Bulgarian, stay:
  the PO likes them (20 Oct 2026, phone test). No switch to the Russian-style forms.

## Analytics: first-party, with an opt-out (18 Oct 2026, PO; now opt-in, see "Analytics: opt-in" below)
- Confirms the PR #12 approach: our own `analytics_events` table, a fixed list of events, short non-content properties, never
  titles, comment text or other people's ids. Linked to the account so we can see whether people come back; deleted with it.
- Add a Profile switch "Help us improve the app" (on by default). When off, the app records nothing. GDPR: readers can object.
- The PO gets a small dashboard with 4–5 key numbers (weekly active readers, week-1 return, readers who reach a discussion,
  stories added by hand vs search, BG vs EN), so no SQL is needed.
- Revisit a hosted tool (e.g. PostHog EU) only if the dashboard isn't enough once there are real readers.
- The dashboard is Profile > Numbers, shown only to admins (`profiles.is_admin`). Each number is per week (Monday to Sunday, UTC)
  and counted from `analytics_events` alone, so readers who switched analytics off are never in it:
  *weekly active readers* = readers with any event that week; *week-1 return* = of the readers whose `sign_up` was that week, how
  many had any event on days 7–13 after signing up, shown as "x of y" and "not yet" until the window has closed for all of them;
  *readers who reach a discussion* = readers who opened a room (`room_opened`), commented or reacted; *stories added by hand vs
  search* = `story_added` by `source` (Open Library search / by hand / AO3); *BG vs EN* = `story_added` by the book's edition
  `language`, where AO3 fics and events from before this was recorded count as unknown.

## Push notifications (18 Oct 2026, PO)
- v1 sends a push only for **replies to you and @mentions** (as in PR #13). Never comment text: "Maria replied in <story>, chapter 12".
- No push for new chapters of a WIP (we only learn about them when another reader marks them, so it would be late and unreliable;
  readers subscribe on AO3 instead) and none for new comments in your rooms (Home shows "N new comments").
- Ask for permission at a moment that makes sense: right after the reader posts their first comment ("Want to know when someone
  replies?" [Yes] [Not now]). The Profile switch stays. If they say "Not now", don't ask again for 30 days.
- Bundle: several replies within 10 minutes become one push ("3 new replies in chapter 12").

## Bulgarian copy style (18 Oct 2026, PO)
- Address the reader as "ти". **Gender-neutral**: rephrase so no gendered form is needed ("За първи път ли си тук?", "Никой още не
  е добавял това издание", "добави я ръчно"), never masculine-by-default and no "сам/а" slashes.
- Use the words readers actually use, even loanwords: фенфикшън, **фикшън**, kudos, **Ship**, **WIP**, **DNF**, линк (not "връзка").
  **Фикшън / фикшъни** for one fic and several ("3 фикшъна", „фикшънът“), not „фик / фикове“: nobody in Bulgaria says „фикове“
  (PO, 5 Nov 2026). The genre stays „фенфикшън“. **Фендъм** (not „фандом“), 20 Oct 2026. Discover's "Lively in your fandoms" is **„Горещо в твоите фендъми“** (not the literal „Оживено“). („Връзка“ stays only for an internet connection: „Провери връзката си“.)
- AO3 ratings and archive warnings stay **in English, exactly as on AO3**, so readers match them at a glance; only the headings are
  Bulgarian ("Рейтинг в AO3", "Предупреждения в AO3").

## Logo and tagline (18 Oct 2026, PO)
- **Mark ("I1"):** an open book (outline, ink, with short lines of text on the pages) and two overlapping readers above it,
  mint and pink; the overlap is in ink: two people, one shared story. The app icon is the mark alone.
- **Wordmark:** "Livami" in Cormorant Garamond italic 700 (warm, literary), with the dots of the two i's in mint and pink.
  Stacked (splash, App Store, website, social) and horizontal (header, email signature) versions.
- **Tagline:** "Read it. Find your people. Scream about it!" Kept in English in both UIs. (ami = friend: the name and the
  tagline say the same thing.)
- Colours: mint #3DBE95, pink #FF4F84, ink #1E1328 (dark: #4FD1A6, #FF6B97, #F7EEF3). Design file: "Logo: final".
- Still to do: final vector files with the text converted to outlines, and the 1024 px app icon for Expo.

## Calm theme (18 Oct 2026, design; in v1: PO, 22 Oct 2026)
- **In v1**, built together with the Settings screen (Appearance: Auto · Light · Dark · Calm, remembered per device;
  Auto follows the phone). Screens use colour roles, so Calm is a third palette plus its own cover colours.
- **Name: "Calm" / „Спокойна“** (PO). Profile → Appearance: Auto · Light · Dark · Calm. Not "Easy mode": it should feel calmer, not simpler.
- A muted theme for people sensitive to bright colours, next to Light and Dark. Feedback from a tester: pink and green
  swapping places between cards (pink cover + green progress, then the reverse) is confusing.
- Rule: **one warm beige family only, no pink/green.** Ground #F3F1EC, cards #FBFAF7, ink #2F2A35, covers in sand tones
  (#E3D5C0, #D8C7AE, #CBB9A3), buttons #D8C7AE with ink text, accent text #7A5F45.
- **Every progress bar looks the same:** taupe #8A7258 on a sand track #EAE6DE, never coloured per story.
- Contrast stays WCAG AA or better (body text 13:1, buttons 8:1).
- (A parchment variant was tried the same day and dropped: the PO preferred this beige.)
- **Built (2 Nov 2026).** `calm` in `src/theme.ts` has the same roles as Light and Dark, plus `accent`, `progress` and
  `progressAlt` (the bars; both taupe in Calm). Appearance lives in Profile as a card next to Language (there is no Settings
  screen), stored per device under `livami.appearance`; `isDark` stays true for Dark only. Measured from the hexes: ink on cards
  13.4:1, on the ground 12.4:1, button text on sand 8.5:1. Mood, not copy: the reaction emoji (❤️ …) keep their own colours.
  Non-text marks (spinners, a selected chip's edge, progress fills) use the `signal`/`progress` roles, tested at 3:1 on the
  ground and the cards in all three palettes, because the sand button colour is only 1.4:1 there. Choosing an appearance also
  tells the phone (`Appearance.setColorScheme`), so the keyboard and alerts match; Auto hands control back. The first frame
  waits for the stored choice (no splash hold: `expo-splash-screen` is not a dependency of this app).

## Deleting an account: what happens to comments (19 Oct 2026, PO)
- Required before the App Store (Apple 5.1.1(v): account deletion inside the app) and by GDPR.
- **By default comments stay, anonymised:** the author shows as "Deleted reader" / „Изтрит читател“, with no avatar and no
  link to a profile, so the discussions and the replies of other readers keep making sense (as Reddit and Discord do).
- **Opt-in on the delete screen:** "Also delete all my comments". Each comment's text is then erased and shown as
  "This comment was deleted"; the place in the thread stays, so replies to it still read in context.
- **Book reviews** are treated like comments (anonymised, or erased with the opt-in).
- **Always deleted:** profile, library and progress, ratings, reactions, follows, blocks, notifications, custom covers
  (including the files in Storage `covers/<user id>/`), analytics events, push tokens.
- The screen says plainly, before confirming, what stays and what goes. Deletion cannot be undone.
- How it was built (19 Oct 2026): erasing a book review deletes it (a review is not part of a thread,
  so there is no place to keep). Kept without a name, as before: a story the reader added (other readers
  have it in their libraries), feedback and removal requests they sent (a removal request also loses the
  contact details; feedback keeps its text), and other readers' reply and
  mention notifications from them. Reports the reader filed, or about them as a reader, go with the account; reports about their
  comments stay with the comments. "This comment was deleted" is now also what a comment deleted by its
  author shows. Cover files that can't be removed at deletion are left for a later sweep.
- **Changed 14 Nov 2026 (Terms review, GDPR art. 17 and the content licence): the reader must choose.** The opt-in
  toggle is replaced by a required choice between two radio options, neither preselected: "Keep my comments, shown as
  'Deleted reader'" (replies to them still make sense) or "Erase my comments and delete my reviews". "Delete my
  account" stays disabled until one is chosen; the confirmation step is unchanged. The choice goes to
  `delete_my_account(p_erase_comments)` as the toggle's value did, so the database is unchanged.

## Finishing a WIP fic (20 Oct 2026, PO, from the phone test)
- **"Finished" on a WIP** means "I've read every chapter published so far": progress moves to the last published chapter,
  so those discussions open. The screen says **"You're caught up!"** and does not offer The Epilogue, which opens only
  once the story is complete (spoiler rules 3 and 7).
- On that screen a caught-up reader is asked **"Is the story complete on AO3?"**; yes marks it complete (the same
  caught-up rule and 7-day undo as before) and opens The Epilogue directly. This is the usual case: the reader has just
  read the last chapter of a fic that was added while it was still being written.
- **When someone else marks a fic complete**, everyone with it in their library gets an in-app notification
  "[Fic] is complete. The Epilogue is open." (Notifications list and Home, no push). Built 17 Nov 2026
  (`20261117000200_story_completed_notice.sql`): never to the reader who marked it, never for a hidden fic, names no
  one, opens the fic page. Undo hides it while the fic is ongoing again; marking it complete again shows it again and
  never sends a second one (one notice per reader and fic, so mark / undo / mark can't be used to notify everyone again).
- **Wording on a WIP:** the Finished status reads **"Caught up"** / „Стигнах докрай“ (same status in the database), with
  "Caught up · 16 of 16 chapters" under it. "Chapter 17 is out: I read it" is a secondary button there (you mostly wait),
  and when someone reports a new chapter the fic shows on Home again with "Chapter 17 is out".

## Moderation in v1 (20 Oct 2026, PO)
- **Readers can flag a wrong chapter count** ("Wrong chapter count?" on a book page, with the right number). Once a count is
  set, only a moderator changes it.
- **The PO gets an email** at support@livami.app for moderation work: **at once** for reports and author removal requests
  (Apple expects action on reports within 24 hours), **a daily digest** for feedback and chapter-count requests. Sent by the
  database (pg_net) through an email service (Resend), from an @livami.app address; the API key lives only in Supabase.
- **A minimal "Moderation" screen in the app, admins only:** open items newest first, with one or two actions each
  (report → hide the comment / dismiss; author request → hide the fic / dismiss; chapter count → accept / dismiss).
  Not in v1: stats, history, notes, banning (block and hide comments instead).
- Why v1: Apple requires reporting, blocking and timely action for apps with user content, and the PO moderates from her phone.
- **Built (2 Nov 2026):** `moderation_queue()` and `moderation_resolve(kind, id, action)` (admins only), `feedback.status`
  and the `chapter_count_requests` table (see DATA_MODEL.md). Hiding a reported comment or review also closes every other
  open report on it. The e-mail part is built separately.

## Moderation notices (14 Nov 2026; EU Digital Services Act arts. 16(5) and 17)
- **Hiding a comment or review tells its author**, in the app (notification `content_hidden`): "Your comment in {story}
  was hidden: {reason}. If you think this is a mistake, write to support@livami.app and we'll look again." The report
  reason the moderator acted on is the statement of reasons; the chapter is shown for a comment. It never says who reported.
- **Resolving a report tells the reporter** (notification `report_resolved`): "We reviewed your report about a
  {comment / review / reader} in {story}: {we hid it / we didn't remove it}." Several reports on the same item: one notice
  per report. A report about a reader has no story.
- System notices, not social ones: sent even when the author and the reporter have blocked each other, and they never
  name the other party. They never send a push (pushes stay for replies and mentions). Unread ones also show on Home
  under "From the Livami team" until the notifications list is opened.
- Written by `moderation_resolve` in the same transaction as the decision, so a notice cannot be lost.
- **Not notified:** a fic hidden on an author's removal request (the author wrote in from outside the app and has no
  account to notify; the reply goes to the contact they gave), and the readers who added that fic (they are not the
  provider of the affected content).

## Chapter counts for books (20 Oct 2026, PO)
- No public source gives chapter counts (Open Library and Google Books don't), and editions differ. So:
  1. **The community fills it once per edition** (already: the first reader enters it, everyone after gets it).
  2. **Open Library's table of contents as a suggestion** where an edition has one: the field comes pre-filled
     ("Open Library lists 47 chapters. Is that right?") and the reader confirms or corrects it.
  3. **A seeded list of ~100 popular books** (BookTok / romantasy and Bulgarian bestsellers), researched and reviewed by
     the PO before launch, so the first readers rarely see an empty field.
- **What counts as a chapter:** everything the book presents as its own chapter. The prologue and the epilogue don't
  count (PO, 27 Dec 2026; until then this line said they did, and "Chapter counts suggested" below that they don't).

## Filling in a fic from AO3 (20 Oct 2026, PO)
- Typing a fic's details by hand was the hardest part of the phone test. Livami still **never fetches from AO3** (AO3/OTW
  oppose scraping; its terms bar commercial scraping and disrupting the site).
- **v1: AO3's Share text.** On AO3 the reader taps Share, copies the text and pastes it into the AO3 link field; Livami reads
  link, title, author(s), chapters so far / complete, fandom, rating, archive warnings and the first relationship, and the
  reader checks and adds. A plain link still works as before.
- **With TestFlight: share from Safari to Livami** (share extension): iOS hands over the link and the page title
  ("Title - Chapter 1 - Author - Fandom [Archive of Our Own]"), which fills title, author and fandom.
- Not doing: Livami opening the AO3 page itself (a grey area with AO3, and often blocked).

## Real fics stay out of the repo and AI tools (20 Oct 2026, PO)
- Tests, examples, docs, Trello and conversations with AI tools use **invented** works and authors only. No real fic text,
  summaries, titles or authors are copied into them, and AI tools don't open fic pages on AO3.
- To show a format (e.g. AO3's Share text), replace the title, author and summary with invented ones first.
- Why: authors in the fandom don't want their work fed to AI without consent; Livami is on the authors' side
  ("Authors are welcome here").

## Forgot password: a 6-digit code, not a link (2 Nov 2026, dev)
- "Forgot password?" on sign-in sends a 6-digit code by e-mail; the reader types it into the app with a new password.
  No link: the app has no deep-link handling, and a code also works when the e-mail is read on another device.
- The app says the same thing whether or not an account exists for the address ("If an account exists for this
  email, we've sent a 6-digit code"), so the screen can't be used to find out who reads here. That includes asking
  again too soon: Supabase turns that down only for addresses with an account, so the app shows the same message.
  Server error texts are never shown on this screen.
- The new password follows the sign-up rule (at least 8 characters). Once the code is accepted it is used up: if the
  password can't be saved (refused, offline, server error), the reader is signed out again and asks for a new code.
- Accepted: a reader whose app is killed (or who is offline even for signing out) between the code and the new
  password stays signed in without a new password. They have shown they own the address.
- Out of scope here: sign-up's "This email already has an account" still tells anyone whether an address has one.

## Terms and age: ticked at sign-up (2 Nov 2026, user decision)
- The full terms and privacy policy live on **web pages the app links to** (`TERMS_URL`, `PRIVACY_URL` in
  `src/lib/legal.ts`), so the text can change without an app release.
- **One sign-up step, two ticks**, both needed before Start: "I accept the Terms. I have read the Privacy
  Policy." and "I'm at least {MIN_AGE}", with a note that Livami is for readers aged {MIN_AGE}+. Nothing is pre-ticked.
- **Only yes/no is stored, never a birth date:** the profile keeps the accepted `terms_version`, the server's
  time of acceptance and `age_confirmed` (docs/DATA_MODEL.md, "Terms and age"). Acceptance can't be withdrawn;
  leaving means deleting the account.
- **When the text changes, bump `TERMS_VERSION`** and set `TERMS_EFFECTIVE` (see "Terms changes take effect
  on a date" below). Readers with no accepted version (from before this step) see "Our terms have changed"
  before the app opens, with Accept, Sign out and Delete my account.
- **`MIN_AGE` = 16 is a dev default** pending the PO's call.

## Terms changes take effect on a date; the privacy policy is read, not accepted (14 Nov 2026)
- **The tick reads "I accept the Terms. I have read the Privacy Policy."** (BG "Приемам Условията. Прочетох
  Политиката за поверителност."). A privacy notice is information, not something to agree to (GDPR arts. 7(4),
  13); both links stay next to the tick. This is consent UI, not the terms text, so `TERMS_VERSION` was not
  bumped and nobody is asked again for it.
- **Each version has an effective day, `TERMS_EFFECTIVE`** (`src/lib/legal.ts`, YYYY-MM-DD on the phone's
  calendar). Before it, readers on an older version keep using the app; Home shows "Our terms change on
  {date}" (date in the reader's language) with a link to the Terms, **Accept now** and **Dismiss**. Dismissing
  is remembered on the phone for that reader and that version only (`livami.terms.noticeDismissed.<user id>`
  = the version), never on the server, so another reader signing in on the same phone still sees it. The date
  is spelt from the app's own month names (EN/BG), not the phone's ICU data, which varies between Hermes builds.
  From the effective day on, the "Our terms have changed" gate applies as before.
- **Accept now opens the same accept-terms screen as the gate** (titled "The new terms", with the two ticks
  and "Not now"; opened with no history, e.g. from a link, "Not now" goes to Home): accepting is the same
  explicit act either way, never a single tap on a banner. If the date passes while the screen is open, it
  offers Sign out and Delete my account instead of "Not now", as the gate does. It writes
  the new version, which the database accepts because it sorts after the old one, then returns to Home.
- Readers who never accepted any terms are always gated; new readers accept the current version at sign-up.
- A reader whose accepted version is newer than the build's (accepted in a newer app) is let in: the
  database would refuse going back, so asking again could only fail.
- The gate is decided when the app's root re-renders, so a phone left open across the effective day is asked
  on its next render (sign-in, profile refresh or restart), not at midnight.
- **Versions are `YYYY-MM-DD`, optionally `-suffix`** (`TERMS_VERSION_PATTERN`, checked by a unit test). The
  development placeholder `2026-11-draft` became `2026-11-03`; readers who accepted the draft stay current,
  because `d` sorts after any digit (here and in the database's "C" order), so nobody is asked again and the
  database sees no downgrade. In exchange, the next version must be dated `2026-12-01` or later.
- **The date gate is client-side UX, not enforcement.** It runs on the phone's clock (a reader can set it
  back), only in builds that have it, and the API does not check it: a direct API call, or an old build,
  ignores it. **The proof is the acceptance record**, the accepted version plus the server's time of
  acceptance on the profile; it shows who accepted which version and when, whatever a phone showed.
- **Old builds and newer versions:** a build only knows its own `TERMS_VERSION`, and older builds (before the
  date gate) let a reader in only when the profile's version equals it. A profile on a newer version (accepted
  in a newer build) sends such a build to the gate, and accepting there writes the build's older version,
  which the database refuses as a downgrade, so the reader loops on the gate. Before the first real version
  bump past a published build, the app needs a minimum-supported-build check that asks those readers to
  update (README, "Before launch").

## Library: private by default (PO, 13 Nov 2026)

What a reader has in their library, and how far they are, is visible only to them. The database default was
"public", which let any signed-in reader read every entry, though no screen showed it. Now new entries are
private and existing ones were made private (`20261113000000_private_library.sql`). Counts across readers
(Discover, readers per story) still work through security definer functions. If we ever add public reader
profiles, sharing the library is an opt-in setting there. Decided together with the privacy policy: data
protection by default (GDPR Art. 25), and dark romance readers may not want their shelf seen.

## Legal: operator, age and analytics (PO, 13 Nov 2026)

- The operator ("controller" in the privacy policy) is the PO as a natural person for now; a company can
  replace her later, with a new terms version.
- Minimum age **16**, a self-declared tick (`MIN_AGE` in `src/lib/legal.ts`).
- Analytics stay **on with an opt-out** (legitimate interests); the lawyer confirms the basis. Superseded on 14 Nov 2026:
  analytics are opt-in (below).

## Readers' content stays out of AI tools (PO, 13 Nov 2026)

The terms promise that Livami never sells readers' content or uses it to train AI models. The team keeps the
same rule: readers' comments, reviews, reports and moderation e-mails are never pasted or screenshotted into AI
chats or tools (the same rule as for real fics). When a moderation case needs help, describe it in your own words
without the readers' text or names.

## Explicit works: an 18+ confirmation (PO, 15 Nov 2026)

The minimum age is 16 (`MIN_AGE`), but readers add AO3 works rated Explicit. The first time a reader opens
the **AO3 link** or a **discussion room** (a chapter room or The Epilogue) of a work rated **Explicit**, a
dialog asks (`src/components/ExplicitDialog.tsx`):

- "Explicit content" / „Explicit съдържание“
- "This work is rated Explicit on AO3, and its discussion may include adult content." / „Тази творба е с
  рейтинг Explicit в AO3 и обсъждането може да съдържа съдържание за възрастни.“
- "I'm 18 or over, continue" / „Аз съм на 18+, продължи“ and "Back" / „Назад“.

Continue records the yes on the account (`profiles.adult_confirmed`, a yes/no only, never a birth date) and
then opens the link or enters the room. Back does nothing and the reader stays where they were. The answer
lives on the account, so the dialog shows once per reader, on every device. There is no Profile switch, and the
answer only goes from no to yes: the reader cannot take it back in the app, and nobody can set it for someone
else.

Nothing else is hidden: the story page shows the rating, the archive warnings and the link as before, Discover
and the library are unchanged, and "You finished it!" sends Open on AO3 and Join The Epilogue through the same
dialog. Mature and the other ratings never ask. A room reached some other way (a link, a notification) asks on
the room screen itself, and Back there leaves the room.

**Where it is enforced.** The rooms are enforced on the server: `user_can_access_section`, the single spoiler
wall, also requires the yes for an Explicit fic, so the comments read/insert policies, reactions, @mentions and
push all follow it (admins still get in for moderation and are not asked for rooms; they are asked before the
AO3 link like everyone). The story page's room list (`story_rooms`) still shows a reached Explicit room as open,
marked `adult_only`, with no comment count, so the reader can tap it and get the dialog; the list reloads with
its counts as soon as the reader says yes, on any door of the same screen. The answer is a private profile column, read through `my_profile()`, with
no column grant; the only way to set it is `confirm_adult()`, which sets the caller's own row to yes. The link
is **not** protected by the server: `stories.source_url` stays readable to any signed-in reader through the API.
The dialog is an **in-app** question, backed by AO3's own adult-content interstitial before any Explicit work;
the link only points to AO3. Whether a click-through 18+ confirmation is enough for Explicit works is an open
item for the lawyer (docs/legal/README.md).

If the profile cannot be loaded, the app shows its usual "couldn't load your profile / Try again" screen
(`app/_layout.tsx`). Restoring a backup, loading data with `adult_confirmed = true`, or turning a yes back into
a no on a reader's request needs the `profiles_guard_adult` trigger disabled deliberately for that change
(`alter table public.profiles disable trigger profiles_guard_adult`, then enable it again): the trigger refuses
a new profile at yes, a yes for anyone but the reader, and any yes turned into a no, the database owner included.

**Known limit.** The rating is self-declared: the reader who adds the fic picks it, and its creator can edit it
later, so the dialog is only as strong as that rating (a fic added as Mature never asks). The PO accepted a
click-through confirmation, not age verification.

## Analytics: opt-in (14 Nov 2026)

Recording which features a reader uses reads from and stores on their device, so under ePrivacy art. 5(3) (EDPB
Guidelines 2/2023) the safer basis is consent, not legitimate interests. Analytics are now **off until the reader
says yes**:
- Onboarding has a third box, unticked and not needed to start: "Help us improve the app: count which features get
  used. Never what you read or write." Ticking it stores consent right after the profile is saved.
- The Profile switch "Help us improve the app" shows that consent, off by default; on stores it, off deletes it.
- Consent is a row in `analytics_consents`; the database refuses every event from a reader without one, and the app
  sends nothing unless it knows the reader said yes. Existing readers start without consent, whatever they chose
  before; the old `analytics_opt_outs` table is dropped.
- `sign_up` is now sent from onboarding, after the consent, together with `onboarding_done`: at sign-up itself
  nobody has said yes yet. The admin numbers therefore count only readers who said yes (week-1 return included).
- If saving the consent at onboarding fails, the reader still gets in: no consent is stored, nothing is recorded,
  and they can switch it on in Profile.
- Events recorded before this change (under the old opt-out) are **kept for now**, pending the PO's decision on
  deleting them; the migration leaves `analytics_events` as it is.
- From this change on, the admin numbers (sign-ups, week-1 return and the rest) count only readers who said yes,
  so weeks before 14 Nov 2026 are not comparable with weeks after.

## Suspending a reader (14 Nov 2026)

The terms reserve the right to suspend a reader who seriously or repeatedly breaks the rules.

- **Who and how:** only admins, from the Moderation screen: on a report about a reader, or on a comment or review
  report (then it is the author), *Suspend the reader* asks for a reason and *Lift the suspension* undoes it. The
  reason is required, at most 500 characters, and **the reader sees it**. An admin cannot suspend themselves or another admin (admins are removed by the operator).
  Suspending or lifting does not close the report: hide or dismiss it as before.
- **Logged:** every suspension and lifting is a row in `suspensions` (who, by which admin, when, the reason). Admins
  read it; nobody edits it. It goes with the reader's account if they delete it.
- **What a suspended reader can't do:** comment or edit a comment, react, write or edit a review, rate, report,
  add a story or edit one they added, report a new chapter, finish or reopen a fic, set or ask for a chapter count,
  set a custom cover, open a discussion room nobody has opened yet (a room that exists still opens, for reading), or
  change their username, display name or picture.
- **What they still can do:** read everything they could before, keep their library and progress, follow and mute
  rooms, block readers, delete their own comments, reviews, ratings and account, and **send feedback**: feedback is
  the channel to contest a suspension, so it stays open (as do author removal requests, which are about a fic,
  not about the reader's behaviour).
- **Telling the reader:** an in-app notification (`account_suspended` with the reason and "You can still read, but
  you can't post, react or report until this is lifted. Write to support@livami.app if you think this is a
  mistake."; `account_restored` when lifted), never a push. While suspended, Home shows a banner with the latest
  reason, and a discussion room shows the same explanation in place of the comment box and when a reaction is
  tapped. The admin is never named to the reader. Account notices are system notices, like the moderation notices:
  `my_notifications_v2` returns them (with `suspension_reason`) and the app renders all four kinds in one row component.
- **Deleting the account (GDPR erasure):** a suspended reader can still delete their account, and the suspension log
  goes with it (`suspensions` cascades from the profile). Someone who signs up again with a new account starts clean:
  re-registration is not tracked. If suspended readers start coming back this way, that is a PO decision.
- **`my_notifications_v2` changed shape in place:** it gains the account kinds and the `suspension_reason` column
  rather than a new function version. That is safe only because no app build with #55's `my_notifications_v2` has
  shipped. If #55 ships on its own first, this needs a new function version (`my_notifications_v3`) instead.
- **A comment posted as the suspension lands (accepted):** a comment, reaction or report whose write started just
  before the suspension committed can still go through. This race is inherent and accepted: moderators hide it like
  any other content, and every write after the suspension commits is refused.

## App tests run on our own test stack (14 Nov 2026)

Every app test (Jest with the real database, auth, realtime and e-mail) used to run against one
`supabase start` stack per machine. Parallel agents had to queue for it behind a lock (eight of them
waited an hour), a test run could reset the database under another one, and CI flaked when pulling the
CLI's images ("Rate exceeded").

So tests run on `tools/teststack/`: our own Docker Compose file with the same pinned images as
Supabase CLI 2.121.0, configured as the CLI configures them from `supabase/config.toml`, in up to ten
independent copies (slots) on their own ports. `npm run test:stack` leases a free slot, refills its
tables with the clean migrated data and runs Jest; CI runs the same stack on slot 0 instead of `supabase start`.
Locally nothing in a test run depends on an outside service: the images come from Docker's cache. CI
pulls them from public.ecr.aws on every run (retried with a backoff, as its anonymous pulls are
rate limited).

`supabase start` (`npm run db:start`) is still the stack for development (Studio, Edge Functions) and
still works for `npm test`: the test helpers fall back to its ports and container names. When the CLI
is upgraded, the image tags and service settings in `tools/teststack/` are updated to match it.

## Retention: accounts that never finish signing up (14 Nov 2026)

Signing up creates an account that holds the e-mail address; the profile only exists once the reader
accepts the terms. An account that never gets a profile is **deleted 30 days after sign-up**, by a daily
job (`sweep_profileless_accounts`, see DATA_MODEL.md, "Accounts without a profile"). This is the
retention period the privacy policy states for these accounts. The 30 days run from the later of sign-up
and the last sign-in, so a confirmed reader who signs in but has not accepted the terms yet is not
deleted while they are active. An unconfirmed account still goes 30 days after sign-up: a late e-mail
confirmation after that finds the account gone, and the reader signs up again. The 30 days are set in one place, the
function's default.

Inactive accounts **with** a profile are deliberately **not** deleted, however long they go unused: that
is the PO's call (a reader's library, progress and comments are what they come back for). Readers leave
by deleting their account themselves. Changing this needs a PO decision and a privacy-policy update.

## PO testing round on iPhone (15 Nov 2026)

Decisions from the PO's first test on her own phone. Each ships in its own pull request; this records the choice.

- **A. Progress card on the story page.** A status menu ("Reading ▾") instead of a row of chips; "Chapter N of M"
  with a bar and *Change*, which opens a wheel picker in a bottom sheet with *Done* (no grid of chips); one main
  button "I finished chapter N+1". After it, the new room appears as a glowing card with the discussion icon
  ("Chapter 24 · 3 comments · 2 readers ›") and the button moves on to the next chapter. Chaptered books have no
  page field; pages (same wheel) only for books without chapters.
- **B. Discussions list.** Only rooms you unlocked, newest first: the last **3**, with "All (N) ›" next to the
  heading opening a separate screen with every unlocked room. No row for the next locked chapter (the main
  button already says what comes next); The Epilogue stays at the bottom, locked until you finish. Counts as
  icons (💬 3 · 👤 2), no explanatory text under locked rooms.
- **C. Feedback can get a reply.** An unticked box "I'd like a reply by e-mail" ("Искам отговор по имейл"), with
  the account's e-mail shown under it ("We'll write to …"). Nothing new is collected; the PO answers from
  support@livami.app. The reader picks it for themselves, so it is worded in the first person, like "I accept".
- **D. Moderators.** Only the PO for now. Later 2–3 people with a narrower role: hide comments and reviews on a
  report and accept chapter counts; no feedback (it has e-mails), no Numbers, no fic removals, no roles. Every
  moderator action logged. Not built until needed.
- **E. Books without chapters.** The add form stays "Number of chapters"; a small grey "No chapters?" opens a
  choice: parts, acts (plays), or no division (rooms by blocks of pages). The main path doesn't change.
  The blocks stay at **25 pages**, as the app already had them, not the 50 first discussed: changing the size
  would renumber the rooms of books already added (`section_label` on `stories`, 20261115000400).
- **F. Discover for books, in v1.** "Books | Fanfiction" at the top, shown only to readers who read both;
  readers of one kind see theirs directly. Books start as one "Being read now" list, no genres yet.
  *Built 18 Nov 2026* (`books_being_read`): "Being read now" / „Четат се сега“ lists books other readers have that you
  don't, those someone is reading right now first ("3 reading now"), then, so the list doesn't run dry, the most read
  ("Most read"). Editions in the app's language come first within each; hidden books never show; at most 30. Open
  Library covers where a book has one, else the typographic cover. For readers of both the switch starts on Fanfiction
  (Discover was fanfiction only, so it stays as they knew it) and is remembered on the phone (`livami.discover.kind`),
  like Complete only. A reader of books only no longer sees "Discover is for fanfiction for now". The title search
  stays above both.
- **G. A fic without a link.** If the site doesn't answer, adding falls back to the manual form with the link
  kept; a small grey "I don't have a link" opens the same form. Fics without a link show up in search but not in
  Discover (we can't send readers to the author or match a removal request) until a link is added.
  *22 Nov 2026 (PO):* fics are out of Discover and Livami search for the closed test (`FICS_IN_DISCOVER`), so a
  reader adding a fic by hand who types the same title and author (spelling aside: case, accents, "&", punctuation)
  joins the fic already in Livami and its rooms; close ones are offered as "Did you mean one of these?"; "It's a
  different fic" makes a new one. A reader with a new AO3 link is offered only fics without one, and joining adds
  the link (src/lib/sameFic.ts).
- **The story page follows your own reading, admins included.** Admins open any room from Moderation, but the
  story page showed them every chapter and The Epilogue as open, a spoiler on their own book
  (`20261115000000_rooms_follow_progress.sql`).

## Share a story with a friend (PO, 16 Nov 2026; built 17 Nov 2026)
- "Share with a friend" / „Сподели с приятел“ under the author on every story page opens the phone's share sheet with
  "Come and talk about “…” with me on Livami!" / „Ела да обсъждаме „…“ в Livami!“ and a link to livami.app/s/<id>. One
  story, never the library, and never how far you've read (or whether you read it: the button is on every story page).
  Not shown on a hidden story (only its creator and admins still see one, and the link would open for nobody else).
- livami.app/s/<id> is the site's 404 page (GitHub Pages has no routes): "A friend wants to read this with you",
  "Open in Livami" (`livami://story/<id>`) and "coming soon to the App Store and Google Play". It asks the database
  nothing, so it names nothing about the story; the app shows it, or says it isn't available (hidden, deleted or a wrong
  link: "This story isn't available", no Try again). The page's static title and description are neutral ("Livami"), as
  chat apps preview the link without running its script, and it is `noindex`.
- A reader who isn't in the app yet (signed out, no profile, terms to accept) goes through those screens first; the app
  remembers the story and opens it once they are in.
- Next, once the store accounts exist: Android App Links (`assetlinks.json` with the signing key's fingerprint) and iOS
  Universal Links (`apple-app-site-association` with the Team ID), so the https link opens the app directly.

## Search by ship, with nicknames (PO, 20 Oct 2026; built 17 Nov 2026)
- Discover's search finds fandoms **and ships**: "Search fandoms and ships" / „Търси фендъм или ship“. Results come in two
  groups, FANDOMS and SHIPS. A ship is found by its characters' names ("draco") or by its nickname ("dramione"), in either
  order of the tag. Tapping a ship lists the fics with it that you don't read yet ("FICS WITH …"), most read first; Complete only works there too.
  The count next to a ship is that same number ("all in your library" when it is 0), and a ship whose fics you all have
  says so when tapped. Nicknames match romantic tags ("A/B") only, never friendship tags ("A & B").
- Nicknames live in a table (`ship_nicknames`, about 60 popular ones), so the list grows without a new app version. A
  nickname lists the characters' names; a tag matches when it contains them all.
- Adding a fic: a nickname typed in the Ship field offers the full tag ("Use “Draco Malfoy/Hermione Granger”"): the
  spelling readers already use in Livami (the most used over every row of the nickname). Nothing is offered while no fic
  uses the characters yet: names joined with "/" are not always AO3's tag ("Bucky" vs “James "Bucky" Barnes”) and
  would split one ship into two spellings. (Review of #81, 18 Nov 2026; a PO call if the made-up tag is wanted back,
  then with an AO3 spelling per nickname.)

## Search Livami by title or author (PO, 16 Nov 2026)
- A field at the top of Discover, for every reader (books too): "Search Livami: title or author". It searches only the
  stories readers have already added, books and fics together, and never asks AO3 or Open Library.
- From 3 letters, after a pause in typing, like every search. From 3 letters the results take the place of the rest
  of Discover; with 1–2, Discover stays and "Type at least 3 letters" shows only if the reader presses Search. While
  the next answer loads, the last results stay on screen. Exact titles first, then titles that start with the text,
  then other title matches, then author matches; the most read first. The text is cut at 200 characters.
- Hidden stories never show. Fics without a link do (decision G: in search, not in Discover).
- Nothing found, or at the end of the results: "Add a book" / "Add a fic".

## Rating a book: five stars, halves by a second tap (PO, phone test 16 Nov 2026)
- Five stars on "You finished it!". Tapping a star gives that many; tapping the same star again takes half a star off
  (5 → 4.5 → 5, 1 → 0.5 → 1). The value is written next to them ("4.5 stars", „4,5 звезди“ with a decimal comma).
- Stars use the `signal` colour, outlined when empty, so they show in every palette (Calm's sand would not).
- A screen reader hears each star's label ("Rate 5 stars") and the current value; only the star of the exact value is
  "selected", so 4.5 is never heard as 5.
- A rating can't be cleared from this screen (the lowest is half a star), as before.
- After adding a story its page opens in place of Add; with nothing under Add (a web reload), Home goes underneath.

## Google Books for Bulgarian editions (PO, 19 Nov 2026)
- Why: a probe of 20 well-known books in Bulgarian found 12 on Google Books (title search, Bulgarian editions only) and 3 on Open Library. Classics 6/6, contemporary Bulgarian 5/6, translated fantasy/YA only 1/8. Covers: 4/20.
- Book search asks both sources at once. Cyrillic text lists Google's results first, anything else Open Library's; the same title by the same author is shown once. One source failing is fine.
- The app never calls Google itself: the `google-books` Edge Function holds the key (secret `GOOGLE_BOOKS_KEY`, restricted to the Books API) and needs a reader's session. Google sees our server, not the reader's phone. Only the search text is sent.
- A book found on Google is stored with `source = 'google_books'` and `source_id = '<volume id>#<language>'`, like an Open Library edition. Covers may come from `books.google.com` (the `cover_from_book_sources` check).
- The Privacy Policy (section 5) says so. Translated fantasy/YA still needs another source: issue #92 (Yoan) looks at others; Sofia City Library was asked on 19 Nov 2026.
- Not doing: scraping any catalogue, or pirate sites, even for titles only.

## Headings in Sofia Sans ExtraBold (PO, phone test 20 Nov 2026)
- Replaces Unbounded for headings and titles: it is wide by design, and long titles ("The Colour of Magic") looked stretched.
- `fonts.display` is Sofia Sans ExtraBold 800, `displaySemi` Sofia Sans Bold 700. Headings are 3 px larger than the Unbounded sizes
  (h1 35, h2 22), as for the screen titles on 19 Oct, because Sofia Sans is narrower.
- The character stays in Cormorant Garamond italic for moments (The Epilogue, typographic covers, "You finished it!").
- Sofia Sans is made by a Bulgarian studio and has excellent Cyrillic. `@expo-google-fonts/unbounded` is no longer loaded; drop it
  from package.json with the next dependency update.

## Android keyboard (first tester's report, 27 Nov 2026)
- Android draws the app edge to edge (Android 15+), so the window no longer shrinks for the keyboard and fields low
  on the screen were hidden behind it (sign-in password). `useKeyboardSpace` (src/lib/keyboard.ts) adds space as tall
  as the keyboard under each form's scroll view and scrolls the focused field above the keyboard, on open and when
  moving between fields (Field reports its focus). Sign-in, password reset, onboarding, Add, feedback, authors,
  the epilogue and the room composer use it. iOS keeps KeyboardAvoidingView / automaticallyAdjustKeyboardInsets.

## Web version for iPhone readers (PO, 27 Nov 2026)
- Until Apple approves the developer account, iPhone readers use Livami in Safari: the same app built for the web
  (`npm run web:deploy` = `expo export -p web` + `eas deploy --prod`, on EAS Hosting's free plan at
  livami.expo.app; a custom domain needs a paid plan). They add it to the Home Screen for a full-screen icon.
- Same accounts and database as the apps. No push notifications on the web. `public/index.html` keeps it out of
  search engines (noindex, robots.txt), as we promise authors.
- Checked 27 Nov: the web build bundles and renders sign-in on an iPhone-sized screen with no errors; the screens
  behind sign-in are checked by the PO on her iPhone.

## Import from Goodreads (issue #111; built 27 Nov 2026)
- Profile → Import from Goodreads. The export comes from goodreads.com on a computer, so the import runs in the web
  version (livami.expo.app) there; the apps explain where. A file picker in the apps needs a new dependency: later.
- The reader picks the CSV; it is read in the browser, never uploaded. Shelves read / currently-reading / to-read →
  Finished / Currently Reading / Want to Read (the reader can untick shelves); whole-star ratings; no reviews.
- Match by ISBN, else title + author (series suffix dropped) through the usual book search; one book at a time with
  a pause (Open Library is volunteer-run). Already in the library: skipped. Not found: listed at the end.
- Imported books have no chapter count; the reader sets it on the book's page. Privacy Policy says what is kept.

## Authors who ask not to be listed elsewhere (PO, 27 Nov 2026)
- Some authors' notes ask that their work isn't added to Goodreads, StoryGraph "or similar". We don't read AO3, so
  the Add fic form reminds the reader, every time, to respect that and not add such a fic.
- Open: how common such notes are among testers' fics (ask during the test), whether to ask a favourite author
  directly, and whether fics should get a "just in my journal" mode (no page or rooms for others).

## Android pushes need Firebase (27 Nov 2026)
- Android testers couldn't turn pushes on: Expo's push token on Android needs Firebase Cloud Messaging, and the
  build had no google-services.json. app.config.ts now takes it from the EAS file variable GOOGLE_SERVICES_JSON;
  the FCM V1 key is uploaded to EAS credentials by the PO (README, "Android pushes"). Neither is in the repo.
  The Privacy Policy already names Google (FCM) as the Android push service.
- *27 Nov 2026, later (PO):* the reminder became a required tick: "I checked the author's notes: they don't ask to
  keep this work off other sites". And an author can ask for **all their works** with just the author name: once
  the PO checks it, Hide puts the name on `hidden_authors`, hides every fic under it and a trigger refuses new
  fics under it (case and spaces aside). Migration 20261128000000.

## Chapter counts suggested (PO, 28 Nov 2026)
- Looking every chapter count up by hand is tiresome. Neither book source gives one, so under the chapter field
  (Add a book, add by hand, and a book's page while its count is missing) Livami suggests, with where it comes from:
  the count other Livami readers set on the same work (another language or edition) or the same title and author;
  and the most common chapter count among Open Library's tables of contents for the work, where libraries catalogued
  one. Prologue, epilogue and front/back matter don't count. A tap fills the field; the reader checks their copy.

## Listened to (PO, 28 Nov 2026)
- "I listen to it as an audiobook 🎧" (books) / "…as a podfic 🎧" (fics) on a story's page, in Your library.
  `library_entries.listened`, private like the rest of the entry; the library row shows a headphones icon. Rooms,
  chapters and progress are the same as for reading. Migration 20261128010000.

## Library: manual order (PO, 1 Dec 2026)

Readers asked to arrange their books and fics by hand. The library has two orders, chosen with chips under the status filters and remembered on the device: **Recent** (last changed first, as before) and **My order**. "Arrange" turns on drag and drop (below); it switches to My order and the All filter, since moving within a status filter would leave the hidden ones' places unclear. Books and fics are arranged separately.

- `library_entries.position` (null = never arranged). New books have no position, so they show **on top** in My order, newest first, until moved.
- `set_library_order(story_ids[])` saves the whole list top to bottom; security invoker, so RLS limits it to the reader's own entries.
- Moving a book is not an update: trigger `library_entry_reorder_keep_time` puts back `updated_at` when only `position` changed, so Recent and Home's "Continue reading" are not reshuffled by arranging.
- Drag and drop (PO, 1 Dec 2026, replacing the first version's ↑/↓ buttons): while arranging, rows are compact and each has a handle ≡; hold it and drag the row, the others move aside, and the page doesn't scroll meanwhile (`src/components/ArrangeList.tsx`). Built on React Native's PanResponder and Animated, so no new dependency and the same on Android, iPhone and the web. Screen readers get "Move up" / "Move down" actions on the handle. No auto-scroll at the screen edge yet: compact rows keep about ten on screen.

## Share a list from the library (PO, 27 Nov 2026)

"Share this list" under the library shares what the screen shows (books or fics, the current status filter, the current order) as plain text through the phone's share sheet. Each line has the title, the author and the Livami link (livami.app/s/<id>), so a friend with Livami opens it and adds it; a fic also has its AO3 link. Never progress, ratings or reviews. At most 100 per message. On a computer's browser without a share sheet the text is copied instead.

## Goodreads import in the apps too (PO, 1 Dec 2026)

The import (Profile → Import from Goodreads) now works in the Android and iPhone apps, not only in the web version: "Choose the file" opens the phone's file picker (`expo-document-picker`, read with `expo-file-system`). The export itself is still made on goodreads.com in a browser (goodreads.com/review/import → Export Library); on a phone, the browser's desktop site may be needed. Needs a new app build (native module).

## Fixes without a new build (PO, 1 Dec 2026)

Production builds now have the EAS Update channel `production` (eas.json). A change only to the app's code (screens, texts, logic; no new native library, no app.json/app.config change) reaches installed apps with `npm run update:prod`: no build, no Play review. The update applies to builds with the same app version (runtime policy `appVersion`, now 0.1.0), and readers get it the next time they open the app (it loads in the background, then applies on the following start). New native libraries or permissions still need a build. Builds made before this change have no channel and only get fixes through a new build.

Drag and drop on the web: the handle has `touch-action: none` (and no text selection), because Safari otherwise scrolled the page under the moving row and then cancelled the drag. A cancelled drag (the system took the touch) now puts the row back instead of saving where it happened to be.

## Goodreads import skips fics (PO bug report, 1 Dec 2026)

Fics shelved on Goodreads came in as books. Goodreads has no "fanfiction" type, so a row counts as a fic when its Publisher is a fanfiction site (Archive of Our Own, AO3, FanFiction.net, Wattpad…) or the reader's own shelves say so (fanfic, fanfiction, fics, ao3…). Those rows are never searched for or added; the result lists them and says to add them under Fanfiction with their AO3 link (with the author checkbox). Fics with neither sign can still slip through; the reader removes them from the library.

## Goodreads import doesn't double books (PO bug report, 1 Dec 2026)

Imported books doubled ones already on Livami (added by hand), and the copies had no chapter count. Now, for each row: a book already in the reader's library with the same title and author (series dropped, author by surname) counts as "already there" and isn't even searched for; otherwise, after the search, a book already on Livami with that title and author is used, whatever its source, preferring one with a chapter count, so the reader joins its rooms. Only when there is none is a new book created. A hand-added book under a different title (a translation, a nickname like "ACOTAR") can still double; the reader removes the extra one.

## Story page: other readers (tester request via the PO, 2 Dec 2026)

Under the title and chapter count, before "Wrong chapter count?": "3 other readers are reading it now", else "2 other readers have it in their library", else (to someone who has it) "Only you so far. Share it with a friend!". So a reader knows whether they're alone and whether a discussion can start. RPC `story_readers(story_id)` (security definer): counts only, never who, the caller not counted, nothing for a hidden story. The same kind of numbers Discover already shows. If the count can't load, the page opens without it.

## Answering a reply (PO, 2 Dec 2026)

Replies had no "Reply", so readers answered them with a new comment and the conversation split. Now every comment has "Reply". Threads stay one level deep: answering a reply adds to the same thread and starts the text with "@name", so that reader gets a mention notification (and the thread's starter a reply notification, as before). No database change.

## Reviews say where the conversation is (tester via the PO, 2 Dec 2026)

A tester tried to answer someone's review. Reviews stay one-way; instead the review field's placeholder says "To talk with other readers, go to The Epilogue", and under REVIEWS on a book's page a line says reviews can't be answered and points to The Epilogue once you've finished the book.

## Ratings vs reviews on a book's page (PO, 4 Dec 2026)

"★ 4.3 · 3 ratings" with nothing under REVIEWS looked broken: most readers leave stars without words. The line now also counts the written reviews ("· 1 review") when there are any, and an empty REVIEWS says "No written reviews yet: so far readers have left only stars."

## Listened, when adding (PO, 4 Dec 2026)

Adding a book heard on Storytel had no way to say so: "I listen to it as an audiobook 🎧" was only on the story page. The add screen now has the same switch under "Add it as" (books and fics, "podfic" for fics), worded "I listened to it…" when adding as Finished. Saved right after the book is added; best effort, like the fandoms.

## Goodreads fics: one tap to add each as a fic (PO, 4 Dec 2026)

Fics still don't come in from Goodreads in bulk (their authors' wishes, and each fic needs its AO3 link and the "I checked the author's notes" box). But each skipped fic in the import's result now has "Add as a fic →", which opens Add → Fanfiction with its title, author and shelf (as status) filled in; the reader adds the AO3 link (or "I don't have a link") and confirms, as for any fic.

## Home: books or fics on top (PO, 4 Dec 2026)

Home still shows first the kind read most recently (20 Nov 2026), but the second group's header has "Fics on top ↑" / "Books on top ↑", which pins that kind first. Remembered on the device (`livami.home.first`), like the library's order.

## Shared links open the web version first (PO, 4 Dec 2026)

livami.app/s/<id> only offered "Open in Livami" (livami://), which on an iPhone or without the app goes nowhere, so the page seemed stuck (opened from Messenger). The page's main button now opens the story in the web version (livami.expo.app/story/<id>), with a smaller "I have the Android app: open it there" link. The web version recognises its own story links like the others, so a friend who signs up first is taken to the story afterwards.

## Covers for everyone (PO, 4 Dec 2026)

A published book added by hand has no cover for anyone, and a reader's own cover stays private. Admins can now give a **book** a cover every reader sees: on the book's page, pencil → choose their own cover as usual → "Admin: use this cover for everyone" (and "Admin: remove the cover for everyone"). The file goes to the public Storage bucket `public-covers` (admins only can add or remove files, named `<story id>-<suffix>.jpg|png|webp`); `set_public_cover(story, file)` (admins only, books only) stores `livami-cover:<file>` in `stories.cover_url`, and the app turns it into the bucket's public link. Never for fics: their art is someone else's (fanart). Use the publisher's cover of the edition, as Open Library and Google Books do.

## The site points iPhone readers to the web version (PO, 14 Dec 2026)

The App Store is not in sight (Apple's enrolment is stuck), so livami.app no longer says "Coming soon to the App Store and Google Play". Its main button opens the web version (livami.expo.app), with how to add it to a phone's home screen; "Coming soon to Google Play" stays until the Play release.

## Readings: dates and rereads (PO, 16 Dec 2026)

Each time a reader finishes a story is a **reading** (`readings`), with when they started and finished it, so rereads count and the year-in-reading summary knows what was read when. A reading is recorded when a library entry becomes Finished. Its date is today only when we see the reader finish (an entry going from another status to Finished); a story added straight as Finished was read some time before, so its date is left unknown, and existing entries are filled the same way (dated only if they passed through Reading here). The first start date is used only for the first reading.

On the story page, "My readings" lists them (first read, reread 1, …) with "Change dates", "Delete" and "I read it again" (finished today by default). Days are typed day first (14.12.2026) or as 2026-12-14; no date picker, which would need a new native build. A Goodreads import puts "Date Read" on the book's reading and adds the other times from "Read Count" (at most 20) undated. Readings are private and go with the library entry.

## Year in reading (PO, 16 Dec 2026)

Profile → "My year in reading" shows one card made to be screenshotted and posted: stories finished that year (books · fics), pages of the books whose page count we know, fic chapters, rereads, the busiest month, the most-read fandom, the longest book, the ones loved most (5 stars or favourite) and every cover. It counts readings by their finish date (docs: "Readings: dates and rereads"), so undated ones are in no year; the screen says how many and where to add their dates. January opens on last year, the rest of the year on this one; chips switch between years that have readings. "Share as text" shares a one-line summary with a link to livami.app. No new data: it is read with the reader's own session from their readings, ratings and favourites, and nobody else can see it.

## Reading journal: notes and quotes (PO, 16 Dec 2026)

Readers asked for somewhere to keep quotes; the journal also holds notes. On a story in your library, "My journal" (under the discussions) keeps notes and quotes, each for a chapter (or part, act) or for the whole story, with an optional page for a quote. A new entry is about the chapter being read (the one after the last finished), or the whole story once it is finished; the reader can change it. Entries are grouped by chapter, the whole story last; quotes show in the serif italic.

They are **private**: only their author reads or changes them, admins included (`journal_entries` policies), and an entry can only be written about a story in your library. They go with the account. Sharing a quote with readers who reached its chapter is a later step: shared text has to be reportable and moderated like comments. Next: start/finish dates with rereads, then a year-in-reading summary.

## Livami on Google Play (PO, 17 Dec 2026)

Livami is live on Google Play (app.livami) since 17 Dec 2026. livami.app's main button is now "Get it on Google Play", with "Open in your browser" beside it for iPhone and computers; the shared-story page mentions Google Play too. No App Store promise until Apple's account is approved.

## Biblioman (PO, 20 Dec 2026)

Biblioman (biblioman.chitanka.info), the Bulgarian book catalogue, let us use its data (9 Dec) and on 20 Dec told us how: JSON by adding `.json` to an address; at most 3-4 requests per 10 seconds; `please` in the query string passes their Cloudflare bot check (their own instruction); keep covers on our side so we don't load their server; credit "Данни: Библиоман" with a link to the edition. Chapters there are free text, so the reader still gives the chapter count. A daily dump of their database exists, for when search volume outgrows the request budget.

How we keep to it:
- The app never calls Biblioman. The `biblioman` Edge Function does, with a User-Agent saying who we are, and only for Cyrillic text or an ISBN (Biblioman has Bulgarian editions only). A Goodreads import never asks Biblioman: it would use up the budget readers need.
- **Budget:** one shared budget for all readers, 3 requests per 10 seconds (`biblioman_take_slot`, under an advisory lock). When it's used up, the search shows the other sources' results and says nothing.
- **Cache:** each search's answer is kept for a week (`biblioman_cache`), so many readers searching the same title cost Biblioman one request.
- **Covers:** search results show no Biblioman cover. When a reader adds a Biblioman edition, the function copies its 300px cover once into the public-covers bucket (`<story id>-bm.<ext>`, `livami-cover:` like an admin cover). If the budget is used up it tries once more a few seconds later; otherwise the book keeps its typographic cover.
- **Credit:** "Данни: Библиоман" / "Data: Biblioman", linking to the edition, on the confirm step and on the story page of every Biblioman book.

A Biblioman edition is always Bulgarian (source_id `<id>#bg`; the language choice is hidden). Search order: for Cyrillic text Biblioman, then Google Books, then Open Library; the same title by the same author is shown once, from the first. The privacy policy says the search text goes to Biblioman from our server only.

## Preview web deployments can search (PO, 26 Dec 2026)

The PO tests a release on a preview web deployment first (`npx expo export -p web && npx eas-cli deploy`, without `--prod`: https://livami--<id>.expo.app). The google-books and biblioman functions only answered browsers from livami.expo.app, so search found little there. They now also answer `https://livami--<id>.expo.app` (our project's own preview addresses) and still nobody else (`allowedOrigin`).

## Biblioman: cover and chapters on the confirm step (PO, 27 Dec 2026)

Testing on the preview, the PO found a Biblioman edition showed no cover and suggested no chapter count before adding. Now:
- **Cover:** opening an edition asks the function for a preview (`{ preview: <Biblioman id> }`). It copies that edition's cover from Biblioman to our public-covers bucket once, as `bm-<id>.<ext>`, and the confirm step shows our copy; the phone still never loads Biblioman. When the book is added, the function copies `bm-<id>` inside our storage to the story's own `<story id>-bm.<ext>`, so Biblioman is asked once per edition, however many readers open or add it. Both still come out of the shared budget of 3 requests per 10 seconds.
- **Chapters:** Biblioman's table of contents is free text. When its lines are plainly chapters ("Глава 1", "Глава първа", "Chapter 3", or lines that are only a number or a Roman numeral), at least 3 of them, the count is suggested as "N · по съдържанието в Библиоман", after other Livami readers' count. Collections and essays (named lines) suggest nothing; the reader always checks it.

Fix (27 Dec 2026): cover downloads from Biblioman now also carry `?please` (their bot check stopped them without it), and the search cache key is versioned (`v2:`) so answers kept from before the chapter suggestion aren't served without it. The function logs why a cover couldn't be copied. The search footer credits Biblioman too.

Fix (27 Dec 2026, issue #163): the cover still didn't show.
- **Address:** a cover is downloaded as `<its address>/cover.<ext>?please`. Biblioman answers 404 to `….300.jpg?please` and 403 (the bot check) without `please`; its own pages always put a file name after the size, and any name works.
- **Budget:** the search answer already has the cover's address, so it is kept with the answer (`biblioman_cache`, key version `v3:`, never sent to the app) and a preview costs one request instead of two. An edition known to have no cover costs none. When the budget is used up the function says `busy`, and the app asks up to 4 times, 3.5 seconds apart, which outlasts the 10-second window.
- **On the book's page:** adding waits up to 3 seconds for a cover already on screen to be copied to the story, so its page opens with it.
- **Slow typing:** a pause after each letter spent the budget on "Вре", "Врем"…, and the whole title then found nothing on Biblioman. Biblioman is now searched after a 1-second pause (the other sources still after 350 ms; a pasted ISBN at once) and, like covers, asked again while the budget is used up. The other sources' results show meanwhile and Biblioman's editions join the list, first for Cyrillic text; "No books found" waits for Biblioman too.

## Biblioman: chapters and parts from the contents (PO, 27 Dec 2026, issue #163)

The first version recognised only "Глава 1" and bare numbers. Measured on 215 real tables of contents it suggested a count for 32 books; now for 85 (56 in chapters, 29 in parts). `contentsOf` in `supabase/functions/biblioman/biblioman.ts`:
- **Chapters:** lines named "Глава" either way round ("Глава трета", "3 глава"), or numbered lines with a title ("III. Вратата"). Numbers in digits, Roman or words. Chapters numbered again in each part are added up. Prologue, epilogue and front matter don't count.
- **Parts:** when only parts are listed ("Част първа"), or when sections that are only numbered are 50 pages or longer on average, "5 parts" is suggested, never "5 chapters". One tap fills the number and switches the division to parts.
- **Nothing** rather than a wrong count, because the count makes the book's rooms: when a number is missing or can't be read, when the list is shortened with a "…" line, for anthologies, for titles without numbers, and for parts whose own chapters are listed without numbers.
- **On a book's page** (added as "Want to read", no count yet) the same suggestion shows. The function answers `{ contents: <Biblioman id> }` from the week's kept answers, or with one request, kept too. `set_book_chapter_count` takes what is counted (`p_label`), so parts can be saved there.
- Other readers' counts are suggested only from books split into chapters: "5" from a book in parts is not 5 chapters.
- A book in parts or acts now says so around its count too ("5 parts", "Wrong number of parts?", "Finish part 1…").

## Books without a chapter count: filled in by hand (Yoan, 27 Dec 2026, issue #163)

Issue #163 proposed a paid AI search for counts no source has. **Not doing it:** the app is free and makes no money. Instead a reader says they don't know, and we fill the count in ourselves.
- **Adding a book:** "I don't know how many" under the chapter field. The book is added without a count, also as Reading now or Finished, which used to need one. The same link is on the page of a book without a count.
- **What is stored:** a row in `missing_chapter_counts` (book, reader, time), at most 20 a day per reader. No status: a book waits as long as it has no count, so a reader who sets it also takes it off the list.
- **Admins:** Profile > Moderation > "Books without a chapter count", the most waited for first, with how many wait and never who. "Search the web" only opens a search in the admin's browser; the app fetches nothing. The count can be chapters, parts or acts, and shows for everyone at once.
- **Digest:** the daily moderation e-mail lists new ones that still have no count.
- **Finished readers** move to the end of the book when its count is set. Everyone else stays where they were.

## Moderator: hide or delete a book (PO, 27 Dec 2026)

The PO thought she had added the same book twice and wanted to delete one. On every story page an admin now sees a "Moderator" card: who added it and when ("You added it" when it was her), how many have it in their library, and how many comments and reviews it has (`admin_story_facts`, admins only). Two actions, both asked again inline:
- **Hide** (and show again): `stories.is_hidden`, which admins could already set. Readers who have it keep it; nobody new finds it. For a duplicate others already read.
- **Delete for good** (`admin_delete_story`): only while nobody else has it in a library and nothing was written about it; otherwise the database refuses and the card explains why. Deleting would take others' progress, journal and readings with it.

Merging two duplicates that both have readers (moving their progress and discussions to one) is a later step if it's needed. Readers can already take any story out of their own library (status menu → "Remove from my library", PO 27 Nov 2026).

## Year in reading: a nicer card, sharing it as an image, goals, and a Home banner (PO, 27 Dec 2026)

- **Card:** its own colours in every theme (plum night with a pink and a mint glow, the icon's two dots), text centred, one section per kind: Books (count, pages, longest, covers), Fanfiction (count, chapters, most-read fandom, covers), Highlights (busiest month, rereads, loved most).
- **"Loved most"** is what the reader finished that year and rated 5 stars or marked favourite.
- **Share as an image:** on the web the card is drawn on a canvas as a 1080×1350 PNG (a 4:5 post) and shared with the browser's share sheet, or downloaded on a computer. A cover from a site that doesn't allow drawing it is replaced by a title tile. The apps can't make the image yet: it needs a native module (react-native-view-shot, expo-sharing) in a new build. Until then they share the text and suggest a screenshot.
- **Reading goals (optional):** under the card, "Reading goals for <year>": books and fics, either, both or neither (`reading_goals`, private). The card shows "18 of 24 · goal" with a bar, or "Goal of 24 reached! 🎉". In December next year is in the year chips too, to set its goals.
- **Home banner:** from 1 December to the end of January, under the greeting: "Your <year> in reading is ready ✨" → See my year, once the reader finished something with a date that year. "Not now" hides it for that year on this device.

Changes the same day (PO): one **Share** button instead of two (the image where the browser can share or save one, with the text alongside; otherwise the text, plus the screenshot hint in the apps); a short pink line between "My <year> in reading" and the count, on the card and the image; "Not now" on the Home banner hides it only until the app is opened again, so readers keep finding it (from 1 December to 31 January, like the yearly recaps of other apps).

Fix (27 Dec 2026, PO's test on Facebook): sharing the year on the web shares the **image alone**. With the text and its link alongside, Facebook made a link preview ("LIVAMI.APP Livami") instead of posting the picture, and Stories weren't offered. The image says livami.app itself. livami.app and its shared-story page now have a link preview (Open Graph: title, description, `site/og.png` 1200×630), so a pasted link shows the Livami card instead of a bare title.

## Locked fics: only for logged-in AO3 users (PO, 22 Nov 2026; built 28 Dec 2026, issue #115)

Some authors lock a work on AO3 so it isn't seen outside it. Livami never asks AO3 (no scraping), so the reader says so when adding a fic: **Yes / No / Not sure**, No by default. "Not sure" counts as locked: safer for the author, and easy to change (Yoan, 28 Dec).
- **One story, shared rooms.** Only readers who added a locked fic, and moderators, see its title, author and page. It is never in Discover, Livami search, "Did you mean…?", ship or fandom search, or counts. The database enforces it (`stories_read`), so it holds when `FICS_IN_DISCOVER` is turned on again.
- **Getting in:** by adding the fic with its AO3 link (`join_locked_fic`). Pasting the link shows the usual empty form and doesn't say the fic is here. A story id is not enough. We can't check that the reader has an AO3 account.
- **Marks:** each reader changes only their own, on the fic's page. It stays locked while anyone's mark remains. A mark outlives its reader's account and library entry, so leaving never exposes a fic.
- **Moderators** can lock a fic, keep it visible, or go back to the readers' marks (story page → Moderator). Hide and removal requests stay as they are.
- **Sharing:** no "Share with a friend" on a locked fic, and "Share this list" leaves it out.
- **Friends and reading groups** (1 Jan 2027, proposed by Yoan, for the PO to confirm): a friend or group member sees a locked fic only after adding it themselves. A friend's page leaves it out. A group can read one, but has no link to share, and an invite shows only once the friend has added the fic: joining puts the story in the library, which would open it. The member who invites isn't told who has the fic, since libraries are private; the group's page says how it works.
- **Limits:** fics added before this start visible until a reader marks them. A locked fic added without a link can't be matched, so a second reader gets their own copy.

## Friends (PO, 29 Dec 2026)

"Friends like in Goodreads." Mutual: one reader asks, the other accepts (Accept / Decline); either can unfriend, and
the asker can take back an open request. Found by **username or name** (Profile > Friends, at least 2 letters, at
most 20 results) or through an **invite link** (livami.app/f/<16 letters/digits>, "Share my link"): opening it and
tapping Accept makes you friends at once, since sending the link was the inviter's yes. "New link" makes the old one
stop working. At most 50 open requests per reader. Blocking ends a friendship and hides you from each other's search.

What a friend sees is each reader's choice (Profile > Friends > "What friends see"), and nothing at all to anyone who
isn't a friend:
- **Books** (on by default): reading now and how far, finished (with the last date read) and book ratings.
- **Fanfiction** (off by default, for dark romance readers' privacy): the same; fic ratings stay private, as always.
- **Goals** (on by default): this year's reading goals and how many were finished (fic numbers only if fics are shared).

The library stays private ("Library: private by default"): friends read it only through `friend_profile()`, which
applies these choices and never shows hidden stories. The Profile tab has a Friends button that shows open requests
("Friends · 2 requests"). No push for requests yet. Privacy policy: a "Friends" row, and sections 2, 8 and 13.
Migration `20261230000000_friends.sql`.

## Book from a cover photo (PO, 30 Dec 2026)

Add > Book > "📷 Find by cover photo": the reader picks a photo or screenshot (photo library, so it works over the air
with the permission the app already has; no camera button yet). The app makes it ~1000 px JPEG and sends it to the
`read-cover` Edge Function, which asks **Claude** (Anthropic API, `claude-haiku-5-5`, secret `ANTHROPIC_API_KEY`)
for the title, author and any visible ISBN. Chosen over Google Cloud Vision: Vision only returns text, Claude also
tells title from author and reads Cyrillic and decorative cover fonts.

What was read fills the usual search (ISBN if read, else title + author), so the reader picks a real edition with its
cover and chapters; "Add it by hand" opens with title and author filled in. When the book has no cover, "Use my photo
as my cover (only you see it)" is on by default and the photo becomes the reader's custom cover.

Costs: 20 reads per reader per day, 300 for the app (`cover_read_take`, table `cover_reads`: who and when, rows
cleared after two days; never the image). The image is not stored or logged. Privacy policy: Anthropic as a processor
(section 4), a "Cover photos" paragraph (section 5) and section 7. Migration `20261231000000_cover_reads.sql`.

## Read together (PO, 30 Dec 2026)

"Invite a friend to read together." A **reading group** is up to 10 readers of one story (one edition) with their own
chapter discussions. Started from the story page ("Read together with friends"); members invite **friends** (they
get a notification and a push, and accept or decline) or share the group's **link** (livami.app/g/<token>; opening it
and tapping Join is the yes, unless someone in the group blocked you or the group is full). Joining puts the story in
your library (currently reading) if it isn't there.

The group's discussions are the story's usual rooms with the group's own comments: same spoiler wall (a chapter's
group comments open when you reach it), shown in the room as "🔒 Your reading group" with a link to the public
discussion and back. Comments carry `group_id`; only members read or write them (row policies), replies stay in their
thread's group, public room counts and "N new comments" hints leave other groups out, and mentions or replies in a
group never reach outsiders. A new group comment notifies the other members who can open that chapter
(`group_comment`, pushed and bundled like replies). We don't show who is on which chapter (PO chose discussions and
notifications only). When the last member leaves (or deletes their account), the group and its comments are deleted.
Limits: 10 readers counting open invites, 30 groups started per reader. Privacy policy: a "Reading groups" row, and
section 8. Migrations `20261231100000_read_together_types.sql` (enum values) and `20261231100100_read_together.sql`.
Built on Friends (#172).

## "TBR" instead of "Want to Read" (PO, 31 Dec 2026)

The want_to_read shelf is called **TBR** in both languages: the word booktok and fic readers use. Where a reader picks a
status for a new book it says "TBR (to be read)" / "TBR (за четене)", so newcomers learn it once. Goodreads texts keep
Goodreads' own shelf name ("Want to Read"), since that's what readers see there.

## One menu for the book (PO, 1 Jan 2027)

The story page had grown long. "Share with a friend", your own cover (the pencil on the cover) and "Wrong chapter
count?" now sit in one menu: the "⋯" at the top right of the title ("Book options" → "This book" / "This fic").
What stays on the page: cover, title, author, source credit, chapter count, other readers. A reading group's page
shows its members with inviting right under them, then the latest three rooms you reached with "All (N)" for the
rest, like the story page.

## Goodreads import: no doubles (PO, 2 Jan 2027)

After importing, some books appeared twice. A second import started while one was running (a double tap, or leaving
the screen and coming back) read the library before the first had added anything. Now only one import runs at a
time in the app ("An import is already running"), and the library is read afresh before each book, so one added
meanwhile (another device, a repeated row) is skipped as "already there".

## Group chat (PO, 1 Jan 2027)

A reading group also needs a place for everyday talk ("who's where", "Thursday?", "that cover!"), which the
chapter rooms aren't for. Dropping the chapters for a club would bring spoilers back (members read at different
speeds), so the chapters stay and each group gets one **💬 Group chat** at the top of its page, open to every member
whatever chapter they're on, with the reminder "No spoilers here: plot talk goes in the chapter's discussion".

It's a discussion of kind `club` (one per story) whose comments always carry a group's id: only that group's members
read or write them, and a `club` comment without a group is refused (no public chat). New comments notify the other
members like any group comment ("…wrote in your reading group · <book> · The group chat"). An option for clubs that
read at the same pace ("all chapters open in the group") is possible later. Migrations
`20270101000000_group_chat_kind.sql` (enum value) and `20270101000100_group_chat.sql`.
