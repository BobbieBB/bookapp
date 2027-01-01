// Friends (docs/DECISIONS.md, "Friends"): invite link, search by username, requests, the list, and what friends see.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, ErrorText, Field, T, Toggle } from '@/components/ui';
import { useT } from '@/i18n';
import {
  answerRequest,
  inviteUrl,
  myFriends,
  myInviteToken,
  mySharing,
  readerName,
  removeFriend,
  resetInviteToken,
  saveSharing,
  searchReaders,
  sendRequest,
  type Reader,
  type Sharing,
} from '@/lib/friends';
import { shareText } from '@/lib/share';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

function errorKey(e: unknown) {
  return (e as { code?: string })?.code === '54000' ? 'friends.tooMany' : 'friends.error';
}

export default function Friends() {
  const { c } = useTheme();
  const t = useT();
  const router = useRouter();
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState<'friends.error' | 'friends.tooMany' | null>(null);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const reload = () => setVersion((v) => v + 1);

  const list = useLookup(`friends-${version}`, myFriends);
  const people = list.data ?? list.previous;
  const q = query.trim();
  const found = useLookup(q.length >= 2 ? `search-${q}-${version}` : null, () => searchReaders(q), 300);
  const results = q.length >= 2 ? found.data : undefined;

  async function act(run: () => Promise<unknown>) {
    setFailed(null);
    try {
      await run();
      reload();
    } catch (e) {
      setFailed(errorKey(e));
    }
  }

  async function shareInvite(reset = false) {
    setFailed(null);
    setNote(null);
    try {
      const token = reset ? await resetInviteToken() : await myInviteToken();
      const how = await shareText(t('friends.inviteMessage', { url: inviteUrl(token) }));
      if (how === 'copied') setNote(t('friends.inviteCopied'));
    } catch {
      setFailed('friends.error');
    }
  }

  const received = people?.filter((p) => p.relation === 'received') ?? [];
  const sent = people?.filter((p) => p.relation === 'sent') ?? [];
  const friends = people?.filter((p) => p.relation === 'friends') ?? [];

  const name = (r: Reader) => (
    <View style={{ flex: 1 }}>
      <T v="label">{readerName(r)}</T>
      {r.display_name ? <T v="muted">@{r.username}</T> : null}
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }} keyboardShouldPersistTaps="handled">
        <T v="h1">{t('friends.title')}</T>

        <Card tone="mine">
          <T v="h2">{t('friends.inviteTitle')}</T>
          <T v="muted">{t('friends.inviteHint')}</T>
          <Button title={t('friends.inviteShare')} onPress={() => void shareInvite()} />
          {note ? <T v="muted">{note}</T> : null}
          <View style={{ alignItems: 'flex-start' }}>
            <Button variant="link" title={t('friends.inviteReset')} onPress={() => void shareInvite(true)} />
          </View>
        </Card>

        <ErrorText>{failed ? t(failed) : list.error !== undefined && !people ? t('friends.error') : null}</ErrorText>

        <Card>
          <Field
            label={t('friends.searchLabel')}
            placeholder={t('friends.searchPlaceholder')}
            value={query}
            onChangeText={setQuery}
            onClear={() => setQuery('')}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {q.length >= 2 && !results && found.error === undefined ? <ActivityIndicator color={c.signal} /> : null}
          {results && results.length === 0 ? <T v="muted">{t('friends.searchEmpty')}</T> : null}
          {results?.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              {name(r)}
              {r.relation === 'none' ? (
                <Button variant="secondary" title={t('friends.add')} onPress={() => void act(() => sendRequest(r.id))} />
              ) : r.relation === 'received' ? (
                <Button variant="secondary" title={t('friends.accept')} onPress={() => void act(() => answerRequest(r.id, true))} />
              ) : r.relation === 'sent' ? (
                <T v="muted">{t('friends.sent')}</T>
              ) : (
                <Button variant="link" title={t('invite.open')} onPress={() => router.push({ pathname: '/friend/[id]', params: { id: r.id } })} />
              )}
            </View>
          ))}
        </Card>

        {!people && list.error === undefined ? <ActivityIndicator color={c.signal} /> : null}

        {received.length > 0 ? (
          <View testID="friend-requests">
          <Card>
            <T v="h2">{t('friends.requests')}</T>
            {received.map((r) => (
              <View key={r.id} style={{ gap: space.s }}>
                {name(r)}
                <View style={{ flexDirection: 'row', gap: space.s }}>
                  <Button title={t('friends.accept')} onPress={() => void act(() => answerRequest(r.id, true))} />
                  <Button variant="secondary" title={t('friends.decline')} onPress={() => void act(() => answerRequest(r.id, false))} />
                </View>
              </View>
            ))}
          </Card>
          </View>
        ) : null}

        {people ? (
          <View style={{ gap: space.s }}>
            <T v="h2">{t('friends.list')}</T>
            {friends.length === 0 ? <T v="muted">{t('friends.empty')}</T> : null}
            {friends.map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="link"
                accessibilityLabel={readerName(r)}
                onPress={() => router.push({ pathname: '/friend/[id]', params: { id: r.id } })}
              >
                <Card>{name(r)}</Card>
              </Pressable>
            ))}
          </View>
        ) : null}

        {sent.length > 0 ? (
          <Card>
            <T v="h2">{t('friends.waiting')}</T>
            {sent.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                {name(r)}
                <Button variant="secondary" title={t('friends.cancel')} onPress={() => void act(() => removeFriend(r.id))} />
              </View>
            ))}
          </Card>
        ) : null}

        <WhatFriendsSee />
      </ScrollView>
    </SafeAreaView>
  );
}

function WhatFriendsSee() {
  const t = useT();
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data, error, previous } = useLookup(`friend-sharing-${version}`, mySharing);
  const known = data ?? previous;

  async function change(next: Sharing) {
    setFailed(false);
    setSaving(true);
    try {
      await saveSharing(next);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
      setVersion((v) => v + 1);
    }
  }

  const toggle = (key: keyof Sharing, label: string) => (
    <Toggle
      label={label}
      value={known?.[key] ?? false}
      disabled={!known || saving}
      onChange={(on) => known && void change({ ...known, [key]: on })}
    />
  );

  return (
    <Card>
      <T v="h2">{t('friends.sharingTitle')}</T>
      <T v="muted">{t('friends.sharingHint')}</T>
      {toggle('books', t('friends.shareBooks'))}
      {toggle('fics', t('friends.shareFics'))}
      {toggle('goals', t('friends.shareGoals'))}
      <ErrorText>{failed || error !== undefined ? t('friends.error') : null}</ErrorText>
    </Card>
  );
}
