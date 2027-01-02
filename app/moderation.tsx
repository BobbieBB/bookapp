import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MissingCounts } from '@/components/MissingCounts';
import { ModerationQueue } from '@/components/ModerationQueue';
import { Button, ErrorText, T } from '@/components/ui';
import { useT } from '@/i18n';
import { errorCode, fetchEmailHealth, fetchQueue } from '@/lib/moderation';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

// Profile > Moderation: the open reports and requests, newest first (docs/DECISIONS.md, "Moderation
// in v1"). Only admins get the link; the database refuses everyone else, and this screen says so.

// Postgres' "permission denied" (42501): moderation_queue refuses readers who are not admins.
const refused = (error: unknown) => errorCode(error) === '42501';

export default function Moderation() {
  const { c } = useTheme();
  const t = useT();
  const [version, setVersion] = useState(0);
  const [countsWaiting, setCountsWaiting] = useState(false);
  const { data, error, previous } = useLookup(`moderation-queue-${version}`, fetchQueue);
  // After an action the list reloads; the old one stays on screen meanwhile instead of a spinner.
  const items = data ?? previous;
  // Mail to the moderator can fail after the database has committed; a refusal from the admin check or a
  // failed lookup just shows no banner (the queue itself says what is wrong).
  const { data: health } = useLookup(`moderation-email-health-${version}`, fetchEmailHealth);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.ground }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.l }}>
        <T v="h1">{t('moderation.title')}</T>
        {health && health.failures > 0 ? (
          <View accessibilityRole="alert">
            <ErrorText>
              {health.last_status === null
                ? t('moderation.emailNoAnswer', { address: health.to_address })
                : t('moderation.emailFailing', { address: health.to_address, status: health.last_status })}
            </ErrorText>
          </View>
        ) : null}
        {error !== undefined && (refused(error) || !items) ? (
          <ErrorText>{refused(error) ? t('moderation.refused') : t('moderation.error')}</ErrorText>
        ) : (
          <>
            {error !== undefined ? (
              // The reload failed (after an action, say): keep the last list and let the moderator retry.
              <View style={{ alignItems: 'flex-start', gap: space.s }}>
                <ErrorText>{t('moderation.error')}</ErrorText>
                <Button variant="secondary" title={t('common.tryAgain')} onPress={() => setVersion((v) => v + 1)} />
              </View>
            ) : null}
            {items ? (
              <>
                <ModerationQueue items={items} onResolved={() => setVersion((v) => v + 1)} moreBelow={countsWaiting} />
                <MissingCounts onWaiting={setCountsWaiting} />
              </>
            ) : (
              <ActivityIndicator color={c.signal} accessibilityLabel={t('moderation.loading')} />
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
