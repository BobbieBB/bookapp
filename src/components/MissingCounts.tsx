// Profile > Moderation: the books readers added without knowing the chapter count, for an admin to fill in by hand
// (docs/DECISIONS.md, "Books without a chapter count"). Saving one takes it off the list for every admin.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { BibliomanCredit } from '@/components/BibliomanCredit';
import { Button, Card, Chip, ErrorText, Field, T } from '@/components/ui';
import { useT } from '@/i18n';
import { booksWithoutCount, countSearchUrl, type BookWithoutCount } from '@/lib/missingCounts';
import { setBookChapterCount } from '@/lib/story';
import { useLookup } from '@/lib/useLookup';
import { space } from '@/theme';

const LABELS = { chapter: 'add.splitChapters', part: 'add.splitParts', act: 'add.splitActs' } as const;
type Label = keyof typeof LABELS;

function BookCard({ book, onSaved, onFailed }: { book: BookWithoutCount; onSaved: () => void; onFailed: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [label, setLabel] = useState<Label>('chapter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const n = Number(text);
    if (!Number.isInteger(n) || n < 1 || n > 5000) return setError(t('add.errorSections'));
    setBusy(true);
    setError('');
    try {
      await setBookChapterCount(book.story_id, n, label);
      onSaved();
    } catch {
      setError(t('moderation.failed'));
      setBusy(false);
      onFailed();
    }
  }

  return (
    <Card>
      <View testID={`missing-count-${book.story_id}`} style={{ gap: space.s }}>
        <T v="h2">{book.title}</T>
        <T v="muted">
          {[book.author_name, book.language?.toUpperCase(), book.publication_year, book.page_count ? t('add.pages', { count: book.page_count }) : null]
            .filter(Boolean)
            .join(' · ')}
        </T>
        <T v="label">{t('missingCount.waiting', { count: book.waiting })}</T>
        {book.source === 'biblioman' && book.source_id ? <BibliomanCredit id={book.source_id} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.l }}>
          <Button variant="link" title={t('missingCount.search')} onPress={() => void Linking.openURL(countSearchUrl(book))} />
          <Button variant="link" title={t('missingCount.open')} onPress={() => router.push(`/story/${book.story_id}`)} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {(Object.keys(LABELS) as Label[]).map((l) => (
            <Chip key={l} label={t(LABELS[l])} active={label === l} onPress={() => setLabel(l)} />
          ))}
        </View>
        <Field
          label={t('missingCount.field')}
          keyboardType="number-pad"
          value={text}
          onChangeText={(v) => {
            setText(v);
            setError('');
          }}
          error={error || undefined}
        />
        <Button title={t('missingCount.save')} accessibilityLabel={`${t('missingCount.save')}: ${book.title}`} loading={busy} onPress={save} />
      </View>
    </Card>
  );
}

/** Nothing at all while no reader is waiting; `onWaiting` hears whether any is. */
export function MissingCounts({ onWaiting }: { onWaiting: (waiting: boolean) => void }) {
  const t = useT();
  const [version, setVersion] = useState(0);
  // Saved here: gone from the list at once, not when the reload comes back.
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const { data, error, previous } = useLookup(`books-without-count-${version}`, booksWithoutCount);
  const books = (data ?? previous ?? []).filter((b) => !done.has(b.story_id));
  const waiting = books.length > 0;
  useEffect(() => onWaiting(waiting), [onWaiting, waiting]);
  if (error !== undefined && !books.length) return <ErrorText>{t('missingCount.error')}</ErrorText>;
  if (!books.length) return null;
  return (
    <>
      <T v="h2">{t('missingCount.title')}</T>
      <T v="muted">{t('missingCount.intro')}</T>
      {books.map((b) => (
        <BookCard
          key={b.story_id}
          book={b}
          onSaved={() => {
            setDone((before) => new Set(before).add(b.story_id));
            setVersion((v) => v + 1);
          }}
          onFailed={() => setVersion((v) => v + 1)}
        />
      ))}
    </>
  );
}
