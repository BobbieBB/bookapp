// The story page's "Read together" card (docs/DECISIONS.md, "Read together"): your reading groups for this story,
// open invites, and "Read together with friends", which starts a group and opens it to invite people.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, ErrorText, T } from '@/components/ui';
import { useT } from '@/i18n';
import { myGroups, startGroup } from '@/lib/readTogether';
import { useLookup } from '@/lib/useLookup';
import { space } from '@/theme';

export function ReadTogether({ storyId, version }: { storyId: string; version: number }) {
  const t = useT();
  const { data, previous } = useLookup(`groups-${storyId}-${version}`, () => myGroups(storyId));
  const groups = data ?? previous ?? [];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function start() {
    setFailed(false);
    setBusy(true);
    try {
      const id = await startGroup(storyId);
      router.push({ pathname: '/group/[id]', params: { id } });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const open = (id: string) => router.push({ pathname: '/group/[id]', params: { id } });

  return (
    <View testID="read-together">
      <Card>
        <T v="h2">{t('together.title')}</T>
        {groups.length === 0 ? <T v="muted">{t('together.hint')}</T> : null}
        {groups.map((g) => (
          <Pressable key={g.id} accessibilityRole="link" onPress={() => open(g.id)} style={{ paddingVertical: space.xs }}>
            <T v="label">
              {g.relation === 'invited'
                ? t('together.invitedRow')
                : g.members.length
                  ? t('together.withRow', { names: g.members.slice(0, 3).join(', ') + (g.members.length > 3 ? ` +${g.members.length - 3}` : '') })
                  : t('together.aloneRow')}
            </T>
          </Pressable>
        ))}
        <ErrorText>{failed ? t('friends.error') : null}</ErrorText>
        <View style={{ alignItems: 'flex-start' }}>
          <Button variant="secondary" title={t('together.start')} onPress={() => void start()} loading={busy} />
        </View>
      </Card>
    </View>
  );
}
