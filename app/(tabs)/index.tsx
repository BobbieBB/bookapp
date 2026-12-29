import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddButton } from '@/components/AddButton';
import { useMyCoverUrls } from '@/components/CustomCover';
import { LibraryError } from '@/components/LibraryError';
import { StoryRow } from '@/components/StoryRow';
import { SuspensionBanner } from '@/components/SuspensionBanner';
import { TermsChangeNotice } from '@/components/TermsChangeNotice';
import { YearBanner } from '@/components/YearBanner';
import { NotificationRow } from '@/components/NotificationRow';
import { Button, Card, ErrorText, T } from '@/components/ui';
import { useLanguage, useT, type Language } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useHomeFirst } from '@/lib/homeFirst';
import { useMyLibrary } from '@/lib/library';
import { continueReadingHints, repliesToYou, unreadModerationNotices } from '@/lib/notifications';
import { useMySuspension } from '@/lib/suspension';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

const HOME_ROWS = 3;

export default function Home() {
  const { c } = useTheme();
  const t = useT();
  const { language } = useLanguage();
  const { session, profile } = useAuth();
  // The whole library, so Home can tell "nothing added yet" from "nothing being read right now".
  const { entries: library, loading, error, reload } = useMyLibrary(session?.user.id);
  // A caught-up WIP comes back to Home when someone reports a new chapter ("Chapter 17 is out").
  const newChapterOut = (e: (typeof library)[number]) =>
    e.status === 'finished' && e.story.kind === 'fanfic' && e.story.status === 'ongoing' && (e.story.published_sections ?? 0) > e.progress_section;
  const entries = library.filter((e) => e.status === 'currently_reading' || newChapterOut(e));
  // Keyed by the whole library (a stable list), not the filtered one, which is new on every render.
  const coverUrls = useMyCoverUrls(library);
  const router = useRouter();
  const [version, setVersion] = useState(0);
  useFocusEffect(useCallback(() => setVersion((v) => v + 1), []));
  const userId = session?.user.id;
  const replies = useLookup(userId ? `replies-${userId}-${version}` : null, () => repliesToYou(3));
  // Moderation decisions about you or your reports stay on Home until the notifications list was opened.
  const notices = useLookup(userId ? `notices-${userId}-${version}` : null, () => unreadModerationNotices(3));
  const hints = useLookup(userId ? `hints-${userId}-${version}` : null, continueReadingHints);
  // Reloaded on every visit, so a suspension lifted meanwhile clears the banner.
  const suspension = useMySuspension(version);
  const replyItems = replies.data ?? replies.previous;
  const hintMap = hints.data ?? hints.previous;
  // Fanfiction and books are never mixed in one list (fandom etiquette), and Home shows only
  // what the reader said they read. Everything stays reachable in My Library.
  // The kind read most recently comes first (PO, 20 Nov 2026): the library arrives newest first, so the
  // group whose first entry is newer leads. At most 3 per group keep Home short; the rest are in My Library.
  const [first, setFirst] = useHomeFirst();
  const groups = (['fanfic', 'book'] as const)
    .filter((kind) => (kind === 'book' ? profile?.reads_books : profile?.reads_fanfic) !== false)
    .map((kind) => ({ kind, items: entries.filter((e) => e.story.kind === kind) }))
    .filter((g) => g.items.length)
    .sort((a, b) => (a.items[0].updated_at < b.items[0].updated_at ? 1 : a.items[0].updated_at > b.items[0].updated_at ? -1 : 0))
    // ...unless the reader pinned one kind on top (PO, 4 Dec 2026).
    .sort((a, b) => (first === 'recent' ? 0 : (a.kind === first ? 0 : 1) - (b.kind === first ? 0 : 1)));

  const hintFor = (storyId: string) => {
    const e = entries.find((x) => x.story_id === storyId);
    if (e && newChapterOut(e)) return t('home.newChapter', { n: e.progress_section + 1 });
    const h = hintMap?.get(storyId);
    return h && h.new_comments > 0 ? t('notifications.newComments', { count: h.new_comments, chapter: h.section_number }) : undefined;
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ gap: space.xs, flex: 1 }}>
            <T v="overline">{greeting(language, t)}</T>
            <T v="h1">{t('home.hi', { name: profile?.username ?? '' })}</T>
          </View>
          <AddButton />
        </View>
        <YearBanner userId={session?.user.id} />
        <TermsChangeNotice />

        <SuspensionBanner suspension={suspension} />

        {loading ? (
          <ActivityIndicator color={c.signal} />
        ) : groups.length ? (
          groups.map(({ kind, items }, i) => (
            <View key={kind} style={{ gap: space.m }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s }}>
                <T v="overline">{kind === 'fanfic' ? t('home.continueFanfic') : t('home.continueBooks')}</T>
                {/* On the second group: bring it on top, and keep it there. */}
                {i > 0 ? (
                  <Button
                    variant="link"
                    title={t(kind === 'fanfic' ? 'home.ficsFirst' : 'home.booksFirst')}
                    onPress={() => setFirst(kind)}
                  />
                ) : null}
              </View>
              {items.slice(0, HOME_ROWS).map((e) => (
                <StoryRow key={e.story_id} entry={e} hint={hintFor(e.story_id)} coverUrl={coverUrls[e.story_id]} />
              ))}
              {items.length > HOME_ROWS ? (
                <Button variant="link" title={t('home.moreInLibrary', { count: items.length - HOME_ROWS })} onPress={() => router.navigate('/library')} />
              ) : null}
            </View>
          ))
        ) : error === 'load' && !library.length ? null : (
          <Card>
            <T v="h2">{library.length ? t('home.idleTitle') : t('home.emptyTitle')}</T>
            <T v="muted">{library.length ? t('home.idleHint') : t('home.emptyHint')}</T>
            {library.length ? <Button variant="link" title={t('home.toLibrary')} onPress={() => router.navigate('/library')} /> : null}
          </Card>
        )}
        {loading ? null : <LibraryError error={error} onRetry={() => void reload()} />}

        {notices.data?.length ? (
          <View style={{ gap: space.m }}>
            <T v="overline">{t('notifications.moderationTitle')}</T>
            {notices.data.map((n) => (
              <NotificationRow key={n.id} n={n} />
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T v="overline">{t('home.repliesTitle')}</T>
          {/* Always: it is the only way into the list, which also holds reactions (those aren't "replies"). */}
          <Button variant="link" title={t('notifications.seeAll')} onPress={() => router.push('/notifications')} />
        </View>
        {replyItems?.length ? (
          replyItems.map((n) => <NotificationRow key={n.id} n={n} />)
        ) : (
          <Card tone="band">
            <T v="muted">{t('home.repliesEmpty')}</T>
          </Card>
        )}
        <ErrorText>{replies.error !== undefined ? t('notifications.error') : null}</ErrorText>
      </ScrollView>
    </SafeAreaView>
  );
}

function greeting(language: Language, t: ReturnType<typeof useT>) {
  const day = new Date().toLocaleDateString(language === 'bg' ? 'bg-BG' : 'en-GB', { weekday: 'long' }).toUpperCase();
  const h = new Date().getHours();
  const key = h < 5 ? 'home.greetingNight' : h < 12 ? 'home.greetingMorning' : h < 18 ? 'home.greetingAfternoon' : 'home.greetingNight';
  return t(key, { day });
}
