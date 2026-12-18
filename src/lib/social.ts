import { Permission, Query, Role } from 'appwrite';
import type { UserProfile } from './types';

export type ProfileRecord = { $id: string; username: string; displayName: string };
export type FollowRecord = { senderId: string; recipientId: string };
export type Connections = { followers: UserProfile[]; following: UserProfile[] };

export function mapProfile(row: ProfileRecord): UserProfile {
  return { id: row.$id, userId: row.$id, username: row.username, displayName: row.displayName };
}

export function peopleQueries(search: string, viewerId: string) {
  const name = search.trim().slice(0, 100);
  const username = name.replace(/^@+/, '').toLowerCase();
  const queries = [Query.notEqual('$id', viewerId), Query.orderAsc('username'), Query.limit(24)];
  if (username) {
    const handle = Query.startsWith('username', username);
    queries.push(name.startsWith('@') ? handle : Query.or([handle, Query.startsWith('displayName', name)]));
  }
  return queries;
}

// One live notification per directed pair. Reading it never ends the follow.
export async function followId(senderId: string, recipientId: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([senderId, recipientId]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'f_' + Array.from(hash.slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join('');
}

export async function recipeNotificationId(mealId: string, recipientId: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([mealId, recipientId]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'r_' + Array.from(hash.slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join('');
}

export function followNotification(sender: ProfileRecord, recipientId: string) {
  return {
    type: 'follow' as const, senderId: sender.$id, senderName: sender.displayName || sender.username,
    recipientId, circleId: '', circleName: '', read: false
  };
}

export function followPermissions(senderId: string, recipientId: string) {
  return [
    Permission.read(Role.user(senderId)), Permission.read(Role.user(recipientId))
  ];
}

export async function loadConnections(
  viewerId: string,
  listFollows: (queries: string[]) => Promise<FollowRecord[]>,
  listProfiles: (queries: string[]) => Promise<ProfileRecord[]>
): Promise<Connections> {
  const by = (field: keyof FollowRecord) => listFollows([
    Query.equal('type', 'follow'), Query.equal(field, viewerId), Query.orderDesc('$createdAt')
  ]);
  const [incoming, outgoing] = await Promise.all([by('recipientId'), by('senderId')]);
  const followers = incoming.map((row) => row.senderId);
  const following = outgoing.map((row) => row.recipientId);
  const ids = [...new Set([...followers, ...following])];
  const profiles = new Map<string, UserProfile>();
  for (let i = 0; i < ids.length; i += 25) {
    const rows = await listProfiles([Query.equal('$id', ids.slice(i, i + 25)), Query.limit(25)]);
    for (const row of rows) profiles.set(row.$id, mapProfile(row));
  }
  const resolve = (keys: string[]) => keys.flatMap((id) => profiles.get(id) ?? []);
  return { followers: resolve(followers), following: resolve(following) };
}
