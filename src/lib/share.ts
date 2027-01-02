// "Share" a book or fic with a friend (PO, 16 Nov 2026; Trello "Сподели книга/фикшън с приятел").
// One story, never the library, and never how far you've read: the message has the title and a link to
// livami.app/s/<id>, which opens the story in Livami when it is installed.
import { Platform, Share } from 'react-native';

import type { Translate } from './library';
import { STATUS_KEY, type LibraryStatus, type StoryKind } from './types';

export const SHARE_BASE = 'https://livami.app/s/';

export const shareUrl = (storyId: string) => `${SHARE_BASE}${storyId}`;

// The web version's own page counts too (livami.expo.app/story/<id>, where livami.app/s/<id> sends iPhone readers):
// a friend who signs up there comes back to the story afterwards.
const STORY_LINK = /^(?:livami:\/\/\/?story\/|https:\/\/(?:www\.)?livami\.app\/s\/|https:\/\/livami\.expo\.app\/story\/)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?(?:[?#].*)?$/i;

/** The app path for a shared story link (livami://story/<id>, livami.app/s/<id> or the web version's page), else null. */
export function storyPathFromUrl(url: string): `/story/${string}` | null {
  const m = STORY_LINK.exec(url.trim());
  return m ? `/story/${m[1].toLowerCase()}` : null;
}

/** The message for the phone's share sheet: title and link only, no progress (no spoilers). */
// "Come and talk about … with me", not "I'm reading …": the button is on every story page, including stories
// you haven't started, finished or put down, and the line is true for all of them (and needs no gender in Bulgarian).
export function shareMessage(story: { id: string; title: string }, t: Translate): string {
  return t('story.shareMessage', { title: story.title, url: shareUrl(story.id) });
}

/**
 * Opens the phone's share sheet. A dismissed sheet is not an error. On a computer's browser, which often has no
 * share sheet, the text is copied instead: 'copied' tells the screen to say so.
 */
export async function shareText(message: string): Promise<'shared' | 'copied'> {
  if (Platform.OS === 'web') {
    const nav = globalThis.navigator as Navigator | undefined;
    if (nav?.share) {
      try {
        await nav.share({ text: message });
      } catch (e) {
        if ((e as Error)?.name !== 'AbortError') throw e; // closing the sheet is fine
      }
      return 'shared';
    }
    await nav!.clipboard.writeText(message);
    return 'copied';
  }
  await Share.share({ message });
  return 'shared';
}

export function shareStory(story: { id: string; title: string }, t: Translate) {
  return shareText(shareMessage(story, t));
}

/** The longest list put in one message: beyond this, messengers start to cut it. */
export const LIST_SHARE_MAX = 100;

/** Locked fics stay out of a shared list: their title is not for people off AO3, and the link would open for nobody. */
export const shareable = <S extends { id: string; is_locked?: boolean }>(stories: S[]): S[] => stories.filter((s) => !s.is_locked);

type ListStory = { id: string; kind: StoryKind; title: string; author_name: string; source_url: string | null };

/**
 * A list from the library as plain text (PO, 27 Nov 2026): what the reader sees, in that order. Each story has its
 * Livami link, so a friend with Livami can add it; a fic also has its AO3 link. Never progress or ratings
 * (spoilers, and private): only the list's name says which shelf it is.
 */
export function listMessage(
  stories: ListStory[],
  { kind, filter }: { kind: StoryKind; filter: LibraryStatus | 'all' },
  t: Translate,
): string {
  const head = t(kind === 'book' ? 'library.shareHeadBooks' : 'library.shareHeadFics');
  const lines = [filter === 'all' ? `${head}:` : `${head} (${t(STATUS_KEY[filter])}):`, ''];
  for (const s of stories.slice(0, LIST_SHARE_MAX)) {
    lines.push(`• ${s.title} — ${s.author_name}`);
    if (s.kind === 'fanfic' && s.source_url && /^https:\/\/(www\.)?archiveofourown\.org\//i.test(s.source_url)) {
      lines.push(`  AO3: ${s.source_url}`);
    }
    lines.push(`  Livami: ${shareUrl(s.id)}`);
  }
  if (stories.length > LIST_SHARE_MAX) {
    lines.push('', t('library.shareMore', { n: stories.length - LIST_SHARE_MAX }));
  }
  return lines.join('\n');
}
