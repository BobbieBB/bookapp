// The reading journal on a story page (docs/DECISIONS.md, "Reading journal"): the reader's own notes and quotes,
// chapter by chapter. Private: nobody else sees them. Delete asks again inline, not with Alert (it does nothing on web).
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Button, Card, Chip, ErrorText, Field, T } from '@/components/ui';
import { useT } from '@/i18n';
import {
  addJournalEntry,
  deleteJournalEntry,
  groupJournal,
  JOURNAL_MAX,
  listJournal,
  updateJournalEntry,
  type JournalDraft,
  type JournalEntry,
  type JournalKind,
} from '@/lib/journal';
import { OPTION, type SectionLabel } from '@/lib/sections';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

type Props = {
  storyId: string;
  label: SectionLabel;
  /** Chapters there are now (null: not known). */
  count: number | null;
  /** The last chapter the reader finished. */
  progress: number;
  finished: boolean;
};

/** The chapter a new entry is about: the one being read now; the whole story once it is finished. */
export function defaultSection({ count, progress, finished }: Pick<Props, 'count' | 'progress' | 'finished'>): number | null {
  if (finished) return null;
  const next = progress + 1;
  return count !== null && next > count ? count : next;
}

export function Journal(props: Props) {
  const { c } = useTheme();
  const t = useT();
  const [version, setVersion] = useState(0);
  const list = useLookup(`${props.storyId}:${version}`, () => listJournal(props.storyId));
  const entries = list.data ?? list.previous;
  const [adding, setAdding] = useState(false);
  const reload = () => setVersion((v) => v + 1);

  return (
    <View style={{ gap: space.s }} testID="journal">
      <T v="overline">{t('journal.title')}</T>
      <T v="muted">{entries && entries.length > 0 ? t('journal.private') : `${t('journal.empty')} ${t('journal.private')}`}</T>
      {list.error ? <ErrorText>{t('journal.loadFailed')}</ErrorText> : null}
      {adding ? (
        <EntryForm
          {...props}
          initial={{ kind: 'note', section: defaultSection(props), body: '', page: null }}
          onCancel={() => setAdding(false)}
          onSave={async (draft) => {
            await addJournalEntry(props.storyId, draft);
            setAdding(false);
            reload();
          }}
        />
      ) : (
        <Button title={t('journal.add')} variant="secondary" onPress={() => setAdding(true)} />
      )}
      {entries ? (
        groupJournal(entries).map((g) => (
          <View key={g.section ?? 'whole'} style={{ gap: space.s }}>
            <T v="label">{g.section === null ? t('journal.wholeStory') : t(OPTION[props.label], { n: g.section })}</T>
            {g.entries.map((e) => (
              <EntryCard key={e.id} entry={e} {...props} onChanged={reload} />
            ))}
          </View>
        ))
      ) : list.error ? null : (
        <ActivityIndicator color={c.signal} />
      )}
    </View>
  );
}

function EntryCard({ entry, onChanged, ...props }: Props & { entry: JournalEntry; onChanged: () => void }) {
  const { c, fonts } = useTheme();
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (editing) {
    return (
      <EntryForm
        {...props}
        initial={entry}
        onCancel={() => setEditing(false)}
        onSave={async (draft) => {
          await updateJournalEntry(entry.id, draft);
          setEditing(false);
          onChanged();
        }}
      />
    );
  }

  const remove = async () => {
    setBusy(true);
    setError(false);
    try {
      await deleteJournalEntry(entry.id);
      onChanged();
    } catch {
      setError(true);
      setBusy(false);
    }
  };

  const quote = entry.kind === 'quote';
  return (
    <Card>
      <View style={{ gap: space.xs }}>
        <Text
          style={{
            color: c.ink,
            fontFamily: quote ? fonts.moment : fonts.body,
            fontSize: quote ? 20 : 16,
            lineHeight: quote ? 27 : 23,
          }}
        >
          {quote ? `“${entry.body}”` : entry.body}
        </Text>
        {quote && entry.page ? <T v="muted">{entry.page}</T> : null}
        {error ? <ErrorText>{t('journal.saveFailed')}</ErrorText> : null}
        <View style={{ flexDirection: 'row', gap: space.m, flexWrap: 'wrap' }}>
          <QuietLink label={t('journal.edit')} a11y={t('journal.editLabel')} onPress={() => setEditing(true)} />
          {confirming ? (
            <>
              <QuietLink label={t('journal.deleteConfirm')} danger disabled={busy} onPress={remove} />
              <QuietLink label={t('journal.cancel')} disabled={busy} onPress={() => setConfirming(false)} />
            </>
          ) : (
            <QuietLink label={t('journal.delete')} onPress={() => setConfirming(true)} />
          )}
        </View>
      </View>
    </Card>
  );
}

function QuietLink({ label, a11y, onPress, danger, disabled }: { label: string; a11y?: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const { c, fonts } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text style={{ color: danger ? c.danger : c.inkSoft, fontFamily: fonts.bodyBold, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

function EntryForm({
  label,
  count,
  initial,
  onSave,
  onCancel,
}: Props & {
  initial: Pick<JournalEntry, 'kind' | 'section' | 'body' | 'page'>;
  onSave: (draft: JournalDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState<JournalKind>(initial.kind);
  const [section, setSection] = useState(initial.section === null ? '' : String(initial.section));
  const [body, setBody] = useState(initial.body);
  const [page, setPage] = useState(initial.page ?? '');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const n = section.trim() === '' ? null : Number(section);
  const sectionOk = n === null || (Number.isInteger(n) && n >= 1 && (count === null || n <= count));
  const tooLong = body.trim().length > JOURNAL_MAX;
  const ready = body.trim().length > 0 && !tooLong && sectionOk && page.trim().length <= 20;

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onSave({ kind, section: n, body, page: page.trim() || null });
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };

  return (
    <Card>
      <View style={{ gap: space.m }}>
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <Chip label={t('journal.note')} active={kind === 'note'} onPress={() => setKind('note')} />
          <Chip label={t('journal.quote')} active={kind === 'quote'} onPress={() => setKind('quote')} />
        </View>
        <Field
          label={kind === 'quote' ? t('journal.quoteLabel') : t('journal.noteLabel')}
          placeholder={kind === 'quote' ? t('journal.quotePlaceholder') : t('journal.notePlaceholder')}
          value={body}
          onChangeText={setBody}
          multiline
          error={tooLong ? t('journal.tooLong', { max: JOURNAL_MAX }) : undefined}
        />
        <View style={{ flexDirection: 'row', gap: space.s, flexWrap: 'wrap' }}>
          <View style={{ flexGrow: 1, flexBasis: 140 }}>
            <Field
              label={`${t('journal.sectionLabel')}: ${n === null ? t('journal.wholeStory') : t(OPTION[label], { n })}`}
              value={section}
              onChangeText={(v) => setSection(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              placeholder={t('journal.wholeStory')}
              onClear={section ? () => setSection('') : undefined}
            />
          </View>
          {kind === 'quote' ? (
            <View style={{ flexGrow: 1, flexBasis: 140 }}>
              <Field label={t('journal.page')} value={page} onChangeText={setPage} maxLength={20} />
            </View>
          ) : null}
        </View>
        {failed ? <ErrorText>{t('journal.saveFailed')}</ErrorText> : null}
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <View style={{ flex: 1 }}>
            <Button title={t('journal.cancel')} variant="secondary" onPress={onCancel} disabled={saving} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={t('journal.save')} onPress={save} disabled={!ready} loading={saving} />
          </View>
        </View>
      </View>
    </Card>
  );
}
