import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Button, T } from '@/components/ui';
import { useT } from '@/i18n';
import { space, useTheme } from '@/theme';

// An address the app doesn't have (an old or mistyped link). Without this file Expo Router shows its own developer page.
export default function NotFound() {
  const { c } = useTheme();
  const t = useT();
  const router = useRouter();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: space.xl, gap: space.l, backgroundColor: c.ground }}>
      <T v="h1">{t('common.notFoundTitle')}</T>
      <T v="muted">{t('common.notFoundHint')}</T>
      <Button title={t('common.toApp')} onPress={() => router.replace('/')} />
    </View>
  );
}
