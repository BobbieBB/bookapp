import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { T } from '@/components/ui';
import { useLanguage, useT } from '@/i18n';
import { isStoryNotice, isSystemNotice, roomPath, type Notification } from '@/lib/notifications';
import { relativeTime } from '@/lib/relativeTime';
import { radius, space, useTheme } from '@/theme';

/** One reply / mention / reaction: who, where, when. Never the comment text. Account notices have no room. */
export function NotificationRow({ n }: { n: Notification }) {
  if (isSystemNotice(n)) return <SystemNotice n={n} />;
  if (isStoryNotice(n)) return <StoryNotice n={n} />;
  return <SocialNotification n={n} />;
}

/**
 * "[Fic] is complete. The Epilogue is open." (docs/DECISIONS.md, Finishing a WIP fic): names no one and opens
 * the fic page, where the reader catches up; The Epilogue itself still opens only once they finish it.
 */
function StoryNotice({ n }: { n: Notification }) {
  const t = useT();
  const { language } = useLanguage();
  const { c, card } = useTheme();
  // An invite to read together names who invited you and opens the group (docs/DECISIONS.md, "Read together").
  const invite = n.type === 'group_invite';
  const title = n.story_title ?? '';
  // Chapter counts (docs/DECISIONS.md, "Chapter-count notices"): to an admin, a book waiting; to readers, the count is in.
  const what = invite
    ? t('notifications.group_invite', { name: n.actor_username ?? t('account.deletedReader'), title })
    : n.type === 'count_missing'
      ? t('notifications.count_missing', { title })
      : n.type === 'count_added'
        ? t('notifications.count_added', { title })
        : t('notifications.story_completed', { title });
  const unread = n.read_at === null;
  return (
    <Pressable
      testID={`notification-${n.id}`}
      accessibilityRole="link"
      accessibilityLabel={unread ? `${what}. ${t('notifications.unread')}` : what}
      onPress={() =>
        invite && n.group_id
          ? router.push(`/group/${n.group_id}` as never)
          : n.type === 'count_missing'
            ? router.push('/moderation' as never)
            : n.story_id
            ? router.push(`/story/${n.story_id}` as never)
            : undefined
      }
      style={[card, { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m }]}
    >
      <View style={{ flex: 1, gap: space.xs }}>
        <T v="label">{what}</T>
        <T v="muted">{relativeTime(n.created_at, language)}</T>
      </View>
      {unread ? <View accessibilityElementsHidden style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.signal }} /> : null}
    </Pressable>
  );
}

function SocialNotification({ n }: { n: Notification }) {
  const t = useT();
  const { language } = useLanguage();
  const { c, card } = useTheme();
  // No actor once they deleted their account.
  const name = n.actor_username ?? t('account.deletedReader');
  const what = t(`notifications.${n.type as 'reply' | 'mention' | 'reaction' | 'group_comment'}`, { name });
  const room = n.room_kind === 'club' ? t('together.chatTitle') : n.room_kind === 'epilogue' ? t('room.epilogue') : t('room.chapter', { n: n.section_number ?? 0 });
  const unread = n.read_at === null;
  const path = roomPath(n);

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={unread ? `${what}. ${t('notifications.unread')}` : what}
      disabled={path === null}
      onPress={() => (path ? router.push(path as never) : undefined)}
      style={[card, { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m }]}
    >
      <View style={{ flex: 1, gap: space.xs }}>
        <T v="label">{what}</T>
        <T v="muted" numberOfLines={1}>
          {t('notifications.where', { story: n.story_title ?? '', room })}
        </T>
        <T v="muted">{relativeTime(n.created_at, language)}</T>
      </View>
      {unread ? <View accessibilityElementsHidden style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.signal }} /> : null}
    </Pressable>
  );
}

/**
 * A system notice: a moderation decision (EU DSA arts. 16(5) and 17: your comment or review was hidden
 * and why, or what was decided on your report) or a change to your account (suspended with the admin's
 * reason, or active again; docs/DECISIONS.md, Suspending a reader). Never names the other reader or the
 * admin; leads nowhere (the content is gone, an account has no room).
 */
function SystemNotice({ n }: { n: Notification }) {
  const t = useT();
  const { language } = useLanguage();
  const { c, card } = useTheme();
  const story = n.story_title ?? '';
  let what: string;
  const details: string[] = [];
  if (n.type === 'content_hidden') {
    const reason = t(`notifications.hiddenReason.${n.reason ?? 'other'}`);
    what = t(n.content_kind === 'review' ? 'notifications.reviewHidden' : 'notifications.commentHidden', { story, reason });
  } else if (n.type === 'report_resolved') {
    const item = t(`notifications.reported.${n.content_kind ?? 'reader'}`);
    const decision = t(n.outcome === 'actioned' ? 'notifications.decisionHidden' : 'notifications.decisionKept');
    what = n.story_title
      ? t('notifications.reportResolved', { item, story, decision })
      : t('notifications.reportResolvedNoStory', { item, decision });
  } else if (n.type === 'account_suspended') {
    what = t('notifications.account_suspended');
    if (n.suspension_reason) details.push(t('notifications.reason', { reason: n.suspension_reason }));
    details.push(t('notifications.suspendedBody'));
  } else {
    what = t('notifications.account_restored');
    details.push(t('notifications.restoredBody'));
  }
  const room = n.room_kind === 'club' ? t('together.chatTitle') : n.room_kind === 'epilogue' ? t('room.epilogue') : n.room_kind ? t('room.chapter', { n: n.section_number ?? 0 }) : null;
  const unread = n.read_at === null;
  return (
    <View
      testID={`notification-${n.id}`}
      accessible
      accessibilityLabel={unread ? `${what}. ${t('notifications.unread')}` : what}
      style={[card, { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m }]}
    >
      <View style={{ flex: 1, gap: space.xs }}>
        <T v="label">{what}</T>
        {details.map((d) => (
          <T key={d} v={d === details[details.length - 1] ? 'muted' : 'body'}>
            {d}
          </T>
        ))}
        {room ? <T v="muted">{room}</T> : null}
        <T v="muted">{relativeTime(n.created_at, language)}</T>
      </View>
      {unread ? <View accessibilityElementsHidden style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.signal }} /> : null}
    </View>
  );
}
