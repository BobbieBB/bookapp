// A friend's invite link (livami.app/f/<token> → here). Accepting makes you friends at once: sending the link was
// the inviter's yes (docs/DECISIONS.md, "Friends").
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, ErrorText, T } from '@/components/ui';
import { useT } from '@/i18n';
import { acceptInvite, inviteInfo, readerName } from '@/lib/friends';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

export default function Invite() {
  const { c } = useTheme();
  const t = useT();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { data: info, error } = useLookup(`invite-${token}`, () => inviteInfo(token));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const openFriend = (id: string) => router.replace({ pathname: '/friend/[id]', params: { id } });

  async function accept() {
    setFailed(false);
    setBusy(true);
    try {
      openFriend(await acceptInvite(token));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }}>
        {info === undefined && error === undefined ? <ActivityIndicator color={c.signal} /> : null}
        {error !== undefined ? <ErrorText>{t('friends.error')}</ErrorText> : null}
        {info === null ? <T v="muted">{t('invite.gone')}</T> : null}
        {info?.own ? <T v="muted">{t('invite.own')}</T> : null}
        {info && !info.own && info.relation === 'friends' ? (
          <Card>
            <T>{t('invite.already', { name: readerName(info) })}</T>
            <Button title={t('invite.open')} onPress={() => openFriend(info.id)} />
          </Card>
        ) : null}
        {info && !info.own && info.relation !== 'friends' ? (
          <Card tone="mine">
            <T v="h1">{t('invite.title', { name: readerName(info) })}</T>
            <T v="muted">{t('invite.hint')}</T>
            <Button title={t('invite.accept')} loading={busy} onPress={() => void accept()} />
            <Button variant="link" title={t('invite.notNow')} onPress={leave} />
            <ErrorText>{failed ? t('friends.error') : null}</ErrorText>
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
