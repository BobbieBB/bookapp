// Read together (docs/DECISIONS.md, "Read together"): a reading group of up to 10 readers of one story, with its own
// chapter discussions behind the same spoiler wall. Friends are invited (they accept), anyone can join by the link.
import type { Room } from './discussions';
import { supabase } from './supabase';
import type { StoryKind } from './types';

export const GROUP_LIMIT = 10;

export type GroupPerson = { id: string; username: string; display_name: string | null };

export type GroupInfo = {
  id: string;
  relation: 'member' | 'invited' | 'link';
  size: number;
  story: { id: string; kind: StoryKind; title: string; author_name: string; cover_url: string | null; section_label: string | null; is_locked?: boolean };
  invited_by: { username: string; display_name: string | null } | null;
  members: GroupPerson[];
  invited: GroupPerson[];
};

export type MyGroup = { id: string; story_id: string; story_title: string; relation: 'member' | 'invited'; members: string[] };

export const GROUP_LINK_BASE = 'https://livami.app/g/';
export const groupLink = (token: string) => `${GROUP_LINK_BASE}${token}`;

// livami://join/<token>, livami.app/g/<token> or the web version's /join/<token>.
const GROUP_LINK = /^(?:livami:\/\/\/?join\/|https:\/\/(?:www\.)?livami\.app\/g\/|https:\/\/livami\.expo\.app\/join\/)([a-z0-9]{16})\/?(?:[?#].*)?$/i;

/** The app path for a group link, else null. */
export function joinPathFromUrl(url: string): `/join/${string}` | null {
  const m = GROUP_LINK.exec(url.trim());
  return m ? `/join/${m[1].toLowerCase()}` : null;
}

export async function startGroup(storyId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_reading_group', { p_story: storyId });
  if (error) throw error;
  return data as string;
}

export async function myGroups(storyId?: string): Promise<MyGroup[]> {
  const { data, error } = await supabase.rpc('my_reading_groups', { p_story: storyId ?? null });
  if (error) throw error;
  return (data ?? []) as MyGroup[];
}

export async function groupInfo(groupId: string, token?: string): Promise<GroupInfo> {
  const { data, error } = await supabase.rpc('group_info', { p_group: groupId, p_token: token ?? null });
  if (error) throw error;
  return data as GroupInfo;
}

export async function groupRooms(groupId: string): Promise<Room[]> {
  const { data, error } = await supabase.rpc('group_rooms', { p_group: groupId });
  if (error) throw error;
  return (data as Room[]).map((r) => ({ ...r, readers: Number(r.readers), comments: r.comments === null ? null : Number(r.comments) }));
}

export async function inviteToGroup(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('invite_to_group', { p_group: groupId, p_user: userId });
  if (error) throw error;
}

export async function answerGroupInvite(groupId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_group_invite', { p_group: groupId, p_accept: accept });
  if (error) throw error;
}

export async function groupToken(groupId: string): Promise<string> {
  const { data, error } = await supabase.rpc('group_invite_token', { p_group: groupId });
  if (error) throw error;
  return data as string;
}

/** The group a link belongs to, or null for an unknown link. */
export async function groupForToken(token: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('group_id_for_token', { p_token: token });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function joinByToken(token: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_group_by_token', { p_token: token });
  if (error) throw error;
  return data as string;
}

export async function leaveGroup(groupId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_group', { p_group: groupId });
  if (error) throw error;
}

/** The group's room for a chapter (or The Epilogue). */
export const groupRoomPath = (storyId: string, room: Pick<Room, 'kind' | 'section_number'>, groupId: string) =>
  `/room/${storyId}/${room.kind === 'epilogue' ? 'epilogue' : room.section_number}?group=${groupId}`;

/** How many comments the group's chat has (members only). */
export async function groupChatCount(groupId: string): Promise<number> {
  const { data, error } = await supabase.rpc('group_chat_count', { p_group: groupId });
  if (error) throw error;
  return Number(data ?? 0);
}

/** The group's chat: open to every member whatever chapter they're on. */
export const groupChatPath = (storyId: string, groupId: string) => `/room/${storyId}/club?group=${groupId}`;
