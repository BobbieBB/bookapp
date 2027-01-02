// "Suggested: 22 chapters" (or "5 parts") under a chapter-count field (src/lib/chapterSuggestions.ts). Tapping one fills it;
// the reader still checks it against their own copy.
import { View } from 'react-native';

import { Chip, T } from '@/components/ui';
import { useT } from '@/i18n';
import { suggestChapterCounts, withBibliomanContents, type BookForSuggestions, type SuggestedLabel } from '@/lib/chapterSuggestions';
import { bibliomanContents } from '@/lib/sources';
import { useLookup } from '@/lib/useLookup';
import { space } from '@/theme';

const LABEL = { livami: 'chapters.fromLivami', biblioman: 'chapters.fromBiblioman', open_library: 'chapters.fromOpenLibrary' } as const;

type Props = { book: BookForSuggestions | null; onPick: (count: number, label: SuggestedLabel) => void };

export function ChapterSuggestions({ book, onPick }: Props) {
  const t = useT();
  const ready = book && book.title.trim().length >= 2 && book.author.trim().length >= 2;
  const key = ready ? `chapters:${book.olWork ?? ''}|${book.title.trim().toLowerCase()}|${book.author.trim().toLowerCase()}` : null;
  const found = useLookup(key, () => suggestChapterCounts(book!), 600);
  // Apart from the others: with Biblioman's request budget used up it can take 10 seconds, and theirs shouldn't wait.
  const asked = book?.bibliomanId ?? null;
  const contents = useLookup(asked && `contents:${asked}`, (signal) => bibliomanContents(asked!, signal));
  const suggestions = key ? withBibliomanContents(found.data ?? [], book?.biblioman ?? contents.data) : [];
  if (!suggestions.length) return null;
  return (
    <View style={{ gap: space.xs }}>
      <T v="muted">{t(suggestions.every((s) => s.label === 'part') ? 'chapters.suggestedParts' : 'chapters.suggested')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {suggestions.map((s) => (
          <Chip
            key={s.from}
            label={t(s.label === 'part' ? 'chapters.partsFromBiblioman' : LABEL[s.from], { count: s.count })}
            active={false}
            onPress={() => onPick(s.count, s.label)}
          />
        ))}
      </View>
      <T v="muted" style={{ fontSize: 13 }}>{t('chapters.check')}</T>
    </View>
  );
}
