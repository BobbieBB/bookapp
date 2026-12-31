// A friend's page (docs/DECISIONS.md, "Friends"): only what they share, through friend_profile().
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoryCover } from '@/components/StoryCover';
import { StoryRow } from '@/components/StoryRow';
import { Button, Card, ErrorText, T } from '@/components/ui';
import { useT } from '@/i18n';
import { friendProfile, readerName, removeFriend } from '@/lib/friends';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

export default function FriendPage() {
  const { c } = useTheme();
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: p, error } = useLookup(`friend-${id}`, () => friendProfile(id));
  const [confirm, setConfirm] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setFailed(false);
    try {
      await removeFriend(id);
      router.back();
    } catch {
      setFailed(true);
    }
  }

  if (!p) {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground, padding: space.xl }}>
        {error === undefined ? (
          <ActivityIndicator color={c.signal} />
        ) : (
          <T v="muted">{(error as { code?: string })?.code === '42501' ? t('friend.notFriends') : t('friends.error')}</T>
        )}
      </SafeAreaView>
    );
  }

  const name = readerName(p);
  const sharesAny = p.shares.books || p.shares.fics;
  const g = p.goals;
  const goalLines = g
    ? [
        g.books_goal ? t('friend.goalBooks', { done: g.books_done ?? 0, goal: g.books_goal }) : null,
        g.fics_goal ? t('friend.goalFics', { done: g.fics_done ?? 0, goal: g.fics_goal }) : null,
      ].filter((x): x is string => !!x)
    : [];

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }}>
        <View style={{ gap: space.xs }}>
          <T v="h1">{name}</T>
          {p.display_name ? <T v="muted">@{p.username}</T> : null}
        </View>

        {!sharesAny && !g ? <T v="muted">{t('friend.nothingShared', { name })}</T> : null}

        {g ? (
          <Card tone="mine">
            <T v="h2">{t('friend.goals', { year: g.year })}</T>
            {goalLines.length === 0 ? <T v="muted">{t('friend.noGoals', { year: g.year })}</T> : null}
            {goalLines.map((line) => (
              <T key={line} v="label">{line}</T>
            ))}
          </Card>
        ) : null}

        {sharesAny ? (
          <View style={{ gap: space.s }} testID="friend-reading">
            <T v="h2">{t('friend.reading')}</T>
            {p.reading.length === 0 ? <T v="muted">{t('friend.nothingReading')}</T> : null}
            {p.reading.map((entry) => (
              <StoryRow key={entry.story_id} entry={entry} />
            ))}
          </View>
        ) : null}

        {sharesAny ? (
          <View style={{ gap: space.s }} testID="friend-finished">
            <T v="h2">{t('friend.finished')}</T>
            {p.finished.length === 0 ? <T v="muted">{t('friend.nothingFinished')}</T> : null}
            {p.finished.map((f) => (
              <Pressable
                key={f.story.id}
                accessibilityRole="link"
                accessibilityLabel={f.story.title}
                onPress={() => router.push({ pathname: '/story/[id]', params: { id: f.story.id } })}
              >
                <Card>
                  <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
                    <StoryCover story={f.story} width={48} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T v="label" numberOfLines={2}>{f.story.title}</T>
                      <T v="muted" numberOfLines={1}>{f.story.author_name}</T>
                      {f.rating ? <T v="muted">{t('friend.rating', { rating: Number(f.rating) })}</T> : null}
                    </View>
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        ) : null}

        <ErrorText>{failed ? t('friends.error') : null}</ErrorText>
        {confirm ? (
          <Button variant="secondary" title={t('friend.removeConfirm', { name })} onPress={() => void remove()} />
        ) : (
          <Button variant="link" title={t('friend.remove')} onPress={() => setConfirm(true)} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
