import { View } from 'react-native';

import { Button, ErrorText } from '@/components/ui';
import { useT } from '@/i18n';
import type { useMyLibrary } from '@/lib/library';
import { space } from '@/theme';

/** Why the library isn't shown (or its order not saved), in words, with a way to try loading it again. */
export function LibraryError({ error, onRetry }: { error: ReturnType<typeof useMyLibrary>['error']; onRetry: () => void }) {
  const t = useT();
  if (!error) return null;
  return (
    <View style={{ gap: space.m }}>
      <ErrorText>{t(error === 'load' ? 'library.loadFailed' : 'library.orderFailed')}</ErrorText>
      {error === 'load' ? <Button variant="secondary" title={t('common.tryAgain')} onPress={onRetry} /> : null}
    </View>
  );
}
