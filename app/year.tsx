// The year in reading (docs/DECISIONS.md, "Year in reading"): what the reader finished in a year, as one card made
// to be screenshotted and posted, plus a text to share. Private: built from the reader's own readings.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { StoryCover } from '@/components/StoryCover';
import { Button, Card, Chip, ErrorText, T } from '@/components/ui';
import { useLanguage, useT } from '@/i18n';
import type { MessageKey } from '@/i18n/en';
import { useAuth } from '@/lib/auth';
import { shareText } from '@/lib/share';
import { useLookup } from '@/lib/useLookup';
import { loadYearInReading, type YearSummary } from '@/lib/yearInReading';
import { space, useTheme } from '@/theme';

/** The year to show first: this year, except in January, when last year's is the one people post. */
export function defaultYear(now = new Date()): number {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

export default function YearScreen() {
  const t = useT();
  const { c } = useTheme();
  const { language } = useLanguage();
  const params = useLocalSearchParams<{ year?: string }>();
  const userId = useAuth().session?.user.id;
  const asked = Number(params.year);
  const [year, setYear] = useState(Number.isInteger(asked) && asked >= 1900 ? asked : defaultYear());
  const [attempt, setAttempt] = useState(0);
  const page = useLookup(userId ? `${year}:${attempt}` : null, () => loadYearInReading(userId!, year));
  const shown = page.data ?? (page.previous?.year === year ? page.previous : undefined);
  const [shared, setShared] = useState(false);

  const years = shown ? [...new Set([defaultYear(), ...shown.years, year])].sort((a, b) => b - a) : [year];

  return (
    <ScrollView style={{ backgroundColor: c.ground }} contentContainerStyle={{ padding: space.xl, gap: space.l }}>
      {years.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {years.map((y) => (
            <Chip
              key={y}
              label={String(y)}
              active={y === year}
              onPress={() => {
                setShared(false);
                setYear(y);
                router.setParams({ year: String(y) });
              }}
            />
          ))}
        </View>
      ) : null}

      {shown ? (
        <>
          <YearCard summary={shown} />
          {shown.finished.length > 0 ? (
            <View style={{ gap: space.s }}>
              <T v="muted">{t('year.screenshot')}</T>
              <Button
                variant="secondary"
                title={t('year.share')}
                onPress={async () => {
                  const how = await shareText(shareMessage(shown, t, language));
                  setShared(how === 'copied');
                }}
              />
              {shared ? <T v="muted">{t('year.shared')}</T> : null}
            </View>
          ) : null}
          {shown.undated > 0 ? <T v="muted">{t('year.undated', { count: shown.undated })}</T> : null}
          <T v="muted">{t('year.private')}</T>
        </>
      ) : page.error ? (
        <View style={{ gap: space.m }}>
          <ErrorText>{t('year.loadFailed')}</ErrorText>
          <Button variant="secondary" title={t('year.retry')} onPress={() => setAttempt((a) => a + 1)} />
        </View>
      ) : (
        <ActivityIndicator color={c.signal} />
      )}
    </ScrollView>
  );
}

type Translate = ReturnType<typeof useT>;

export function shareMessage(s: YearSummary, t: Translate, language: 'en' | 'bg'): string {
  const parts = [
    t('year.shareText', {
      year: s.year,
      stories: t('year.stories', { count: s.finished.length }),
      split: t('year.split', { books: t('year.books', { count: s.books }), fics: t('year.fics', { count: s.fics }) }),
    }),
  ];
  if (s.pages > 0) parts.push(t('year.sharePages', { pages: groupDigits(s.pages, language) }));
  if (s.chapters > 0) parts.push(t('year.shareChapters', { chapters: groupDigits(s.chapters, language) }));
  parts.push('https://livami.app');
  return parts.join(' ');
}

/** 12,480 / 12 480: our own grouping, as Hermes's ICU data varies between builds. */
export function groupDigits(n: number, language: 'en' | 'bg'): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, language === 'bg' ? '\u00a0' : ',');
}

/** The card people screenshot: everything fits on one phone screen for a typical year. */
function YearCard({ summary: s }: { summary: YearSummary }) {
  const t = useT();
  const { language } = useLanguage();
  const { c, fonts } = useTheme();
  const month = (m: number) => t(`legal.month${m}` as MessageKey);

  if (s.finished.length === 0) {
    return (
      <Card tone="mine">
        <T v="overline">{t('year.kicker', { year: s.year })}</T>
        <T v="moment">{t('year.title', { year: s.year })}</T>
        <T v="muted">{t('year.empty', { year: s.year })}</T>
      </Card>
    );
  }

  // Each story once in the mosaic, in the order it was first finished that year.
  const covers = s.finished.map((r) => r.story).filter((story, i, all) => all.findIndex((x) => x.id === story.id) === i);
  const big = (n: number) => groupDigits(n, language);

  return (
    <View testID="year-card">
      <Card tone="mine" style={{ gap: space.m }}>
        <T v="overline">{t('year.kicker', { year: s.year })}</T>
        <T v="moment" style={{ fontSize: 34, lineHeight: 40 }}>
          {t('year.title', { year: s.year })}
        </T>

        <View>
          <Text style={{ fontFamily: fonts.display, fontSize: 30, color: c.ink }}>{t('year.stories', { count: s.finished.length })}</Text>
          <T v="muted">{t('year.split', { books: t('year.books', { count: s.books }), fics: t('year.fics', { count: s.fics }) })}</T>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.l }}>
          {s.pages > 0 ? <Stat value={big(s.pages)} label={t('year.pages')} /> : null}
          {s.chapters > 0 ? <Stat value={big(s.chapters)} label={t('year.chapters')} /> : null}
          {s.rereads > 0 ? <Stat value={big(s.rereads)} label={t('year.rereads')} /> : null}
        </View>

        {s.busiestMonth && s.finished.length > 1 ? (
          <Line label={t('year.busiest')} value={t('year.busiestValue', { month: month(s.busiestMonth), count: s.busiestMonthCount })} />
        ) : null}
        {s.topFandom ? <Line label={t('year.fandom')} value={t('year.fandomValue', { name: s.topFandom.name, count: s.topFandom.count })} /> : null}
        {s.longest ? <Line label={t('year.longest')} value={t('year.longestValue', { title: s.longest.title, pages: big(s.longest.page_count ?? 0) })} /> : null}

        {s.favourites.length > 0 ? (
          <View style={{ gap: space.s }}>
            <T v="label">{t('year.loved')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {s.favourites.slice(0, 5).map((story) => (
                <CoverLink key={story.id} story={story} width={56} />
              ))}
            </View>
          </View>
        ) : null}

        <View style={{ gap: space.s }}>
          <T v="label">{t('year.all')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {covers.map((story) => (
              <CoverLink key={story.id} story={story} width={covers.length > 24 ? 34 : 44} />
            ))}
          </View>
        </View>

        <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, letterSpacing: 1, color: c.accent, textAlign: 'right' }}>{t('year.footer')}</Text>
      </Card>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const { c, fonts } = useTheme();
  return (
    <View>
      <Text style={{ fontFamily: fonts.display, fontSize: 26, color: c.ink }}>{value}</Text>
      <T v="muted">{label}</T>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <T v="label">{label}</T>
      <T v="body">{value}</T>
    </View>
  );
}

function CoverLink({ story, width }: { story: YearSummary['finished'][number]['story']; width: number }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={story.title} onPress={() => router.push(`/story/${story.id}`)}>
      <StoryCover story={story} width={width} />
    </Pressable>
  );
}
