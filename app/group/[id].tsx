// A reading group (docs/DECISIONS.md, "Read together"): who's in it, inviting friends or sharing the link, and the
// group's chapter rooms you have reached. An invited friend accepts here; someone with the link joins here.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ROOMS_ON_STORY_PAGE, RoomRow, unlockedChapters, useEnterRoom } from '@/components/StoryRooms';
import { Button, Card, ErrorText, T } from '@/components/ui';
import { useT } from '@/i18n';
import { myFriends, readerName } from '@/lib/friends';
import {
  answerGroupInvite,
  GROUP_LIMIT,
  groupInfo,
  groupLink,
  groupChatCount,
  groupChatPath,
  groupRooms,
  groupToken,
  inviteToGroup,
  joinByToken,
  leaveGroup,
  type GroupInfo,
} from '@/lib/readTogether';
import type { SectionLabel } from '@/lib/sections';
import { shareText } from '@/lib/share';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

export default function GroupScreen() {
  const { c } = useTheme();
  const t = useT();
  const params = useLocalSearchParams<{ id: string; t?: string }>();
  const id = params.id;
  const [token, setToken] = useState(params.t);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  const info = useLookup(`group-${id}-${token ?? ''}-${version}`, () => groupInfo(id, token));
  const g = info.data ?? info.previous;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function act(run: () => Promise<unknown>, after?: () => void) {
    setFailed(null);
    setBusy(true);
    try {
      await run();
      after?.();
      reload();
    } catch (e) {
      setFailed((e as { code?: string })?.code === '54000' ? t('together.full') : t('friends.error'));
    } finally {
      setBusy(false);
    }
  }

  if (!g) {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground, padding: space.xl }}>
        {info.error === undefined ? <ActivityIndicator color={c.signal} /> : <T v="muted">{t('together.gone')}</T>}
      </SafeAreaView>
    );
  }

  const names = g.members.map(readerName);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }}>
        <View style={{ gap: space.xs }}>
          <T v="muted">{t('together.title')}</T>
          <T v="h1">{g.story.title}</T>
          <T v="muted">{g.story.author_name}</T>
        </View>

        {g.relation === 'invited' ? (
          <Card tone="mine">
            <T v="h2">{t('together.inviteTitle', { name: g.invited_by ? readerName(g.invited_by) : '…' })}</T>
            <T v="muted">{t('together.inviteHint')}</T>
            <T>{t('together.members', { names: names.join(', ') })}</T>
            <Button title={t('friends.accept')} loading={busy} onPress={() => void act(() => answerGroupInvite(id, true))} />
            <Button variant="secondary" title={t('friends.decline')} onPress={() => void act(() => answerGroupInvite(id, false), () => router.back())} />
          </Card>
        ) : null}

        {g.relation === 'link' ? (
          <Card tone="mine">
            <T v="h2">{t('together.joinTitle')}</T>
            <T v="muted">{t('together.inviteHint')}</T>
            <T>{t('together.members', { names: names.join(', ') })}</T>
            <Button
              title={t('together.join')}
              loading={busy}
              onPress={() => void act(() => joinByToken(token!), () => setToken(undefined))}
            />
          </Card>
        ) : null}

        <ErrorText>{failed}</ErrorText>

        {g.relation === 'member' ? <MemberView g={g} version={version} onChanged={reload} label={(g.story.section_label as SectionLabel) ?? 'chapter'} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function MemberView({ g, version, onChanged, label }: { g: GroupInfo; version: number; onChanged: () => void; label: SectionLabel }) {
  const t = useT();
  const { c } = useTheme();
  const rooms = useLookup(`group-rooms-${g.id}-${version}`, () => groupRooms(g.id));
  const chat = useLookup(`group-chat-${g.id}-${version}`, () => groupChatCount(g.id));
  const list = rooms.data ?? rooms.previous;
  const open = list ? unlockedChapters(list) : [];
  const epilogue = list?.find((r) => r.kind === 'epilogue' && r.unlocked);
  const { enter, dialog } = useEnterRoom(g.story.id, g.id);
  const friends = useLookup(`group-friends-${version}`, myFriends);
  const inGroup = new Set([...g.members, ...g.invited].map((p) => p.id));
  const candidates = (friends.data ?? friends.previous ?? []).filter((f) => f.relation === 'friends' && !inGroup.has(f.id));
  const full = g.size >= GROUP_LIMIT;
  const [failed, setFailed] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // Like the story page: the latest rooms you reached, and "All (N)" for the rest (PO, 1 Jan 2027: not the whole list).
  const [showAll, setShowAll] = useState(false);
  const { fonts } = useTheme();

  async function invite(userId: string) {
    setFailed(null);
    try {
      await inviteToGroup(g.id, userId);
      onChanged();
    } catch (e) {
      setFailed((e as { code?: string })?.code === '54000' ? t('together.full') : t('friends.error'));
    }
  }

  async function shareLink() {
    setFailed(null);
    setNote(null);
    try {
      const how = await shareText(t('together.linkMessage', { title: g.story.title, url: groupLink(await groupToken(g.id)) }));
      if (how === 'copied') setNote(t('friends.inviteCopied'));
    } catch {
      setFailed(t('friends.error'));
    }
  }

  async function leave() {
    try {
      await leaveGroup(g.id);
      router.back();
    } catch {
      setFailed(t('friends.error'));
    }
  }

  return (
    <>
      {dialog}
      {/* Who's in it and inviting more, together at the top (PO, 1 Jan 2027: the invite sat at the very bottom). */}
      <Card>
        <T v="h2">{t('together.membersTitle', { count: g.size, limit: GROUP_LIMIT })}</T>
        {g.members.map((p) => (
          <T key={p.id} v="label">{readerName(p)}</T>
        ))}
        {g.invited.map((p) => (
          <T key={p.id} v="muted">{t('together.invitedPerson', { name: readerName(p) })}</T>
        ))}
        {full ? <T v="muted">{t('together.full')}</T> : null}
        {!full
          ? candidates.map((f) => (
              <View key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                <T v="label" style={{ flex: 1 }}>{readerName(f)}</T>
                <Button variant="secondary" title={t('together.invite')} onPress={() => void invite(f.id)} />
              </View>
            ))
          : null}
        {/* The link's message names the fic, and the link opens nothing for those who haven't added it. */}
        {g.story.is_locked ? (
          <T v="muted">{t('together.locked')}</T>
        ) : !full ? (
          <Button variant="secondary" title={t('together.shareLink')} onPress={() => void shareLink()} />
        ) : null}
        {note ? <T v="muted">{note}</T> : null}
        <ErrorText>{failed}</ErrorText>
      </Card>

      {/* Everyday talk for the whole group, whatever chapter each is on (PO, 1 Jan 2027). */}
      <Pressable
        testID="group-chat"
        accessibilityRole="link"
        accessibilityLabel={t('together.chatTitle')}
        onPress={() => router.push(groupChatPath(g.story.id, g.id) as never)}
      >
        <Card tone="mine">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h2">{t('together.chatTitle')}</T>
              <T v="muted">{t('together.chatRowHint')}</T>
            </View>
            {chat.data ? <T v="label">{t('story.comments', { count: chat.data })}</T> : null}
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 20, color: c.ink }}>›</Text>
          </View>
        </Card>
      </Pressable>

      <View style={{ gap: space.s }} testID="group-rooms">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <T v="overline">{t('together.rooms')}</T>
          {open.length > ROOMS_ON_STORY_PAGE ? (
            <Pressable accessibilityRole="button" onPress={() => setShowAll((v) => !v)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: c.ink }}>
                {showAll ? t('together.fewer') : `${t('story.allRooms', { count: open.length })} ›`}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {!list ? <ActivityIndicator color={c.signal} /> : null}
        {list && open.length === 0 && !epilogue ? <T v="muted">{t('together.noRooms')}</T> : null}
        {(showAll ? open : open.slice(0, ROOMS_ON_STORY_PAGE)).map((room) => (
          <RoomRow key={room.section_number} room={room} label={label} onEnter={() => enter(room)} />
        ))}
        {epilogue ? <RoomRow room={epilogue} label={label} onEnter={() => enter(epilogue)} /> : null}
      </View>

      {confirmLeave ? (
        <Button variant="secondary" title={t('together.leaveConfirm')} onPress={() => void leave()} />
      ) : (
        <Button variant="link" title={t('together.leave')} onPress={() => setConfirmLeave(true)} />
      )}
    </>
  );
}
