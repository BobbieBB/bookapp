// Readings on a story page (docs/DECISIONS.md, "Readings: dates and rereads"): when the reader started and finished
// it, each reread too. Private. Delete asks again inline, not with Alert (it does nothing on web).
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatDay } from '@/components/TermsChangeNotice';
import { Button, Card, Chip, ErrorText, Field, T } from '@/components/ui';
import { useLanguage, useT } from '@/i18n';
import { addReading, dayToField, deleteReading, listReadings, parseDay, today, updateReading, type Reading, type ReadingDates } from '@/lib/readings';
import { useLookup } from '@/lib/useLookup';
import { space, useTheme } from '@/theme';

/** Shown for a story in the library once it has a reading (it was finished at least once). */
export function Readings({ storyId, version }: { storyId: string; version: number }) {
  const t = useT();
  const [mine, setMine] = useState(0);
  const list = useLookup(`${storyId}:${version}:${mine}`, () => listReadings(storyId));
  const readings = list.data ?? list.previous;
  const [adding, setAdding] = useState(false);
  const reload = () => setMine((v) => v + 1);

  if (list.error && !readings) return <ErrorText>{t('readings.loadFailed')}</ErrorText>;
  if (!readings || readings.length === 0) return null;
  return (
    <View style={{ gap: space.s }} testID="readings">
      <T v="overline">{t('readings.title')}</T>
      {readings.map((r, i) => (
        <ReadingRow key={r.id} reading={r} index={i} onChanged={reload} />
      ))}
      {adding ? (
        <DatesForm
          initial={{ started_on: null, finished_on: today() }}
          onCancel={() => setAdding(false)}
          onSave={async (dates) => {
            await addReading(storyId, dates);
            setAdding(false);
            reload();
          }}
        />
      ) : (
        <Button title={t('readings.again')} variant="secondary" onPress={() => setAdding(true)} />
      )}
    </View>
  );
}

/** "3 – 14 December 2026", "Finished 14 December 2026", or that the date isn't known. */
export function readingLine(r: Pick<Reading, 'started_on' | 'finished_on'>, t: ReturnType<typeof useT>, language: 'en' | 'bg'): string {
  const day = (d: string) => formatDay(d, language);
  if (r.started_on && r.finished_on) return t('readings.range', { start: day(r.started_on), end: day(r.finished_on) });
  if (r.finished_on) return t('readings.finishedOn', { day: day(r.finished_on) });
  if (r.started_on) return `${t('readings.startedOn', { day: day(r.started_on) })} · ${t('readings.unknown')}`;
  return t('readings.unknown');
}

function ReadingRow({ reading, index, onChanged }: { reading: Reading; index: number; onChanged: () => void }) {
  const t = useT();
  const { language } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (editing) {
    return (
      <DatesForm
        initial={reading}
        onCancel={() => setEditing(false)}
        onSave={async (dates) => {
          await updateReading(reading.id, dates);
          setEditing(false);
          onChanged();
        }}
      />
    );
  }

  const remove = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await deleteReading(reading.id);
      onChanged();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={{ gap: space.xs }}>
        <T v="label">{index === 0 ? t('readings.first') : t('readings.reread', { n: index })}</T>
        <T v="body">{readingLine(reading, t, language)}</T>
        {!reading.finished_on ? <T v="muted">{t('readings.unknownHint')}</T> : null}
        {failed ? <ErrorText>{t('readings.failed')}</ErrorText> : null}
        <View style={{ flexDirection: 'row', gap: space.m, flexWrap: 'wrap' }}>
          <QuietLink label={t('readings.change')} onPress={() => setEditing(true)} />
          {confirming ? (
            <>
              <QuietLink label={t('readings.deleteConfirm')} danger disabled={busy} onPress={remove} />
              <QuietLink label={t('readings.cancel')} disabled={busy} onPress={() => setConfirming(false)} />
            </>
          ) : (
            <QuietLink label={t('readings.delete')} onPress={() => setConfirming(true)} />
          )}
        </View>
      </View>
    </Card>
  );
}

function QuietLink({ label, onPress, danger, disabled }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const { c, fonts } = useTheme();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: danger ? c.danger : c.inkSoft, fontFamily: fonts.bodyBold, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

function DatesForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: ReadingDates;
  onSave: (dates: ReadingDates) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const [started, setStarted] = useState(dayToField(initial.started_on));
  const [finished, setFinished] = useState(dayToField(initial.finished_on));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const s = parseDay(started);
  const f = parseDay(finished);
  const order = !!s && !!f && s > f;
  // Not while a day is still being typed: only once it has its year.
  const bad = (text: string, day: string | null | '') => day === null && /\d{4}/.test(text);
  const ready = s !== null && f !== null && !order;

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onSave({ started_on: s || null, finished_on: f || null });
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };

  const todayField = dayToField(today());
  return (
    <Card>
      <View style={{ gap: space.m }}>
        <Field
          label={t('readings.started')}
          value={started}
          onChangeText={setStarted}
          placeholder={t('readings.dayPlaceholder')}
          keyboardType="numbers-and-punctuation"
          onClear={() => setStarted('')}
        />
        <Field
          label={t('readings.finished')}
          value={finished}
          onChangeText={setFinished}
          placeholder={t('readings.dayPlaceholder')}
          keyboardType="numbers-and-punctuation"
          onClear={() => setFinished('')}
        />
        <View style={{ flexDirection: 'row' }}>
          <Chip label={t('readings.today')} active={finished === todayField} onPress={() => setFinished(todayField)} />
        </View>
        {bad(started, s) || bad(finished, f) ? <ErrorText>{t('readings.badDay')}</ErrorText> : order ? <ErrorText>{t('readings.order')}</ErrorText> : null}
        {failed ? <ErrorText>{t('readings.failed')}</ErrorText> : null}
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <View style={{ flex: 1 }}>
            <Button title={t('readings.cancel')} variant="secondary" onPress={onCancel} disabled={saving} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={t('readings.save')} onPress={save} disabled={!ready} loading={saving} />
          </View>
        </View>
      </View>
    </Card>
  );
}
