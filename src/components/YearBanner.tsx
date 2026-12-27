// "Your year in reading is ready" on Home, right under the greeting (PO, 27 Dec 2026), from 1 December to the end of
// January, once the reader has finished something that year with a date. "Not now" hides it until the app is opened
// again (PO: hidden for good, readers wouldn't know where to find it; the profile has it too).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, T } from '@/components/ui';
import { useT } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { space, useTheme } from '@/theme';

// Hidden for this run of the app only.
let dismissedThisRun = false;

/** The year the banner is about, or null outside December and January. */
export function bannerYear(now = new Date()): number | null {
  if (now.getMonth() === 11) return now.getFullYear();
  if (now.getMonth() === 0) return now.getFullYear() - 1;
  return null;
}

export function YearBanner({ userId }: { userId: string | undefined }) {
  const t = useT();
  const { c, fonts } = useTheme();
  const year = bannerYear();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!year || !userId) return;
    let live = true;
    (async () => {
      if (dismissedThisRun) return;
      const { count } = await supabase
        .from('readings')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('finished_on', `${year}-01-01`)
        .lte('finished_on', `${year}-12-31`);
      if (live && (count ?? 0) > 0) setShow(true);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [year, userId]);

  if (!show || !year) return null;
  return (
    <View testID="year-banner">
      <Card tone="mine">
        <Text style={{ fontFamily: fonts.moment, fontSize: 26, lineHeight: 30, color: c.ink }}>{t('year.bannerTitle', { year })}</Text>
        <T v="muted">{t('year.bannerBody')}</T>
        <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Button title={t('year.bannerOpen')} onPress={() => router.push({ pathname: '/year', params: { year: String(year) } })} />
          </View>
          <Button
            variant="link"
            title={t('year.bannerDismiss')}
            onPress={() => {
              dismissedThisRun = true;
              setShow(false);
            }}
          />
        </View>
      </Card>
    </View>
  );
}
