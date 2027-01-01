// Friends (docs/DECISIONS.md, "Friends"): mutual, by request or invite link. A friend sees only what the reader
// shares (books on, fics off, goals on by default), through friend_profile(); the library itself stays private.
import { supabase } from './supabase';
import type { LibraryEntry, StoryKind } from './types';

export type Relation = 'none' | 'sent' | 'received' | 'friends';

export type Reader = { id: string; username: string; display_name: string | null; relation: Relation };

export type Sharing = { books: boolean; fics: boolean; goals: boolean };

export type FriendStory = { id: string; kind: StoryKind; title: string; author_name: string; cover_url: string | null };

export type FriendProfile = {
  id: string;
  username: string;
  display_name: string | null;
  shares: Sharing;
  /** Reading or on hold, in the same shape as a library entry so StoryRow shows it. */
  reading: LibraryEntry[];
  finished: { story: FriendStory; finished_on: string | null; rating: number | null }[];
  goals: { year: number; books_goal: number | null; fics_goal: number | null; books_done: number | null; fics_done: number | null } | null;
};

export const INVITE_BASE = 'https://livami.app/f/';
export const inviteUrl = (token: string) => `${INVITE_BASE}${token}`;

// livami://invite/<token>, livami.app/f/<token> or the web version's /invite/<token>.
const INVITE_LINK = /^(?:livami:\/\/\/?invite\/|https:\/\/(?:www\.)?livami\.app\/f\/|https:\/\/livami\.expo\.app\/invite\/)([a-z0-9]{16})\/?(?:[?#].*)?$/i;

/** The app path for an invite link, else null. */
export function invitePathFromUrl(url: string): `/invite/${string}` | null {
  const m = INVITE_LINK.exec(url.trim());
  return m ? `/invite/${m[1].toLowerCase()}` : null;
}

/** The name to show: the display name, else the username. */
export const readerName = (r: { username: string; display_name: string | null }) => r.display_name?.trim() || r.username;

export async function myFriends(): Promise<(Reader & { since: string })[]> {
  const { data, error } = await supabase.rpc('my_friends');
  if (error) throw error;
  return (data ?? []) as (Reader & { since: string })[];
}

/** How many requests wait for my answer (for the badge on the profile). */
export async function openRequests(): Promise<number> {
  return (await myFriends()).filter((f) => f.relation === 'received').length;
}

export async function searchReaders(query: string): Promise<Reader[]> {
  if (query.trim().length < 2) return [];
  const { data, error } = await supabase.rpc('search_readers', { p_query: query.trim() });
  if (error) throw error;
  return (data ?? []) as Reader[];
}

export async function sendRequest(userId: string): Promise<Relation> {
  const { data, error } = await supabase.rpc('send_friend_request', { p_user: userId });
  if (error) throw error;
  return data as Relation;
}

export async function answerRequest(userId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_friend_request', { p_user: userId, p_accept: accept });
  if (error) throw error;
}

/** Unfriend, or take back a request I sent. */
export async function removeFriend(userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_friend', { p_user: userId });
  if (error) throw error;
}

export async function mySharing(): Promise<Sharing> {
  const { data, error } = await supabase.rpc('my_friend_sharing');
  if (error) throw error;
  return (data as Sharing[])[0] ?? { books: true, fics: false, goals: true };
}

export async function saveSharing(sharing: Sharing): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('friend_sharing')
    .upsert({ user_id: auth.user?.id, ...sharing }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function myInviteToken(): Promise<string> {
  const { data, error } = await supabase.rpc('my_invite_token');
  if (error) throw error;
  return data as string;
}

export async function resetInviteToken(): Promise<string> {
  const { data, error } = await supabase.rpc('reset_invite_token');
  if (error) throw error;
  return data as string;
}

export type InviteInfo = Reader & { own: boolean };

/** Who sent an invite link; null for an unknown or revoked link. */
export async function inviteInfo(token: string): Promise<InviteInfo | null> {
  const { data, error } = await supabase.rpc('invite_info', { p_token: token });
  if (error) throw error;
  return ((data ?? []) as InviteInfo[])[0] ?? null;
}

/** Accept an invite link: friends at once. Returns the inviter's id. */
export async function acceptInvite(token: string): Promise<string> {
  const { data, error } = await supabase.rpc('accept_invite', { p_token: token });
  if (error) throw error;
  return data as string;
}

export async function friendProfile(userId: string): Promise<FriendProfile> {
  const { data, error } = await supabase.rpc('friend_profile', { p_user: userId });
  if (error) throw error;
  return data as FriendProfile;
}
