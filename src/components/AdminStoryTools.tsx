// Moderator tools on a story page (docs/DECISIONS.md, "Moderator: hide or delete a book"), for admins only: who
// added it, how many read it and what was written about it; hide it (reversible), or delete it for good while nobody
// else reads it. Both ask again inline, not with Alert (it does nothing on web).
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { formatDay } from '@/components/TermsChangeNotice';
import { Button, Card, Chip, ErrorText, T } from '@/components/ui';
import { useLanguage, useT } from '@/i18n';
import { decideFicLock, deleteStory, setStoryHidden, storyFacts } from '@/lib/admin';
import { useLookup } from '@/lib/useLookup';
import { space } from '@/theme';

const LOCK_CHOICES = [
  [null, 'adminStory.lockReaders'],
  [true, 'adminStory.lockOn'],
  [false, 'adminStory.lockOff'],
] as const;

export function AdminStoryTools({
  storyId,
  hidden,
  lock,
  onChanged,
}: {
  storyId: string;
  hidden: boolean;
  /** Fics only: the moderator's decision about the AO3 lock, null while the readers' marks decide. */
  lock?: { decision: boolean | null };
  onChanged: () => void;
}) {
  const t = useT();
  const { language } = useLanguage();
  const facts = useLookup(storyId, () => storyFacts(storyId));
  const [asking, setAsking] = useState<'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The database checks again when deleting, so what was loaded with the page is enough here.
  const f = facts.data ?? facts.previous;

  const act = async (fn: () => Promise<void>, after: () => void) => {
    setBusy(true);
    setFailed(false);
    try {
      await fn();
      after();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="admin-story-tools">
    <Card>
      <View style={{ gap: space.s }}>
        <T v="overline">{t('adminStory.title')}</T>
        {f ? (
          <>
            <T v="body">
              {f.added_by_me
                ? t('adminStory.addedByMe', { day: formatDay(f.added_at.slice(0, 10), language) })
                : t('adminStory.addedBy', { name: f.added_by ?? t('adminStory.deletedAccount'), day: formatDay(f.added_at.slice(0, 10), language) })}
            </T>
            <T v="muted">{t('adminStory.counts', { readers: f.readers, comments: f.comments, reviews: f.reviews })}</T>
          </>
        ) : facts.error ? (
          <ErrorText>{t('adminStory.failed')}</ErrorText>
        ) : null}
        {failed ? <ErrorText>{t('adminStory.failed')}</ErrorText> : null}

        <Button
          variant="secondary"
          title={hidden ? t('adminStory.show') : t('adminStory.hide')}
          disabled={busy}
          onPress={() => void act(() => setStoryHidden(storyId, !hidden), onChanged)}
        />
        {hidden ? <T v="muted">{t('adminStory.hiddenNote')}</T> : null}

        {lock ? (
          <View style={{ gap: space.s }}>
            <T v="label">{t('adminStory.lock')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {LOCK_CHOICES.map(([decision, label]) => (
                <Chip
                  key={label}
                  label={t(label)}
                  active={lock.decision === decision}
                  onPress={() => (busy || lock.decision === decision ? undefined : void act(() => decideFicLock(storyId, decision), onChanged))}
                />
              ))}
            </View>
          </View>
        ) : null}

        {f && !f.can_delete ? (
          <T v="muted">{t('adminStory.cannotDelete')}</T>
        ) : asking === 'delete' ? (
          <View style={{ gap: space.s }}>
            <T v="muted">{t('adminStory.deleteExplain')}</T>
            <Button
              variant="secondary"
              title={t('adminStory.deleteConfirm')}
              disabled={busy || !f}
              onPress={() =>
                void act(
                  () => deleteStory(storyId),
                  () => (router.canGoBack() ? router.back() : router.replace('/')),
                )
              }
            />
            <Button variant="link" title={t('adminStory.cancel')} onPress={() => setAsking(null)} />
          </View>
        ) : (
          <Button
            variant="link"
            title={t('adminStory.delete')}
            disabled={!f}
            onPress={() => setAsking('delete')}
          />
        )}
      </View>
    </Card>
    </View>
  );
}
