// A reading group's link (livami.app/g/<token> → here): finds the group and shows it, with "Join".
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { T } from '@/components/ui';
import { useT } from '@/i18n';
import { groupForToken } from '@/lib/readTogether';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

export default function JoinGroup() {
  const { c } = useTheme();
  const t = useT();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { data: id, error } = useLookup(`join-${token}`, () => groupForToken(token));

  useEffect(() => {
    if (id) router.replace({ pathname: '/group/[id]', params: { id, t: token } });
  }, [id, token]);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground, padding: space.xl }}>
      {id === null || error !== undefined ? <T v="muted">{t('together.gone')}</T> : <ActivityIndicator color={c.signal} />}
    </SafeAreaView>
  );
}
