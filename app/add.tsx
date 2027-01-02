import Feather from '@expo/vector-icons/Feather';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceList, Sheet } from '@/components/Sheet';
import { BibliomanCredit } from '@/components/BibliomanCredit';
import { ChapterSuggestions } from '@/components/ChapterSuggestions';
import { Checkbox } from '@/components/TermsConsent';
import { Button, Card, Chip, ErrorText, Field, T, Toggle } from '@/components/ui';
import { track } from '@/lib/analytics';
import { parseAo3Share } from '@/lib/ao3Share';
import { addFavouriteFandom, shipForNickname } from '@/lib/discover';
import type { BookForSuggestions } from '@/lib/chapterSuggestions';
import { findFicMatches } from '@/lib/sameFic';
import { statusKey } from '@/lib/library';
import { chaptersError, finishStory, setListened } from '@/lib/story';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useLookup } from '@/lib/useLookup';
import { bibliomanDelay, bibliomanPreviewCover, guessLanguage, isbnOf, keepBibliomanCover, normaliseAo3Link, searchBiblioman, searchBooks, searchDelay, stillFitting, withBiblioman, type BookResult, type BookSource } from '@/lib/sources';
import { askForCount } from '@/lib/missingCounts';
import {
  AO3_RATINGS,
  AO3_WARNINGS,
  addToLibrary,
  createBook,
  createFic,
  createManualBook,
  setFicLink,
  setFicLock,
  findStory,
  type BookLanguage,
  type SplitKind,
} from '@/lib/stories';
import type { LibraryStatus, Story, StoryKind } from '@/lib/types';
import { RATING_LABEL, WARNING_LABEL } from '@/lib/ao3Labels';
import { coverColor, softShadow, space, useTheme } from '@/theme';
import { useT } from '@/i18n';
import { useKeyboardSpace } from '@/lib/keyboard';
import { uploadCover } from '@/lib/covers';
import { pickCoverPhoto, readCover, ReadCoverFailure, searchTextOf, type CoverPhoto } from '@/lib/readCover';

type Translate = ReturnType<typeof useT>;

export default function AddStory() {
  const { c, fonts } = useTheme();
  const t = useT();
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ kind?: StoryKind; q?: string; title?: string; author?: string; status?: LibraryStatus }>();
  const [kind, setKind] = useState<StoryKind>(
    params.kind ?? (profile?.reads_books === false ? 'fanfic' : 'book'),
  );

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const kb = useKeyboardSpace(scroll);
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.ground }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingVertical: space.s, backgroundColor: c.band }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('add.close')} onPress={() => router.back()} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="x" size={24} color={c.ink} />
        </Pressable>
        {/* Screen titles are Sofia Sans (DECISIONS, "Fonts"): Unbounded ran off the screen in Bulgarian. */}
        <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 24, color: c.ink }}>
          {t('add.title')}
        </Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} onScroll={kb.onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l, paddingBottom: space.xxl + kb.bottom }}>
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <View style={{ flex: 1 }}>
              <Chip label={t('add.kindBook')} active={kind === 'book'} onPress={() => setKind('book')} big />
            </View>
            <View style={{ flex: 1 }}>
              <Chip label={t('add.kindFanfic')} active={kind === 'fanfic'} onPress={() => setKind('fanfic')} big />
            </View>
          </View>
          {kind === 'book' ? (
            <AddBook initialQuery={params.q} />
          ) : (
            <AddFic initial={{ title: params.title, author: params.author, status: params.status }} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * Status for the new library entry: most people add what they're about to read, but a book read
 * long ago (or dropped) belongs on the shelf too (PO, phone test 20 Oct 2026). On Hold is for
 * fanfiction only, as on the story page; on a WIP fic Finished reads "Caught up".
 */
function StatusPicker({
  value,
  onChange,
  kind,
  wip = false,
  listened,
  onListened,
}: {
  value: LibraryStatus;
  onChange: (s: LibraryStatus) => void;
  kind: StoryKind;
  wip?: boolean;
  /** Audiobook / podfic (PO, 4 Dec 2026: adding a book heard on Storytel had no way to say so). */
  listened: boolean;
  onListened: (listened: boolean) => void;
}) {
  const t = useT();
  // Switching to WIP after picking Finished: back to Currently Reading, the status a WIP reader keeps.
  useEffect(() => {
    if (wip && value === 'finished') onChange('currently_reading');
  }, [wip, value, onChange]);
  // No On Hold, and no Finished on a WIP (PO, 22 Nov 2026): see STATUSES on the story page.
  const options: [LibraryStatus, string][] = [
    ['currently_reading', t('add.statusReading')],
    ['want_to_read', t('add.statusWant')],
    ...(wip ? [] : [['finished', t(statusKey('finished', { kind, status: 'completed' }))] as [LibraryStatus, string]]),
    ['dnf', t('library.status.dnf')],
  ];
  return (
    <View style={{ gap: space.s, marginTop: space.m }}>
      <T v="label">{t('add.statusLabel')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {options.map(([s, label]) => (
          <Chip key={s} label={label} active={value === s} onPress={() => onChange(s)} />
        ))}
      </View>
      <Toggle label={t(listenedKey(kind, value === 'finished'))} value={listened} onChange={onListened} />
    </View>
  );
}

function listenedKey(kind: StoryKind, done: boolean) {
  if (kind === 'fanfic') return done ? 'add.listenedPodficDone' : 'story.listenedPodfic';
  return done ? 'add.listenedAudiobookDone' : 'story.listenedAudiobook';
}

/**
 * When to show a field's error: once the reader has left the field, or tried to save. A chapter
 * count that is already wrong while typing (e.g. 86292) shows at once.
 */
function useFieldErrors() {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  return {
    show: (name: string, error: string | undefined, value = '') =>
      submitted || touched[name] || (name === 'chapters' && value.trim() !== '') ? error : undefined,
    onBlur: (name: string) => () => setTouched((cur) => ({ ...cur, [name]: true })),
    submit: () => setSubmitted(true),
  };
}

/** Which edition the reader has: discussions are separate per language (PO, 15 Oct 2026). */
function LanguagePicker({ value, onChange }: { value: BookLanguage; onChange: (l: BookLanguage) => void }) {
  const t = useT();
  return (
    <View style={{ gap: space.xs }}>
      <T v="label">{t('add.readingIn')}</T>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <Chip label={t('add.langEn')} active={value === 'en'} onPress={() => onChange('en')} />
        <Chip label={t('add.langBg')} active={value === 'bg'} onPress={() => onChange('bg')} />
      </View>
    </View>
  );
}

/**
 * Adding a fic adds its fandom to "Your fandoms" (Discover follows it); the reader can remove it in
 * Profile. Best effort: a failure here never stops the fic being added (PO, phone test 20 Oct 2026).
 */
async function followFandoms(fandoms: string[]) {
  await Promise.all(fandoms.filter(Boolean).map((f) => addFavouriteFandom(f).catch(() => undefined)));
}

// A book's edition language goes with the event (the PO's "BG vs EN"); AO3 fics have none.
async function finish(
  story: Story,
  status: LibraryStatus,
  kind: StoryKind,
  source: BookSource | 'manual' | 'ao3',
  language?: BookLanguage,
  fandoms: string[] = [],
  listened = false,
  countUnknown = false,
  locked = false,
) {
  await addToLibrary(story.id, status);
  // Not best effort: a reader told the fic is locked must not leave it visible. Trying again is safe.
  if (locked) await setFicLock(story.id, true);
  // Best effort: the book is added either way, and its page offers to ask again.
  if (countUnknown) await askForCount(story.id).catch(() => undefined);
  if (listened) {
    const me = (await supabase.auth.getSession()).data.session?.user.id;
    // Best effort, like the fandoms: the reader can switch it on the story page.
    if (me) await setListened(story.id, me, true).catch(() => undefined);
  }
  // Only once the fic is in the library: a failed add must not leave its fandom followed.
  await followFandoms(fandoms);
  void track('story_added', language ? { kind, source, status, language } : { kind, source, status });
  if (status === 'finished') {
    // Same as tapping Finished on the story page: a WIP is caught up to its published chapters,
    // and the "You finished it!" screen follows (rate a book, The Epilogue, or "caught up").
    const userId = (await supabase.auth.getSession()).data.session?.user.id;
    if (userId) await finishStory(story, userId).catch(() => undefined);
    void track('story_finished', { kind });
    // The story replaces Add and Finished sits on top, so Back from Finished always lands on the story.
    openInPlaceOfAdd(`/story/${story.id}`);
    router.push(`/finished/${story.id}`);
    return;
  }
  // The new story's page takes Add's place (PO, phone test 16 Nov 2026): the next step, the chapter you are on,
  // is there. Back from it lands on whatever was under Add.
  openInPlaceOfAdd(`/story/${story.id}`);
}

/**
 * Opens `path` where Add was. With nothing under Add (a reload or a link straight to /add, e.g. on the web), Home
 * goes underneath first, so the story page still has a Back.
 */
function openInPlaceOfAdd(path: `/story/${string}`) {
  if (router.canGoBack()) {
    router.replace(path);
  } else {
    router.replace('/');
    router.push(path);
  }
}

/** The cover photo as the reader's own cover (private to them). Best effort: the book is added either way. */
async function keepPhoto(storyId: string, photo: CoverPhoto | null) {
  if (!photo?.coverBytes) return;
  await uploadCover(storyId, photo.coverBytes, 'image/jpeg').catch(() => undefined);
}

function friendly(e: unknown, t: Translate) {
  // The author asked us to hide all their works (removal request, "all my works"): no new fics under that name.
  if ((e as { code?: string })?.code === 'AU001') return t('add.authorHidden');
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/network|fetch/i.test(msg)) return t('add.errorNetwork');
  return msg;
}

// ---------------------------------------------------------------------------
// Books: search Open Library, Google Books and Biblioman, then add. A book new to us needs one question:
// how to split its discussions (Open Library doesn't know chapter counts).
// ---------------------------------------------------------------------------

/** `initialQuery`: what the reader already typed in Discover's search (PO, 21 Nov 2026), so "Add a book" goes on from there. */
function AddBook({ initialQuery }: { initialQuery?: string }) {
  const t = useT();
  const [query, setQuery] = useState(initialQuery?.trim() ?? '');
  const [picked, setPicked] = useState<BookResult | null>(null);
  const [manual, setManual] = useState(false);
  // A cover photo the reader chose (docs/DECISIONS.md, "Book from a cover photo"): what was read from it fills the
  // search, and the photo can become their own cover for the book.
  const [photo, setPhoto] = useState<CoverPhoto | null>(null);
  const [fromCover, setFromCover] = useState<{ title: string; author: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState('');

  async function searchByCover() {
    setReadError('');
    let picked: CoverPhoto | null | 'denied' = null;
    try {
      picked = await pickCoverPhoto();
    } catch {
      setReadError(t('addCover.failed'));
      return;
    }
    if (picked === 'denied') return setReadError(t('covers.denied'));
    if (!picked) return;
    setReading(true);
    try {
      const read = await readCover(picked);
      if (!read) {
        setReadError(t('addCover.notACover'));
        return;
      }
      setPhoto(picked);
      setFromCover({ title: read.title, author: read.author });
      setQuery(searchTextOf(read));
    } catch (e) {
      const reason = e instanceof ReadCoverFailure ? e.reason : 'failed';
      setReadError(t(reason === 'reader_limit' ? 'addCover.readerLimit' : reason === 'app_limit' ? 'addCover.appLimit' : 'addCover.failed'));
    } finally {
      setReading(false);
    }
  }

  // Each keystroke cancels the previous search; a pasted ISBN searches right away.
  const q = query.trim();
  const delay = searchDelay(q);
  const search = useLookup(delay === null ? null : q, (signal) => searchBooks(q, signal), delay ?? 0);
  // Biblioman after a longer pause, and slower when its budget is used up: its editions join the list when they come.
  const bmDelay = bibliomanDelay(q);
  const biblioman = useLookup(bmDelay === null ? null : q, (signal) => searchBiblioman(q, signal), bmDelay ?? 0);
  // While the next search loads (or if it fails), the last results stay on screen.
  // Biblioman's stay too while it is asked again, if they fit the new text: a row that left and came back would put
  // another one under the reader's finger.
  const before = biblioman.previous ?? [];
  const fromBiblioman = biblioman.data ?? (!search.data ? before : biblioman.loading ? stillFitting(q, before) : []);
  const results = delay === null ? [] : withBiblioman(q, search.data ?? search.previous ?? [], fromBiblioman);
  const settled = !biblioman.loading && (search.data !== undefined || search.error !== undefined);
  const error = search.error && !biblioman.data?.length ? friendly(search.error, t) : '';

  if (picked) return <ConfirmBook book={picked} photo={photo} onCancel={() => setPicked(null)} />;
  if (manual)
    return (
      <ManualBook
        initialTitle={fromCover?.title ?? query}
        initialAuthor={fromCover?.author}
        photo={photo}
        onCancel={() => setManual(false)}
      />
    );

  return (
    <View style={{ gap: space.m }}>
      <Field
        label={t('add.search')}
        placeholder={t('add.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        onClear={() => {
          setQuery('');
          setPhoto(null);
          setFromCover(null);
        }}
        autoCorrect={false}
        returnKeyType="search"
      />
      <View style={{ alignItems: 'flex-start' }}>
        <Button variant="secondary" title={t('addCover.button')} onPress={() => void searchByCover()} loading={reading} />
      </View>
      {reading ? <T v="muted">{t('addCover.reading')}</T> : null}
      <ErrorText>{readError}</ErrorText>
      {fromCover && !reading ? <T v="muted">{t('addCover.found', { title: fromCover.title })}</T> : null}
      <T v="muted" style={{ fontSize: 12 }}>{t('add.openLibraryCredit')}</T>
      {(search.loading || biblioman.loading) && <ActivityIndicator />}
      <ErrorText>{error}</ErrorText>
      {results.map((b) => (
        <BookRow key={`${b.source}:${b.key}`} book={b} onPick={setPicked} />
      ))}
      {settled && (
        results.length ? (
          <CantFind onPress={() => setManual(true)} />
        ) : (
          <Card>
            <T v="h2">{t('add.noBooks')}</T>
            <T v="muted">{t('add.noBooksHint')}</T>
            <Button title={t('add.byHand')} onPress={() => setManual(true)} />
          </Card>
        )
      )}
    </View>
  );
}

function CantFind({ onPress }: { onPress: () => void }) {
  const { c } = useTheme();
  const t = useT();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.hairline, paddingLeft: space.m }}>
      <T v="muted">{t('add.cantFind')}</T>
      <Button variant="link" title={t('add.byHand')} onPress={onPress} />
    </View>
  );
}

function SmallCover({ title, author, url, id }: { title: string; author: string; url?: string | null; id: string }) {
  const theme = useTheme();
  const t = useT();
  const { fonts } = theme;
  const col = coverColor(id, theme.mode);
  const style = { width: 44, height: 64, borderRadius: 8, ...softShadow(theme.mode, 'small') };
  if (url) return <Image source={{ uri: url }} style={style} accessibilityLabel={t('add.cover', { title })} />;
  return (
    <View accessible accessibilityLabel={t('add.cover', { title })} style={[style, { backgroundColor: col.bg, padding: 4, justifyContent: 'space-between', overflow: 'hidden' }]}>
      <Text numberOfLines={4} style={{ fontFamily: fonts.moment, fontSize: 10, lineHeight: 10, color: col.fg }}>{title}</Text>
      <Text numberOfLines={2} style={{ fontFamily: fonts.bodyBold, fontSize: 5.5, color: col.fg }}>{author.toUpperCase()}</Text>
    </View>
  );
}

function BookRow({ book, onPick }: { book: BookResult; onPick: (b: BookResult) => void }) {
  const theme = useTheme();
  const t = useT();

  return (
    <View style={[theme.card, { padding: 10, flexDirection: 'row', alignItems: 'center', gap: space.m }]}>
      <SmallCover title={book.title} author={book.author} url={book.coverUrl} id={book.key} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h2" style={{ fontSize: 16 }} numberOfLines={2}>{book.title}</T>
        <T v="muted" numberOfLines={1}>
          {[book.author, book.publisher, book.year, book.pages ? t('add.pages', { count: book.pages }) : null].filter(Boolean).join(' · ')}
        </T>
      </View>
      {/* Sized by its label, never squeezed: "Добави" broke into two lines at a fixed width. */}
      <View style={{ flexShrink: 0 }}>
        <Button title={t('add.add')} accessibilityLabel={`${t('add.add')}: ${book.title}`} onPress={() => onPick(book)} />
      </View>
    </View>
  );
}

// The longest that adding a book waits for its cover.
const COVER_WAIT_MS = 3000;

/**
 * Last step before adding a book: the edition language (rooms are per language), the reading
 * status, and for an edition new to Livami its chapter count (Open Library doesn't know it).
 */
function ConfirmBook({ book, photo, onCancel }: { book: BookResult; photo: CoverPhoto | null; onCancel: () => void }) {
  const t = useT();
  // A Biblioman edition is Bulgarian: there is nothing to choose.
  const bulgarianOnly = book.source === 'biblioman';
  const [chosen, setLanguage] = useState<BookLanguage>(guessLanguage(book.title));
  const language: BookLanguage = bulgarianOnly ? 'bg' : chosen;
  // Its cover, copied to our side by the function (Biblioman's terms), so the reader sees which edition this is.
  const preview = useLookup(bulgarianOnly ? `biblioman-cover:${book.key}` : null, (signal) => bibliomanPreviewCover(book.key, signal));
  const coverUrl = bulgarianOnly ? (preview.data ?? null) : book.coverUrl;
  const [chapters, setChapters] = useState('');
  const [split, setSplit] = useState<SplitKind>('chapter');
  const [countUnknown, setCountUnknown] = useState(false);
  const [status, setStatus] = useState<LibraryStatus>('currently_reading');
  const [listened, setListenedChoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setError] = useState('');
  const fields = useFieldErrors();

  const found = useLookup(`${book.source}:${book.key}#${language}`, () => findStory({ book, language }));
  // undefined = still checking; null = new to Livami (or the check failed: we'll create it)
  const existing: Story | null | undefined = found.loading ? undefined : (found.data ?? null);
  // The cover photo as the reader's own cover, offered only when the book has no cover of its own.
  const offerPhoto = !!photo?.coverBytes && !coverUrl && existing !== undefined && !existing?.cover_url;
  const [usePhoto, setUsePhoto] = useState(true);
  const error = saveError || (found.error ? friendly(found.error, t) : '');
  const countOptional = countUnknown || status === 'want_to_read';

  async function save() {
    const n = Number(chapters);
    if (existing === undefined) return;
    fields.submit();
    if (!existing && sectionsError(split, chapters, t, countOptional)) return;
    setBusy(true);
    setError('');
    try {
      const story =
        existing ??
        (await createBook(book, split === 'pages' ? { pages: n } : { chapters: chapters.trim() ? n : null, label: split }, language));
      // Copied to our side (Biblioman's terms); the book is added either way. A cover already on screen is only copied
      // inside our storage: wait for that, briefly, or the story's page opens without it. Any other goes on behind.
      if (book.source === 'biblioman' && !story.cover_url) {
        const kept = keepBibliomanCover(story.id).catch(() => undefined);
        if (coverUrl) await Promise.race([kept, new Promise((resolve) => setTimeout(resolve, COVER_WAIT_MS))]);
      }
      if (offerPhoto && usePhoto) await keepPhoto(story.id, photo);
      await finish(story, status, 'book', book.source, language, [], listened, !existing && countUnknown);
    } catch (e) {
      setError(friendly(e, t));
      setBusy(false);
    }
  }

  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
        <SmallCover title={book.title} author={book.author} url={coverUrl} id={book.key} />
        <View style={{ flex: 1 }}>
          <T v="h2">{book.title}</T>
          <T v="muted">{[book.author, book.publisher, book.year].filter(Boolean).join(' · ')}</T>
        </View>
      </View>
      {bulgarianOnly ? <BibliomanCredit id={book.key} /> : <LanguagePicker value={language} onChange={setLanguage} />}
      {existing === undefined ? (
        <ActivityIndicator />
      ) : (
        !existing && (
          <>
            <T v="muted">{t('add.firstEdition')}</T>
            <SectionsField
              split={split}
              onSplit={setSplit}
              value={chapters}
              onChange={setChapters}
              optional={status === 'want_to_read'}
              onBlur={fields.onBlur('chapters')}
              error={fields.show('chapters', sectionsError(split, chapters, t, countOptional), chapters)}
              unknown={countUnknown}
              onUnknown={setCountUnknown}
              suggestFor={{
                title: book.title,
                author: book.author,
                olWork: book.source === 'open_library' ? book.key : null,
                biblioman: book.source === 'biblioman' ? { chapters: book.chapters ?? null, parts: book.parts ?? null } : null,
              }}
            />
          </>
        )
      )}
      <StatusPicker value={status} onChange={setStatus} kind="book" listened={listened} onListened={setListenedChoice} />
      {offerPhoto ? <Toggle label={t('addCover.useAsCover')} value={usePhoto} onChange={setUsePhoto} /> : null}
      <ErrorText>{error}</ErrorText>
      <Button title={t('add.addToLibrary')} onPress={save} loading={busy} disabled={existing === undefined} />
      <Button variant="link" title={t('add.backToResults')} onPress={onCancel} />
    </Card>
  );
}

function ManualBook({
  initialTitle,
  initialAuthor,
  photo,
  onCancel,
}: {
  initialTitle: string;
  initialAuthor?: string;
  photo: CoverPhoto | null;
  onCancel: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(isbnOf(initialTitle) ? '' : initialTitle.trim());
  const [author, setAuthor] = useState(initialAuthor?.trim() ?? '');
  const [usePhoto, setUsePhoto] = useState(true);
  const [chapters, setChapters] = useState('');
  const [split, setSplit] = useState<SplitKind>('chapter');
  const [countUnknown, setCountUnknown] = useState(false);
  const [language, setLanguage] = useState<BookLanguage>(guessLanguage(initialTitle));
  const [status, setStatus] = useState<LibraryStatus>('currently_reading');
  const [listened, setListenedChoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fields = useFieldErrors();
  const errors = {
    title: title.trim() ? undefined : t('add.errorTitle'),
    author: author.trim() ? undefined : t('add.errorAuthor'),
    chapters: sectionsError(split, chapters, t, countUnknown || status === 'want_to_read'),
  };

  async function save() {
    const n = Number(chapters);
    fields.submit();
    if (Object.values(errors).some(Boolean)) return;
    setBusy(true);
    setError('');
    try {
      const story = await createManualBook({
        title: title.trim(),
        author: author.trim(),
        chapters: chapters.trim() ? n : null,
        language,
        split: split === 'chapter' ? undefined : split,
      });
      if (photo?.coverBytes && usePhoto) await keepPhoto(story.id, photo);
      await finish(story, status, 'book', 'manual', language, [], listened, countUnknown);
    } catch (e) {
      setError(friendly(e, t));
      setBusy(false);
    }
  }

  return (
    <Card>
      <T v="h2">{t('add.manualTitle')}</T>
      <Field label={t('add.fieldTitle')} value={title} onChangeText={setTitle} onBlur={fields.onBlur('title')} error={fields.show('title', errors.title)} />
      <Field label={t('add.fieldAuthor')} value={author} onChangeText={setAuthor} onBlur={fields.onBlur('author')} error={fields.show('author', errors.author)} />
      <SectionsField
        split={split}
        onSplit={setSplit}
        value={chapters}
        onChange={setChapters}
        optional={status === 'want_to_read'}
        onBlur={fields.onBlur('chapters')}
        error={fields.show('chapters', errors.chapters, chapters)}
        unknown={countUnknown}
        onUnknown={setCountUnknown}
        suggestFor={{ title, author }}
      />
      <LanguagePicker value={language} onChange={setLanguage} />
      <StatusPicker value={status} onChange={setStatus} kind="book" listened={listened} onListened={setListenedChoice} />
      {photo?.coverBytes ? <Toggle label={t('addCover.useAsCover')} value={usePhoto} onChange={setUsePhoto} /> : null}
      <ErrorText>{error}</ErrorText>
      <Button title={t('add.addToLibrary')} onPress={save} loading={busy} />
      <Button variant="link" title={t('add.backToSearch')} onPress={onCancel} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Fanfiction: the AO3 link is looked up in OUR database only. Found → details are
// filled in; not found → the reader types them (we never fetch from AO3).
// ---------------------------------------------------------------------------

/**
 * A ship's nickname typed in the Ship field ("Dramione") is offered as its full tag, the one readers already use
 * in Livami (Trello "Discover: търсене по ship"). Single words only: a full tag has a "/" and needs no help.
 */
function ShipNickname({ text, onUse }: { text: string; onUse: (ship: string) => void }) {
  const t = useT();
  const word = text.trim();
  const asked = word.length >= 3 && !word.includes('/') ? word.toLowerCase() : null;
  const { data } = useLookup(asked ? `nickname:${asked}` : null, () => shipForNickname(asked ?? ''), 350);
  if (!asked || !data || data === word) return null;
  return <Button variant="link" title={t('add.useShip', { ship: data })} onPress={() => onUse(data)} />;
}

type LockAnswer = 'yes' | 'no' | 'unsure';

/** "Is this fic only for logged-in AO3 users?" (issue #115). Livami never asks AO3, so the reader says. */
function LockQuestion({ value, onChange }: { value: LockAnswer; onChange: (v: LockAnswer) => void }) {
  const t = useT();
  return (
    <View style={{ gap: space.s, marginTop: space.m }}>
      <T v="label">{t('add.lockQuestion')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Chip label={t('add.lockYes')} active={value === 'yes'} onPress={() => onChange('yes')} />
        <Chip label={t('add.lockNo')} active={value === 'no'} onPress={() => onChange('no')} />
        <Chip label={t('add.lockUnsure')} active={value === 'unsure'} onPress={() => onChange('unsure')} />
      </View>
      <T v="muted">{t(value === 'no' ? 'add.lockHint' : 'add.lockOn')}</T>
    </View>
  );
}

/**
 * initial: a fic skipped by the Goodreads import (PO, 4 Dec 2026) comes here with its title, author and shelf filled
 * in; the reader still adds its AO3 link (or says there is none) and confirms the author's wishes, as for any fic.
 */
function AddFic({ initial = {} }: { initial?: { title?: string; author?: string; status?: LibraryStatus } }) {
  const { c } = useTheme();
  const t = useT();
  const [link, setLink] = useState('');
  const [title, setTitle] = useState(initial.title ?? '');
  const [author, setAuthor] = useState(initial.author ?? '');
  const [fandom, setFandom] = useState('');
  const [ship, setShip] = useState('');
  const [complete, setComplete] = useState(true);
  const [chapters, setChapters] = useState('');
  const [rating, setRating] = useState<(typeof AO3_RATINGS)[number]>('Not Rated');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [status, setStatus] = useState<LibraryStatus>(initial.status ?? 'currently_reading');
  const [listened, setListenedChoice] = useState(false);
  const [lock, setLock] = useState<LockAnswer>('no');
  const locked = lock !== 'no'; // not sure counts as locked: safer for the author, and it can be changed later
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fields = useFieldErrors();
  // Archive warnings are optional: AO3 shows them in the work's tags, and readers often don't spot them.
  const errors = {
    title: title.trim() ? undefined : t('add.errorTitle'),
    author: author.trim() ? undefined : t('add.errorAuthor'),
    fandom: fandom.trim() ? undefined : t('add.errorFandom'),
    chapters: chaptersError(chapters, t),
  };

  const [filled, setFilled] = useState(false);
  // "I don't have a link" (docs/DECISIONS.md, PO testing round, G): the same form, no link. The fic stays
  // out of Discover until a reader adds the link on its page.
  const [noLink, setNoLink] = useState(false);
  /** A plain link, or AO3's Share text: then everything it says is filled in (nothing is fetched from AO3). */
  function onLink(value: string) {
    const share = parseAo3Share(value);
    if (!share) {
      setLink(value);
      setFilled(false);
      return;
    }
    setLink(share.link);
    setTitle(share.title);
    setAuthor(share.author);
    setFandom(share.fandom);
    setShip(share.ship);
    setComplete(share.complete);
    setChapters(share.chapters ? String(share.chapters) : '');
    if (share.rating) setRating(share.rating);
    setWarnings(share.warnings);
    setFilled(true);
  }

  const canonical = normaliseAo3Link(link);
  const badLink = link.trim().length > 0 && !canonical;

  // Not found or offline: the reader fills in the form (a duplicate insert then joins the existing story).
  const found = useLookup(canonical, () => findStory({ ao3Link: canonical! }));
  const existing = found.data ?? null;
  const checking = found.loading;

  function toggleWarning(w: string) {
    setWarnings((cur) => (cur.includes(w) ? cur.filter((x) => x !== w) : [...cur, w]));
  }

  // The form shows for a link we don't know yet, or for a fic added without one.
  const showForm = noLink || (!!canonical && !checking && !existing);
  // Is it already in Livami? (PO, 22 Nov 2026.) Fics are out of Livami search, so Add looks by title and author:
  // the same one (spelling aside) is joined; close ones are offered as "Did you mean…?". A reader with a new AO3
  // link is offered only fics still without one, and joining one adds their link to it. Each answer holds only
  // for the title and author (and link) it was given for.
  const matchKey =
    showForm && title.trim().length >= 3 && author.trim() ? `fic:${noLink ? '' : canonical}|${title.trim().toLowerCase()}|${author.trim().toLowerCase()}` : null;
  const matches = useLookup(matchKey, () => findFicMatches(title, author, noLink), 500);
  const [answer, setAnswer] = useState<{ key: string; picked: Story | null } | null>(null);
  const answered = matchKey !== null && answer?.key === matchKey ? answer : null;
  const joining = matchKey === null ? null : answered ? answered.picked : (matches.data?.same ?? null);
  const close = matchKey === null || answered || joining ? [] : (matches.data?.close ?? []);
  const joinCard = joining ? (
    <Card tone="band">
      <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
        <Feather name="check" size={18} color={c.ink} />
        <T v="label">{t('add.alreadyHere')}</T>
      </View>
      <T v="h2">{joining.title}</T>
      <T v="muted">{[joining.author_name, joining.fandoms[0], joining.ships[0]].filter(Boolean).join(' · ')}</T>
      <T v="muted">{t(noLink ? 'add.sameFicHint' : 'add.sameFicLinkHint')}</T>
      <QuietLink label={t('add.differentFic')} onPress={() => setAnswer({ key: matchKey!, picked: null })} />
    </Card>
  ) : close.length > 0 ? (
    <Card tone="band">
      <T v="label">{t('add.didYouMean')}</T>
      {close.map((s) => (
        <Pressable
          key={s.id}
          testID={`same-fic-${s.id}`}
          accessibilityRole="button"
          onPress={() => setAnswer({ key: matchKey!, picked: s })}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingVertical: space.xs, opacity: pressed ? 0.6 : 1 })}
        >
          <T v="h2">{s.title}</T>
          <T v="muted">{[s.author_name, s.fandoms[0], s.ships[0]].filter(Boolean).join(' · ')}</T>
        </Pressable>
      ))}
      <QuietLink label={t('add.noneOfThese')} onPress={() => setAnswer({ key: matchKey!, picked: null })} />
    </Card>
  ) : null;
  const ready = noLink || (!!canonical && !checking);
  const [authorOk, setAuthorOk] = useState(false);

  async function save() {
    if (!authorOk) return;
    if (!noLink && !canonical) return setError(t('add.errorLink'));
    if (joining) {
      setBusy(true);
      setError('');
      try {
        if (!noLink && canonical) {
          // In the library first: only a reader who has the fic may add its link. Someone may have added one
          // meanwhile; the reader has joined either way.
          await addToLibrary(joining.id, status);
          await setFicLink(joining.id, canonical).catch(() => undefined);
        }
        await finish(joining, status, 'fanfic', noLink ? 'manual' : 'ao3', undefined, joining.fandoms, listened, false, locked);
      } catch (e) {
        setError(friendly(e, t));
        setBusy(false);
      }
      return;
    }
    if (noLink || !existing) {
      fields.submit();
      if (Object.values(errors).some(Boolean)) return;
    }
    setBusy(true);
    setError('');
    try {
      if (existing && !noLink) {
        await finish(existing, status, 'fanfic', 'ao3', undefined, existing.fandoms, listened, false, locked);
        return;
      }
      const n = Number(chapters);
      const story = await createFic({
        ao3Link: noLink ? null : canonical,
        title,
        author,
        fandom,
        ship,
        complete,
        chapters: n,
        rating,
        warnings,
        locked,
      }, status);
      await finish(story, status, 'fanfic', noLink ? 'manual' : 'ao3', undefined, [fandom.trim()], listened, false, locked);
    } catch (e) {
      setError(friendly(e, t));
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.m }}>
      {noLink ? (
        <>
          <T v="muted">{t('add.noLinkHint')}</T>
          <QuietLink label={t('add.haveLink')} onPress={() => setNoLink(false)} />
        </>
      ) : (
        <>
          <Field
            label={t('add.ao3Link')}
            placeholder={t('add.ao3Placeholder')}
            value={link}
            onChangeText={onLink}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <T v="muted">{filled ? t('add.ao3Filled') : t('add.ao3ShareHint')}</T>
          {checking && <T v="muted">{t('add.checking')}</T>}
          {badLink && <ErrorText>{t('add.badLink')}</ErrorText>}
          {!canonical ? <QuietLink label={t('add.noLink')} onPress={() => setNoLink(true)} /> : null}
        </>
      )}

      {existing && !noLink ? (
        <Card tone="band">
          <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
            <Feather name="check" size={18} color={c.ink} />
            <T v="label">{t('add.alreadyHere')}</T>
          </View>
          <T v="h2">{existing.title}</T>
          <T v="muted">{[existing.author_name, existing.fandoms[0], existing.ships[0]].filter(Boolean).join(' · ')}</T>
        </Card>
      ) : (
        showForm && (
          <>
            <Field label={t('add.fieldTitle')} value={title} onChangeText={setTitle} onBlur={fields.onBlur('title')} error={fields.show('title', errors.title)} />
            <Field
              label={t('add.fieldAuthor')}
              value={author}
              onChangeText={setAuthor}
              autoCapitalize="none"
              onBlur={fields.onBlur('author')}
              error={fields.show('author', errors.author)}
            />
            {joinCard}
            {joining ? null : (
            <>
            <Field label={t('add.fandom')} value={fandom} onChangeText={setFandom} onBlur={fields.onBlur('fandom')} error={fields.show('fandom', errors.fandom)} />
            <Field label={t('add.ship')} value={ship} onChangeText={setShip} />
            <ShipNickname text={ship} onUse={setShip} />

            <T v="label">{t('add.ficStatus')}</T>
            <View style={{ flexDirection: 'row', gap: space.s }}>
              <Chip label={t('add.complete')} active={complete} onPress={() => setComplete(true)} />
              <Chip label={t('add.wip')} active={!complete} onPress={() => setComplete(false)} />
            </View>
            <Field
              label={complete ? t('add.chapters') : t('add.chaptersSoFar')}
              keyboardType="number-pad"
              value={chapters}
              onChangeText={setChapters}
              onBlur={fields.onBlur('chapters')}
              error={fields.show('chapters', errors.chapters, chapters)}
            />

            <T v="label">{t('add.rating')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {AO3_RATINGS.map((r) => (
                <Chip key={r} label={t(RATING_LABEL[r])} active={rating === r} onPress={() => setRating(r)} />
              ))}
            </View>

            <T v="label">{t('add.warnings')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {AO3_WARNINGS.map((w) => (
                <Chip key={w} label={t(WARNING_LABEL[w])} active={warnings.includes(w)} onPress={() => toggleWarning(w)} />
              ))}
            </View>
            </>
            )}
          </>
        )
      )}

      {ready && (
        <>
          <StatusPicker value={status} onChange={setStatus} kind="fanfic" listened={listened} onListened={setListenedChoice} wip={joining ? joining.status === 'ongoing' : existing && !noLink ? existing.status === 'ongoing' : !complete} />
          <LockQuestion value={lock} onChange={setLock} />
          {/* Some authors ask in their notes not to be listed on other sites (Goodreads, StoryGraph…). We never read
              AO3, so the reader, who is on the fic's page, confirms it before adding (PO, 27 Nov 2026). */}
          <Card tone="mine">
            <Checkbox label={t('add.authorOk')} checked={authorOk} onChange={setAuthorOk} />
          </Card>
          <ErrorText>{error}</ErrorText>
          <Button title={t('add.addToLibrary')} onPress={save} loading={busy} disabled={!authorOk} />
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// How a book is split (docs/DECISIONS.md, PO testing round, E). The main path stays "Chapters"; a small
// grey "No chapters?" offers parts, acts (plays) or no division (25-page parts by page).
// ---------------------------------------------------------------------------

const SPLIT_FIELD = {
  chapter: 'add.chapters',
  part: 'add.parts',
  act: 'add.acts',
  pages: 'add.pageCount',
} as const;

/** The number for the chosen split; chapters may wait for "Want to read", like before. */
function sectionsError(split: SplitKind, value: string, t: Translate, optional: boolean): string | undefined {
  if (split === 'chapter') return chaptersError(value, t, optional);
  const n = Number(value);
  if (split === 'pages') return Number.isInteger(n) && n >= 1 && n <= 50000 ? undefined : t('add.errorPages');
  return Number.isInteger(n) && n >= 1 && n <= 5000 ? undefined : t('add.errorSections');
}

function SectionsField({
  split,
  onSplit,
  value,
  onChange,
  optional,
  onBlur,
  error,
  unknown,
  onUnknown,
  suggestFor,
}: {
  split: SplitKind;
  onSplit: (s: SplitKind) => void;
  value: string;
  onChange: (v: string) => void;
  optional: boolean;
  onBlur: () => void;
  error: string | undefined;
  /** "I don't know how many": the book is added without a count and the team is asked for it. */
  unknown: boolean;
  onUnknown: (unknown: boolean) => void;
  /** The book whose chapter count to suggest (PO, 28 Nov 2026). */
  suggestFor?: BookForSuggestions | null;
}) {
  const { c, fonts } = useTheme();
  const t = useT();
  const [choosing, setChoosing] = useState(false);
  if (unknown) {
    return (
      <View style={{ gap: space.xs }}>
        <T v="muted">{t('add.countAsked')}</T>
        <QuietLink label={t('add.countKnown')} onPress={() => onUnknown(false)} />
      </View>
    );
  }
  const label = split === 'chapter' && optional ? t('add.chaptersOptional') : t(SPLIT_FIELD[split]);
  return (
    <View style={{ gap: space.xs }}>
      <Field label={label} keyboardType="number-pad" value={value} onChangeText={onChange} onBlur={onBlur} error={error} placeholder={split === 'chapter' ? t('add.chaptersPlaceholder') : undefined} />
      {split === 'chapter' && suggestFor !== undefined ? (
        <ChapterSuggestions
          book={suggestFor}
          onPick={(n, division) => {
            onChange(String(n));
            onSplit(division);
          }}
        />
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => setChoosing(true)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 15, color: c.muted, textDecorationLine: 'underline' }}>
          {split === 'chapter' ? t('add.noChapters') : t('add.changeSplit')}
        </Text>
      </Pressable>
      {split === 'chapter' ? (
        <QuietLink
          label={t('add.countUnknown')}
          onPress={() => {
            onChange('');
            onUnknown(true);
          }}
        />
      ) : null}
      <Sheet open={choosing} title={t('add.splitTitle')} onClose={() => setChoosing(false)}>
        <ChoiceList
          options={(['chapter', 'part', 'act', 'pages'] as const).map((v) => ({ value: v, label: t(SPLIT_OPTION[v]) }))}
          value={split}
          onPick={(v) => {
            setChoosing(false);
            onSplit(v);
          }}
        />
      </Sheet>
    </View>
  );
}

const SPLIT_OPTION = {
  chapter: 'add.splitChapters',
  part: 'add.splitParts',
  act: 'add.splitActs',
  pages: 'add.splitPages',
} as const;

/** A small grey link for a side path ("I don't have a link"), so the main path stays as it was. */
function QuietLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { c, fonts } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 15, color: c.muted, textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
}
