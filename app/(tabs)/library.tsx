import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddButton } from '@/components/AddButton';
import { useMyCoverUrls } from '@/components/CustomCover';
import { StoryRow } from '@/components/StoryRow';
import { Button, Card, Chip, ErrorText, T } from '@/components/ui';
import { useT } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { inMyOrder, moved, useMyLibrary } from '@/lib/library';
import { useLibraryOrder } from '@/lib/libraryOrder';
import { listMessage, shareText } from '@/lib/share';
import { STATUS_KEY, type LibraryStatus, type StoryKind } from '@/lib/types';
import { space, useTheme } from '@/theme';

const FILTERS: (LibraryStatus | 'all')[] = ['all', 'currently_reading', 'want_to_read', 'finished', 'dnf'];

export default function Library() {
  const { c } = useTheme();
  const t = useT();
  const { session, profile } = useAuth();
  const [kind, setKind] = useState<StoryKind>(profile?.reads_books === false ? 'fanfic' : 'book');
  const [filter, setFilter] = useState<LibraryStatus | 'all'>('all');
  const { entries, loading, error, saveOrder } = useMyLibrary(session?.user.id);
  const coverUrls = useMyCoverUrls(entries);
  const [order, setOrder] = useLibraryOrder();
  const [arranging, setArranging] = useState(false);
  const [shareNote, setShareNote] = useState('');

  // Books and fanfiction are always shown in separate sections (fandom etiquette).
  const ofKind = entries.filter((e) => e.story.kind === kind);
  const mine = order === 'mine' ? inMyOrder(ofKind) : ofKind; // loaded newest first = Recent
  const shown = mine.filter((e) => filter === 'all' || e.status === filter);

  // Arranging works on the whole list of this kind (All): moving within a status filter would leave the
  // hidden ones' places unclear.
  function startArranging() {
    setOrder('mine');
    setFilter('all');
    setArranging(true);
  }

  async function shareList() {
    setShareNote('');
    try {
      const how = await shareText(listMessage(shown.map((e) => e.story), { kind, filter }, t));
      if (how === 'copied') setShareNote(t('library.shareCopied'));
    } catch {
      setShareNote(t('library.shareFailed'));
    }
  }

  function move(index: number, step: -1 | 1) {
    const next = moved(mine, index, step);
    if (next !== mine) saveOrder(next.map((e) => e.story_id));
  }
  const filters = FILTERS; // No On Hold (PO, 22 Nov 2026)

  function switchKind(next: StoryKind) {
    setKind(next);
    setArranging(false);
    // On Hold exists only for fanfiction: don't leave an invisible filter selected.
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
          {/* The title wraps ("Моята библиотека"); the + button keeps its place on screen. */}
          <View style={{ flex: 1 }}>
            <T v="h1">{t('library.title')}</T>
          </View>
          <AddButton kind={kind} />
        </View>

        <View style={{ flexDirection: 'row', gap: space.s }}>
          <Chip label={t('library.books')} active={kind === 'book'} onPress={() => switchKind('book')} big />
          <Chip label={t('library.fanfiction')} active={kind === 'fanfic'} onPress={() => switchKind('fanfic')} big />
        </View>

        {/* Runs edge to edge, so chips scroll off the screen edge instead of being cut at the margin. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -space.xl }}
          contentContainerStyle={{ gap: space.s, paddingHorizontal: space.xl }}
        >
          {filters.map((f) => (
            <Chip
              key={f}
              label={f === 'all' ? t('library.all') : t(STATUS_KEY[f])}
              active={filter === f}
              onPress={() => {
                setFilter(f);
                setArranging(false);
              }}
            />
          ))}
        </ScrollView>

        {/* Recent (last changed first) or the reader's own order (PO, 1 Dec 2026). */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <Chip
            label={t('library.order.recent')}
            active={order === 'recent'}
            onPress={() => {
              setOrder('recent');
              setArranging(false);
            }}
          />
          <Chip label={t('library.order.mine')} active={order === 'mine'} onPress={() => setOrder('mine')} />
          <View style={{ flex: 1 }} />
          {ofKind.length > 1 ? (
            <Button
              variant="link"
              title={arranging ? t('library.arrangeDone') : t('library.arrange')}
              onPress={() => (arranging ? setArranging(false) : startArranging())}
            />
          ) : null}
        </View>
        {arranging ? <T v="muted">{t('library.arrangeHint')}</T> : null}

        {loading ? (
          <ActivityIndicator color={c.signal} />
        ) : shown.length ? (
          shown.map((e, i) =>
            arranging ? (
              <View key={e.story_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                <View style={{ flex: 1 }}>
                  <StoryRow entry={e} showStatus coverUrl={coverUrls[e.story_id]} />
                </View>
                <View style={{ gap: space.xs }}>
                  <MoveButton icon="arrow-up" label={t('library.moveUp', { title: e.story.title })} disabled={i === 0} onPress={() => move(i, -1)} />
                  <MoveButton
                    icon="arrow-down"
                    label={t('library.moveDown', { title: e.story.title })}
                    disabled={i === shown.length - 1}
                    onPress={() => move(i, 1)}
                  />
                </View>
              </View>
            ) : (
              <StoryRow key={e.story_id} entry={e} showStatus={filter === 'all'} coverUrl={coverUrls[e.story_id]} />
            ),
          )
        ) : (
          <Card>
            <T v="h2">{kind === 'book' ? t('library.emptyBooks') : t('library.emptyFics')}</T>
            <T v="muted">{t('library.emptyHint')}</T>
          </Card>
        )}
        {!loading && shown.length > 0 && !arranging ? <Button variant="link" title={t('library.shareList')} onPress={shareList} /> : null}
        {shareNote ? <T v="muted">{shareNote}</T> : null}
        <ErrorText>{error}</ErrorText>
      </ScrollView>
    </SafeAreaView>
  );
}

/** One of the ↑ / ↓ buttons beside a book while arranging: 44pt, so it is easy to hit. */
function MoveButton({ icon, label, disabled, onPress }: { icon: 'arrow-up' | 'arrow-down'; label: string; disabled: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.surface,
        opacity: disabled ? 0.3 : pressed ? 0.6 : 1,
      })}
    >
      <Feather name={icon} size={20} color={c.ink} />
    </Pressable>
  );
}
