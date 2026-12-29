// The year in reading (docs/DECISIONS.md, "Year in reading"): what the reader finished in a year, as one card made
// to be screenshotted and posted, plus a text to share. Private: built from the reader's own readings.
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { StoryCover } from '@/components/StoryCover';
import { Button, Card, Chip, ErrorText, Field, T } from '@/components/ui';
import { useLanguage, useT } from '@/i18n';
import type { MessageKey } from '@/i18n/en';
import { useAuth } from '@/lib/auth';
import { coverSrc } from '@/lib/covers';
import { shareText } from '@/lib/share';
import { useLookup } from '@/lib/useLookup';
import { canShareYearImage, shareYearImage, type YearImage } from '@/lib/yearImage';
import { goalProgress, loadYearInReading, saveReadingGoal, type ReadingGoal, type YearSummary } from '@/lib/yearInReading';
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
  const [shared, setShared] = useState<null | 'copied' | 'downloaded'>(null);
  const [imaging, setImaging] = useState(false);

  // In December, next year is there too: to set its goals.
  const now = new Date();
  const nextYear = now.getMonth() === 11 ? [now.getFullYear() + 1] : [];
  const years = shown ? [...new Set([defaultYear(), ...nextYear, ...shown.years, year])].sort((a, b) => b - a) : [year];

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
                setShared(null);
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
              {/* One Share (PO, 27 Dec 2026): the card as an image where the browser can share or save one, with the
                  text alongside; otherwise (the apps, for now) the text, and a screenshot is the image. */}
              <Button
                title={t('year.shareOne')}
                loading={imaging}
                onPress={async () => {
                  setImaging(true);
                  const how = canShareYearImage ? await shareYearImage(yearImageOf(shown, t, language)) : 'failed';
                  setImaging(false);
                  if (how === 'shared') return setShared(null);
                  if (how === 'downloaded') return setShared('downloaded');
                  const text = await shareText(shareMessage(shown, t, language));
                  setShared(text === 'copied' ? 'copied' : null);
                }}
              />
              {!canShareYearImage ? <T v="muted">{t('year.screenshot')}</T> : null}
              {shared === 'copied' ? <T v="muted">{t('year.shared')}</T> : null}
              {shared === 'downloaded' ? <T v="muted">{t('year.imageDownloaded')}</T> : null}
            </View>
          ) : null}
          {shown.undated > 0 ? <T v="muted">{t('year.undated', { count: shown.undated })}</T> : null}
          {!userId ? null : shown.goal ? (
            <GoalEditor key={year} userId={userId} year={year} goal={shown.goal} onSaved={() => setAttempt((a) => a + 1)} />
          ) : (
            <View style={{ gap: space.m }}>
              <ErrorText>{t('year.goalLoadFailed')}</ErrorText>
              <Button variant="secondary" title={t('year.retry')} onPress={() => setAttempt((a) => a + 1)} />
            </View>
          )}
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

/** Optional goals for the year shown: books, fics, either or neither. */
function GoalEditor({ userId, year, goal, onSaved }: { userId: string; year: number; goal: ReadingGoal; onSaved: () => void }) {
  const t = useT();
  const [books, setBooks] = useState(goal.books ? String(goal.books) : '');
  const [fics, setFics] = useState(goal.fics ? String(goal.fics) : '');
  const [state, setState] = useState<null | 'saving' | 'saved' | 'failed'>(null);
  const parse = (v: string) => (v.trim() === '' ? null : Number(v));
  const b = parse(books);
  const f = parse(fics);
  const ok = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= 5000);
  return (
    <View testID="year-goals">
    <Card>
      <T v="h2">{t('year.goalTitle', { year })}</T>
      <T v="muted">{t('year.goalHint')}</T>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <View style={{ flex: 1 }}>
          <Field label={t('year.goalBooks')} value={books} onChangeText={(v) => setBooks(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={t('year.goalFics')} value={fics} onChangeText={(v) => setFics(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
        </View>
      </View>
      {!ok(b) || !ok(f) ? <ErrorText>{t('year.goalBad')}</ErrorText> : null}
      <Button
        variant="secondary"
        title={t('year.goalSave')}
        disabled={!ok(b) || !ok(f)}
        loading={state === 'saving'}
        onPress={async () => {
          setState('saving');
          try {
            await saveReadingGoal(userId, year, { books: b, fics: f });
            setState('saved');
            onSaved();
          } catch {
            setState('failed');
          }
        }}
      />
      {state === 'saved' ? <T v="muted">{t('year.goalSaved')}</T> : null}
      {state === 'failed' ? <ErrorText>{t('year.goalFailed')}</ErrorText> : null}
    </Card>
    </View>
  );
}

/** The card as data for the shareable image (src/lib/yearImage.web.ts). */
export function yearImageOf(s: YearSummary, t: Translate, language: 'en' | 'bg'): YearImage {
  const big = (n: number) => groupDigits(n, language);
  const month = (m: number) => t(`legal.month${m}` as MessageKey);
  const goalOf = (done: number, target: number | null) => {
    const p = goalProgress(done, target);
    return p && target ? { ...p, text: p.reached ? t('year.goalReached', { target }) : t('year.goalProgress', { done, target }) } : null;
  };
  const sections: YearImage['sections'] = [];
  if (s.books > 0 || s.goal?.books) {
    sections.push({
      title: t('year.sectionBooks'),
      headline: t('year.books', { count: s.books }),
      goal: goalOf(s.books, s.goal?.books ?? null),
      details: [
        s.pages > 0 ? `${big(s.pages)} ${t('year.pages')}` : '',
        s.longest ? `${t('year.longest')}: ${t('year.longestValue', { title: s.longest.title, pages: big(s.longest.page_count ?? 0) })}` : '',
      ].filter(Boolean),
    });
  }
  if (s.fics > 0 || s.goal?.fics) {
    sections.push({
      title: t('year.sectionFics'),
      headline: t('year.fics', { count: s.fics }),
      goal: goalOf(s.fics, s.goal?.fics ?? null),
      details: [
        s.chapters > 0 ? `${big(s.chapters)} ${t('year.chapters')}` : '',
        s.topFandom ? `${t('year.fandom')}: ${t('year.fandomValue', { name: s.topFandom.name, count: s.topFandom.count })}` : '',
      ].filter(Boolean),
    });
  }
  const highlights = [
    s.busiestMonth && s.finished.length > 1 ? `${t('year.busiest')}: ${t('year.busiestValue', { month: month(s.busiestMonth), count: s.busiestMonthCount })}` : '',
    s.rereads > 0 ? `${t('year.rereads')}: ${big(s.rereads)}` : '',
  ].filter(Boolean);
  if (highlights.length) sections.push({ title: t('year.sectionHighlights'), headline: null, goal: null, details: highlights });
  const stories = s.finished.map((r) => r.story).filter((story, i, all) => all.findIndex((x) => x.id === story.id) === i);
  return {
    year: s.year,
    fileName: `livami-${s.year}.png`,
    kicker: t('year.kicker', { year: s.year }),
    title: t('year.title', { year: s.year }),
    stories: t('year.stories', { count: s.finished.length }),
    split: t('year.split', { books: t('year.books', { count: s.books }), fics: t('year.fics', { count: s.fics }) }),
    sections,
    covers: stories.map((x) => coverSrc(x.cover_url)),
    titles: stories.map((x) => x.title),
    footer: t('year.footer'),
    shareText: shareMessage(s, t, language),
  };
}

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

// The card's own colours, the same in every theme: it is made to be posted, and should look like Livami wherever it
// lands. Plum night, a pink glow and a mint one (the icon's two dots).
const CARD = {
  ground: '#1E1328',
  ink: '#FFFFFF',
  soft: 'rgba(255,255,255,0.72)',
  faint: 'rgba(255,255,255,0.10)',
  pink: '#F2437B',
  mint: '#3FBF8F',
};

/** The card people screenshot or share as an image: centred, one section per kind of story. */
function YearCard({ summary: s }: { summary: YearSummary }) {
  const t = useT();
  const { language } = useLanguage();
  const { fonts } = useTheme();
  const month = (m: number) => t(`legal.month${m}` as MessageKey);
  const text = (size: number, color = CARD.ink, family = fonts.body) => ({ fontFamily: family, fontSize: size, color, textAlign: 'center' as const });
  const big = (n: number) => groupDigits(n, language);

  if (s.finished.length === 0 && !s.goal?.books && !s.goal?.fics) {
    return (
      <Card tone="mine">
        <T v="overline">{t('year.kicker', { year: s.year })}</T>
        <T v="moment">{t('year.title', { year: s.year })}</T>
        <T v="muted">{t('year.empty', { year: s.year })}</T>
      </Card>
    );
  }

  // Each story once, in the order it was first finished that year.
  const stories = s.finished.map((r) => r.story).filter((story, i, all) => all.findIndex((x) => x.id === story.id) === i);
  const books = stories.filter((x) => x.kind === 'book');
  const fics = stories.filter((x) => x.kind === 'fanfic');

  return (
    <View
      testID="year-card"
      style={{ backgroundColor: CARD.ground, borderRadius: 28, padding: space.xl, gap: space.l, overflow: 'hidden', alignItems: 'center' }}
    >
      {/* The two glows, behind everything. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: -90, right: -70, width: 260, height: 260, borderRadius: 130, backgroundColor: CARD.pink, opacity: 0.28 }} />
      <View pointerEvents="none" style={{ position: 'absolute', bottom: -110, left: -90, width: 280, height: 280, borderRadius: 140, backgroundColor: CARD.mint, opacity: 0.2 }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: CARD.mint }} />
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: CARD.pink, marginLeft: -4 }} />
        <Text style={[text(13, CARD.mint, fonts.bodyBold), { letterSpacing: 2.5, marginLeft: 4 }]}>{t('year.kicker', { year: s.year }).toUpperCase()}</Text>
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={[text(38, CARD.ink, fonts.moment), { lineHeight: 42 }]}>{t('year.title', { year: s.year })}</Text>
        <View style={{ width: 64, height: 2, borderRadius: 1, backgroundColor: CARD.pink, marginVertical: space.m }} />
        <Text style={[text(34, CARD.ink, fonts.display), { lineHeight: 40 }]}>{t('year.stories', { count: s.finished.length })}</Text>
        <Text style={text(16, CARD.pink, fonts.bodyBold)}>
          {t('year.split', { books: t('year.books', { count: s.books }), fics: t('year.fics', { count: s.fics }) })}
        </Text>
      </View>

      {s.books > 0 || s.goal?.books ? (
        <Section title={t('year.sectionBooks')}>
          <Text style={[text(28, CARD.ink, fonts.display)]}>{t('year.books', { count: s.books })}</Text>
          <Goal done={s.books} target={s.goal?.books ?? null} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, justifyContent: 'center' }}>
            {s.pages > 0 ? <Stat value={big(s.pages)} label={t('year.pages')} /> : null}
          </View>
          {s.longest ? <Line label={t('year.longest')} value={t('year.longestValue', { title: s.longest.title, pages: big(s.longest.page_count ?? 0) })} /> : null}
          <Covers stories={books} />
        </Section>
      ) : null}

      {s.fics > 0 || s.goal?.fics ? (
        <Section title={t('year.sectionFics')}>
          <Text style={[text(28, CARD.ink, fonts.display)]}>{t('year.fics', { count: s.fics })}</Text>
          <Goal done={s.fics} target={s.goal?.fics ?? null} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, justifyContent: 'center' }}>
            {s.chapters > 0 ? <Stat value={big(s.chapters)} label={t('year.chapters')} /> : null}
          </View>
          {s.topFandom ? <Line label={t('year.fandom')} value={t('year.fandomValue', { name: s.topFandom.name, count: s.topFandom.count })} /> : null}
          <Covers stories={fics} />
        </Section>
      ) : null}

      {(s.busiestMonth && s.finished.length > 1) || s.rereads > 0 || s.favourites.length > 0 ? (
        <Section title={t('year.sectionHighlights')}>
          {s.busiestMonth && s.finished.length > 1 ? (
            <Line label={t('year.busiest')} value={t('year.busiestValue', { month: month(s.busiestMonth), count: s.busiestMonthCount })} />
          ) : null}
          {s.rereads > 0 ? <Line label={t('year.rereads')} value={big(s.rereads)} /> : null}
          {s.favourites.length > 0 ? (
            <View style={{ gap: space.s, alignItems: 'center' }}>
              <Text style={[text(12, CARD.mint, fonts.bodyBold), { letterSpacing: 1.5 }]}>{t('year.loved').toUpperCase()} ♥</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, justifyContent: 'center' }}>
                {s.favourites.slice(0, 5).map((story, i) => (
                  <View key={story.id} style={{ transform: [{ rotate: `${i % 2 ? 3 : -3}deg` }] }}>
                    <CoverLink story={story} width={64} />
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </Section>
      ) : null}

      <Text style={[text(14, CARD.ink, fonts.bodyBold), { letterSpacing: 1 }]}>{t('year.footer')}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { fonts } = useTheme();
  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: space.s, borderTopWidth: 1, borderTopColor: CARD.faint, paddingTop: space.l }}>
      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, letterSpacing: 2.5, color: CARD.pink, textAlign: 'center' }}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

/** "18 of 24 · goal" with a bar, or "Goal reached!". Nothing without a goal. */
function Goal({ done, target }: { done: number; target: number | null }) {
  const t = useT();
  const { fonts } = useTheme();
  const p = goalProgress(done, target);
  if (!p || !target) return null;
  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 6 }} testID="year-goal">
      <View style={{ alignSelf: 'stretch', height: 10, borderRadius: 5, backgroundColor: CARD.faint, overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(p.share * 100)}%`, height: '100%', borderRadius: 5, backgroundColor: p.reached ? CARD.mint : CARD.pink }} />
      </View>
      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: p.reached ? CARD.mint : CARD.soft, textAlign: 'center' }}>
        {p.reached ? t('year.goalReached', { target }) : t('year.goalProgress', { done, target })}
      </Text>
    </View>
  );
}

function Covers({ stories }: { stories: YearSummary['finished'][number]['story'][] }) {
  if (!stories.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
      {stories.map((story) => (
        <CoverLink key={story.id} story={story} width={stories.length > 24 ? 34 : 44} />
      ))}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const { fonts } = useTheme();
  return (
    <View style={{ backgroundColor: CARD.faint, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 18, minWidth: 110, alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 26, color: CARD.ink }}>{value}</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 13, color: CARD.soft }}>{label}</Text>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const { fonts } = useTheme();
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1.5, color: CARD.mint, textAlign: 'center' }}>{label.toUpperCase()}</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 16, color: CARD.ink, textAlign: 'center' }}>{value}</Text>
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
