import * as Appwrite from 'appwrite';
import type { Models } from 'appwrite';
import { mealAccess, mealPermissions as sharingPermissions } from '$lib/meal-access';
import { followId, followNotification, loadConnections, mapProfile, peopleQueries, recipeNotificationId, type Connections } from '$lib/social';
import type { AppNotification, Circle, CircleMember, Meal, Rating, UserProfile } from '$lib/types';
import { mealSaveStreamType, type MealSaveEvent, type MealSavePhase } from '$lib/types';

const { Account, Client, ID, Query, Storage, TablesDB, Teams } = Appwrite;

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined;
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined;
const databaseId = import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined;
const mealsTableId = import.meta.env.VITE_APPWRITE_MEALS_TABLE_ID as string | undefined;
const ratingsTableId = import.meta.env.VITE_APPWRITE_RATINGS_TABLE_ID as string | undefined;
const circlesTableId = import.meta.env.VITE_APPWRITE_CIRCLES_TABLE_ID as string | undefined;
const profilesTableId = import.meta.env.VITE_APPWRITE_PROFILES_TABLE_ID as string | undefined;
const notificationsTableId = import.meta.env.VITE_APPWRITE_NOTIFICATIONS_TABLE_ID as string | undefined;
const bucketId = import.meta.env.VITE_APPWRITE_STORAGE_BUCKET_ID as string | undefined;

export const appEnvironment =
  (import.meta.env.VITE_APP_ENV as string | undefined) ?? import.meta.env.MODE;

/** Auth can be used as soon as the endpoint and project are configured. */
export const appwriteConfigured = Boolean(endpoint && projectId);
/** Data calls are enabled once the TablesDB schema is configured too. */
export const dataConfigured = Boolean(endpoint && projectId && databaseId && mealsTableId && ratingsTableId);
export const circlesConfigured = Boolean(endpoint && projectId && databaseId && circlesTableId);
export const profilesConfigured = Boolean(endpoint && projectId && databaseId && profilesTableId);
export const notificationsConfigured = Boolean(endpoint && projectId && databaseId && notificationsTableId);

const client = new Client();
if (endpoint && projectId) client.setEndpoint(endpoint).setProject(projectId);

export const account = new Account(client);
const tablesDB = new TablesDB(client);
const storage = new Storage(client);
const teams = new Teams(client);
const usePrivateServerData = appEnvironment === 'production';

async function readMealSave<T>(body: ReadableStream<Uint8Array>, onPhase: (phase: MealSavePhase) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const event = JSON.parse(line) as MealSaveEvent<T>;
        if (event.type === 'saving-meal') onPhase(event.type);
        else if (event.type === 'result') return event.result;
        else if (event.type === 'error') throw new Error(event.error);
      }
    }
    throw new Error('The recipe save request ended before a result was received.');
  } finally {
    reader.releaseLock();
  }
}

async function privateData<T>(
  operation: string,
  args: Record<string, unknown> = {},
  file?: File,
  onPhase?: (phase: MealSavePhase) => void
) {
  const session = await account.createJWT();
  const headers = new Headers({ Authorization: `Bearer ${session.jwt}` });
  let body: BodyInit;
  if (file) {
    if (onPhase) headers.set('Accept', mealSaveStreamType);
    const form = new FormData();
    form.set('payload', JSON.stringify({ operation, args }));
    form.set('file', file, file.name || 'upload');
    body = form;
  } else {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify({ operation, args });
  }
  const response = await fetch('/api/private-data', { method: 'POST', headers, body });
  if (onPhase && response.ok && response.body
    && response.headers.get('Content-Type')?.startsWith(mealSaveStreamType)) {
    return readMealSave<T>(response.body, onPhase);
  }
  const payload = await response.json().catch(() => ({})) as { result?: T; error?: string };
  if (!response.ok) {
    throw Object.assign(new Error(payload.error || `Private Appwrite request failed (${response.status}).`), {
      status: response.status
    });
  }
  return payload.result as T;
}

function groupPermissions(ownerId: string, groupTeamId: string) {
  return [
    Appwrite.Permission.read(Appwrite.Role.user(ownerId)),
    Appwrite.Permission.update(Appwrite.Role.user(ownerId)),
    Appwrite.Permission.delete(Appwrite.Role.user(ownerId)),
    Appwrite.Permission.read(Appwrite.Role.team(groupTeamId))
  ];
}

type MealRow = Models.Row & {
  name: string;
  date: string;
  recipe?: string;
  note: string;
  circle: string;
  imageId?: string;
  addedBy: string;
  ownerId: string;
  dietaryTags?: string[];
};

type RatingRow = Models.Row & {
  mealId: string;
  value: number;
  valueHalf?: number;
  name: string;
  initials: string;
  color: string;
  ownerId: string;
  review?: string;
};

type CircleRow = Models.Row & {
  name: string;
  color: string;
  ownerId: string;
  memberIds?: string[];
};

type ProfileRow = Models.Row & {
  userId: string;
  username: string;
  displayName: string;
  changelogVersion?: string;
};

type NotificationRow = Models.Row & {
  recipientId: string;
  type: AppNotification['type'];
  senderId: string;
  senderName: string;
  circleId: string;
  circleName: string;
  membershipId?: string;
  mealId?: string;
  read: boolean;
};

export async function getCurrentUser() {
  if (!appwriteConfigured) return null;
  try {
    return await account.get();
  } catch {
    return null;
  }
}

function normalizeUsername(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function usernameFromIdentity(name: string, email: string, userId: string) {
  return normalizeUsername(email.split('@')[0] || name.split(/\s+/)[0] || `user-${userId.slice(-6)}`)
    || `user-${userId.slice(-6)}`;
}

function profilePermissions(userId: string) {
  return [
    Appwrite.Permission.read(Appwrite.Role.users()),
    Appwrite.Permission.update(Appwrite.Role.user(userId)),
    Appwrite.Permission.delete(Appwrite.Role.user(userId))
  ];
}

export async function ensureAppwriteProfile(userId: string, displayName: string, requestedUsername?: string, email = '') {
  if (!profilesConfigured || !databaseId || !profilesTableId) {
    if (import.meta.env.DEV) console.warn('Profile setup is missing an Appwrite profile table configuration.');
    return null;
  }
  if (usePrivateServerData) {
    try {
      const row = await privateData<ProfileRow>('ensure-profile', { displayName, requestedUsername, email });
      return mapProfile(row);
    } catch (error) {
      console.error('Unable to create the signed-in user profile row.', error);
      throw error;
    }
  }
  const fallback = usernameFromIdentity(displayName, email, userId);
  const requested = normalizeUsername(requestedUsername ?? '');
  try {
    const existing = await tablesDB.getRow<ProfileRow>({ databaseId, tableId: profilesTableId, rowId: userId });
    if (!requested || requested === existing.username) return mapProfile(existing);
    const conflict = await tablesDB.listRows<ProfileRow>({
      databaseId,
      tableId: profilesTableId,
      queries: [Query.equal('username', requested), Query.limit(1)]
    });
    if (conflict.rows.some((row) => row.$id !== userId)) return mapProfile(existing);
    return mapProfile(await tablesDB.updateRow<ProfileRow>({
      databaseId,
      tableId: profilesTableId,
      rowId: userId,
      data: { username: requested, displayName },
      permissions: profilePermissions(userId)
    }));
  } catch {
    let username = requested || fallback;
    const existing = await tablesDB.listRows<ProfileRow>({
      databaseId,
      tableId: profilesTableId,
      queries: [Query.equal('username', username), Query.limit(1)]
    }).catch(() => ({ rows: [] as ProfileRow[] }));
    if (existing.rows.length) username = `${username}-${userId.slice(-4)}`;
    try {
      return mapProfile(await tablesDB.createRow<ProfileRow>({
        databaseId,
        tableId: profilesTableId,
        rowId: userId,
        data: { userId, username, displayName },
        permissions: profilePermissions(userId)
      }));
    } catch (error) {
      console.error('Unable to create the signed-in user profile row.', error);
      throw error;
    }
  }
}

export async function getChangelogVersion(userId: string): Promise<string | null> {
  if (!profilesConfigured || !databaseId || !profilesTableId) return null;
  if (usePrivateServerData) return privateData<string | null>('get-changelog-version');
  try {
    const row = await tablesDB.getRow<ProfileRow>({ databaseId, tableId: profilesTableId, rowId: userId });
    return row.changelogVersion ?? null;
  } catch {
    return null;
  }
}

export async function setChangelogVersion(userId: string, version: string): Promise<boolean> {
  if (!profilesConfigured || !databaseId || !profilesTableId) return false;
  if (usePrivateServerData) {
    await privateData<null>('set-changelog-version', { version });
    return true;
  }
  try {
    await tablesDB.updateRow<ProfileRow>({
      databaseId, tableId: profilesTableId, rowId: userId,
      data: { changelogVersion: version },
      permissions: profilePermissions(userId)
    });
    return true;
  } catch {
    return false;
  }
}

export async function findAppwriteProfile(username: string) {
  if (!profilesConfigured || !databaseId || !profilesTableId) return null;
  const normalized = normalizeUsername(username);
  if (!normalized) return null;
  if (usePrivateServerData) {
    const row = await privateData<ProfileRow | null>('find-profile', { username: normalized });
    return row ? mapProfile(row) : null;
  }
  const response = await tablesDB.listRows<ProfileRow>({
    databaseId,
    tableId: profilesTableId,
    queries: [Query.equal('username', normalized), Query.limit(1)]
  });
  return response.rows[0] ? mapProfile(response.rows[0]) : null;
}

export async function searchAppwriteProfiles(username: string, limit = 8) {
  if (!profilesConfigured || !databaseId || !profilesTableId) return [];
  const normalized = normalizeUsername(username);
  if (!normalized) return [];
  if (usePrivateServerData) {
    const rows = await privateData<ProfileRow[]>('search-profiles', { username: normalized, limit });
    return rows.map(mapProfile).sort((a, b) => a.username.localeCompare(b.username));
  }
  try {
    const response = await tablesDB.listRows<ProfileRow>({
      databaseId,
      tableId: profilesTableId,
      queries: [Query.startsWith('username', normalized), Query.limit(limit)]
    });
    return response.rows.map(mapProfile).sort((a, b) => a.username.localeCompare(b.username));
  } catch (prefixError) {
    // A prefix index may not exist on older profile tables. Fall back to a
    // bounded authenticated profile listing and filter locally so suggestions
    // keep working while the table is being migrated.
    let response;
    try {
      response = await tablesDB.listRows<ProfileRow>({
        databaseId,
        tableId: profilesTableId,
        queries: [Query.limit(100)]
      });
    } catch (listError) {
      console.error('Unable to list user profiles for invite suggestions.', { prefixError, listError });
      throw listError;
    }
    return response.rows
      .filter((row) => row.username.toLowerCase().startsWith(normalized))
      .map(mapProfile)
      .sort((a, b) => a.username.localeCompare(b.username))
      .slice(0, limit);
  }
}

export async function discoverPeople(viewerId: string, search: string) {
  if (usePrivateServerData) return privateData<UserProfile[]>('discover-people', { search });
  if (!databaseId || !profilesTableId) throw new Error('Profiles are not configured.');
  const { rows } = await tablesDB.listRows<ProfileRow>({
    databaseId, tableId: profilesTableId, queries: peopleQueries(search, viewerId)
  });
  return rows.map(mapProfile);
}

export async function getProfile(targetId: string) {
  if (usePrivateServerData) return privateData<UserProfile>('get-profile', { targetId });
  if (!databaseId || !profilesTableId) throw new Error('Profiles are not configured.');
  return mapProfile(await tablesDB.getRow<ProfileRow>({ databaseId, tableId: profilesTableId, rowId: targetId }));
}

export async function listConnections(viewerId: string) {
  if (usePrivateServerData) return privateData<Connections>('list-connections');
  if (!databaseId || !profilesTableId || !notificationsTableId) throw new Error('Profiles are not configured.');
  return loadConnections(viewerId, async (queries) => {
    const result: NotificationRow[] = [];
    while (true) {
      const { rows } = await tablesDB.listRows<NotificationRow>({
        databaseId, tableId: notificationsTableId,
        queries: [...queries, Query.limit(100), Query.offset(result.length)]
      });
      result.push(...rows);
      if (rows.length < 100) return result;
    }
  }, async (queries) => (await tablesDB.listRows<ProfileRow>({ databaseId, tableId: profilesTableId, queries })).rows);
}

export async function setFollowing(targetId: string, following: boolean) {
  if (usePrivateServerData) return privateData<{ following: boolean }>('set-follow', { targetId, following });
  if (!databaseId || !notificationsTableId || !profilesTableId) throw new Error('Profiles are not configured.');
  const { $id } = await account.get();
  if ($id === targetId) throw new Error('Invalid follow request.');
  const rowId = await followId($id, targetId);
  const tableId = notificationsTableId;
  if (following) {
    const [sender] = await Promise.all([
      tablesDB.getRow<ProfileRow>({ databaseId, tableId: profilesTableId, rowId: $id }),
      getProfile(targetId)
    ]);
    try {
      await tablesDB.createRow<NotificationRow>({
        databaseId, tableId, rowId, data: followNotification(sender, targetId),
        // The development SDK cannot grant another user access. Only follow
        // events are discoverable within this isolated test project.
        permissions: [Appwrite.Permission.read(Appwrite.Role.users()), Appwrite.Permission.delete(Appwrite.Role.user($id))]
      });
    } catch (error) {
      if ((error as Appwrite.AppwriteException).code !== 409) throw error;
    }
  } else {
    try {
      await tablesDB.deleteRow({ databaseId, tableId, rowId });
    } catch (error) {
      if ((error as Appwrite.AppwriteException).code !== 404) throw error;
    }
  }
  return { following };
}

async function notifyAppwriteFollowersOfRecipe(meal: MealRow, ownerId: string) {
  if (usePrivateServerData || mealAccess(meal.$permissions).isPrivate || !notificationsConfigured || !databaseId || !notificationsTableId) return;
  try {
    const followers: NotificationRow[] = [];
    while (true) {
      const { rows } = await tablesDB.listRows<NotificationRow>({
        databaseId,
        tableId: notificationsTableId,
        queries: [
          Query.equal('type', 'follow'), Query.equal('recipientId', ownerId),
          Query.limit(100), Query.offset(followers.length)
        ]
      });
      followers.push(...rows);
      if (rows.length < 100) break;
    }
    for (let start = 0; start < followers.length; start += 20) {
      await Promise.all(followers.slice(start, start + 20).map(async (follow) => {
        const recipientId = follow.senderId;
        if (!recipientId || recipientId === ownerId) return;
        const rowId = await recipeNotificationId(meal.$id, recipientId);
        try {
          await tablesDB.createRow<NotificationRow>({
            databaseId,
            tableId: notificationsTableId,
            rowId,
            data: {
              recipientId,
              type: 'new-recipe',
              senderId: ownerId,
              senderName: meal.addedBy || ownerId,
              circleId: '',
              circleName: '',
              mealId: meal.$id,
              read: false
            },
            // Development is isolated and client writes cannot assign another
            // account's row permissions. Readers still scope rows by recipientId.
            permissions: [
              Appwrite.Permission.read(Appwrite.Role.users()),
              Appwrite.Permission.delete(Appwrite.Role.user(ownerId))
            ]
          });
        } catch (error) {
          if (!(error instanceof Appwrite.AppwriteException) || error.code !== 409) {
            console.error('Could not notify a follower about a new recipe.', error);
          }
        }
      }));
    }
  } catch (error) {
    console.error('Could not load followers for a new recipe notification.', error);
  }
}

function mapNotification(row: NotificationRow): AppNotification {
  return {
    id: row.$id,
    recipientId: row.recipientId,
    type: row.type,
    senderId: row.senderId,
    senderName: row.senderName,
    circleId: row.circleId,
    circleName: row.circleName,
    membershipId: row.membershipId,
    mealId: row.mealId,
    read: Boolean(row.read),
    createdAt: row.$createdAt
  };
}

export async function listAppwriteNotifications(userId: string) {
  if (!notificationsConfigured || !databaseId || !notificationsTableId) return [];
  if (usePrivateServerData) {
    const rows = await privateData<NotificationRow[]>('list-notifications');
    return rows.map(mapNotification);
  }
  const response = await tablesDB.listRows<NotificationRow>({
    databaseId,
    tableId: notificationsTableId,
    queries: [Query.equal('recipientId', userId), Query.orderDesc('$createdAt'), Query.limit(50)]
  });
  return response.rows.map((row) => {
    const item = mapNotification(row);
    if (item.type === 'follow' || item.type === 'new-recipe') item.read = localStorage.getItem(devReadKey(item)) === '1';
    return item;
  });
}

function devReadKey(item: AppNotification) {
  return `ratemyplate-read-${projectId}-${item.recipientId}-${item.id}-${item.createdAt}`;
}

export async function markAppwriteNotificationRead(notification: AppNotification, userId: string) {
  const notificationId = notification.id;
  if (!notificationsConfigured || !databaseId || !notificationsTableId) return null;
  if (usePrivateServerData) {
    return privateData<NotificationRow | null>('mark-notification-read', { notificationId });
  }
  if (notification.type === 'follow' || (!usePrivateServerData && notification.type === 'new-recipe')) {
    localStorage.setItem(devReadKey(notification), '1');
    return null;
  }
  return tablesDB.updateRow<NotificationRow>({
    databaseId,
    tableId: notificationsTableId,
    rowId: notificationId,
    data: { read: true },
    permissions: [
      Appwrite.Permission.read(Appwrite.Role.user(userId)),
      Appwrite.Permission.update(Appwrite.Role.user(userId)),
      Appwrite.Permission.delete(Appwrite.Role.user(userId))
    ]
  });
}

async function createAppwriteNotification(notification: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) {
  if (!notificationsConfigured || !databaseId || !notificationsTableId) return null;
  return tablesDB.createRow<NotificationRow>({
    databaseId,
    tableId: notificationsTableId,
    rowId: ID.unique(),
    data: { ...notification, read: false },
    permissions: [
      Appwrite.Permission.read(Appwrite.Role.user(notification.recipientId)),
      Appwrite.Permission.read(Appwrite.Role.user(notification.senderId)),
      Appwrite.Permission.update(Appwrite.Role.user(notification.recipientId)),
      Appwrite.Permission.delete(Appwrite.Role.user(notification.recipientId))
    ]
  });
}

export async function registerWithEmail(email: string, password: string, name: string) {
  if (!appwriteConfigured) return null;
  await account.create(ID.unique(), email, password, name);
  return account.createEmailPasswordSession(email, password);
}

export async function loginWithEmail(email: string, password: string) {
  if (!appwriteConfigured) return null;
  return account.createEmailPasswordSession(email, password);
}

export async function logoutCurrentUser() {
  if (!appwriteConfigured) return null;
  return account.deleteSession('current');
}

export async function uploadProfileImage(file: File, ownerId: string) {
  if (!bucketId) return null;
  if (usePrivateServerData) return privateData<Models.File>('upload-profile-image', {}, file);
  return storage.createFile(bucketId, ID.unique(), file, [
    Appwrite.Permission.read(Appwrite.Role.user(ownerId)),
    Appwrite.Permission.update(Appwrite.Role.user(ownerId)),
    Appwrite.Permission.delete(Appwrite.Role.user(ownerId))
  ]);
}

export async function updateProfilePrefs(prefs: Record<string, unknown>) {
  if (!appwriteConfigured) return null;
  return account.updatePrefs({ prefs });
}

export function profileImagePreview(imageId?: string) {
  if (!imageId || !bucketId) return '';
  if (usePrivateServerData) return `private-appwrite-file:${imageId}`;
  return storage.getFileView(bucketId, imageId);
}

function imageFor(imageId: string | undefined, mealId: string) {
  if (!imageId || !bucketId) return '';
  if (usePrivateServerData) return `private-appwrite-file:${imageId}:${mealId}`;
  // Appwrite Cloud image transformations require a paid plan. Uploaded meal
  // files are already resized and compressed before upload, so use the free
  // file-view endpoint for reliable rendering on every environment.
  return storage.getFileView(bucketId, imageId);
}

/**
 * Private Appwrite previews cannot reliably be used as a bare <img> URL in
 * Safari because the request needs the Appwrite project/session context.
 * Fetch the preview through the browser session and hand the component a
 * short-lived object URL instead.
 */
export async function loadAppwriteImagePreview(src: string) {
  if (!src) return null;
  try {
    const privateFile = src.match(/^private-appwrite-file:([^:]+)(?::([^:]+))?$/);
    if (privateFile) {
      const session = await account.createJWT();
      const params = new URLSearchParams({ fileId: privateFile[1] });
      if (privateFile[2]) params.set('mealId', privateFile[2]);
      const response = await fetch(`/api/private-data?${params}`, {
        headers: { Authorization: `Bearer ${session.jwt}` }
      });
      if (!response.ok) return null;
      return URL.createObjectURL(await response.blob());
    }
    if (!endpoint || !projectId || !src.startsWith(endpoint)) return null;
    const bytes = await client.call(
      'GET',
      new URL(src),
      { ...client.getHeaders(), accept: 'image/*' },
      {},
      'arrayBuffer'
    ) as ArrayBuffer;
    return URL.createObjectURL(new Blob([bytes]));
  } catch {
    return null;
  }
}

async function removeStoredImage(fileId?: string) {
  if (!bucketId || !fileId) return;
  try {
    await storage.deleteFile(bucketId, fileId);
  } catch {
    // Storage cleanup must not hide the original meal operation result.
  }
}

function missingDietaryTagsAttribute(error: unknown) {
  return error instanceof Appwrite.AppwriteException
    && error.message.toLowerCase().includes('dietarytags')
    && /attribute|column|unknown|not found|does not exist/i.test(error.message);
}

function missingReviewAttribute(error: unknown) {
  return error instanceof Appwrite.AppwriteException
    && /\breview\b/i.test(error.message)
    && /unknown|not found|does not exist/i.test(error.message);
}

function mapRating(row: RatingRow): Rating {
  return {
    id: row.$id,
    name: row.name,
    initials: row.initials || row.name.slice(0, 2).toUpperCase(),
    value: typeof row.valueHalf === 'number' ? row.valueHalf / 2 : row.value,
    review: row.review || '',
    color: row.color || '#90a98c',
    ownerId: row.ownerId
  };
}

function mapMeal(row: MealRow): Meal {
  return {
    id: row.$id,
    name: row.name,
    date: row.date,
    image: imageFor(row.imageId, row.$id),
    recipe: row.recipe || '',
    note: row.note || '',
    circle: row.circle,
    ...mealAccess(row.$permissions, row.circle),
    addedBy: row.addedBy,
    ratings: [],
    accent: '#287344',
    ownerId: row.ownerId,
    createdAt: row.$createdAt,
    dietaryTags: (row.dietaryTags ?? []) as Meal['dietaryTags']
  };
}

export async function listAppwriteMeals(ownerId: string, accessibleGroups: Circle[], profileId?: string) {
  if (!dataConfigured || !databaseId || !mealsTableId) return [];
  if (usePrivateServerData) {
    const rows = await privateData<(MealRow & { ratings?: RatingRow[] })[]>('list-meals', { includeRatings: true, profileId });
    return Promise.all(rows.map(async (row) => ({
      ...mapMeal(row),
      ratings: row.ratings ? row.ratings.map(mapRating) : await listAppwriteRatings(row.$id)
    })));
  }
  const rows: MealRow[] = [];
  let cursor: string | undefined;
  while (true) {
    const response = await tablesDB.listRows<MealRow>({
      databaseId,
      tableId: mealsTableId,
      queries: [
        Query.orderDesc('date'),
        ...(profileId ? [Query.equal('ownerId', profileId)] : []),
        Query.limit(100),
        ...(cursor ? [Query.cursorAfter(cursor)] : [])
      ]
    });
    rows.push(...response.rows);
    if (response.rows.length < 100) break;
    cursor = response.rows.at(-1)?.$id;
  }
  const allowedIds = new Set(accessibleGroups.map((circle) => circle.id));
  const meals = rows.map(mapMeal).filter((meal) => profileId
    ? meal.ownerId === profileId && (meal.ownerId === ownerId || meal.isPrivate === false)
    : meal.ownerId === ownerId || meal.isPrivate === false || meal.groupIds?.some((id) => allowedIds.has(id)));
  return Promise.all(
    meals.map(async (meal) => ({
      ...meal,
      ratings: await listAppwriteRatings(meal.id)
    }))
  );
}

export async function listAppwriteRatings(mealId: string) {
  if (!dataConfigured || !databaseId || !ratingsTableId) return [];
  if (usePrivateServerData) {
    const rows = await privateData<RatingRow[]>('list-ratings', { mealId });
    return rows.map(mapRating);
  }
  const response = await tablesDB.listRows<RatingRow>({
    databaseId,
    tableId: ratingsTableId,
    queries: [Query.equal('mealId', mealId), Query.orderDesc('$createdAt')]
  });
  return response.rows.map(mapRating);
}

export async function createAppwriteMeal(
  meal: Meal,
  ownerId: string,
  imageFile?: File,
  onPhase?: (phase: MealSavePhase) => void
) {
  if (!dataConfigured || !databaseId || !mealsTableId) return null;
  if (usePrivateServerData) {
    if (imageFile) onPhase?.('uploading-image');
    const { name, date, recipe, note, circle, dietaryTags, groupIds, isPrivate } = meal;
    return privateData<MealRow>('create-meal', {
      meal: { name, date, recipe, note, circle, dietaryTags, groupIds, isPrivate }
    }, imageFile, onPhase);
  }
  const permissions = sharingPermissions(ownerId, meal.groupIds, meal.isPrivate);
  let imageId = '';
  try {
    if (imageFile && bucketId) {
      onPhase?.('uploading-image');
      const uploaded = await storage.createFile(bucketId, ID.unique(), imageFile, permissions);
      imageId = uploaded.$id;
    }
    onPhase?.('saving-meal');
    const row = {
      databaseId,
      tableId: mealsTableId,
      rowId: meal.id.replace('local-', '') || ID.unique(),
      data: {
        name: meal.name,
        date: meal.date,
        recipe: meal.recipe ?? '',
        note: meal.note,
        circle: meal.circle,
        imageId,
        addedBy: meal.addedBy,
        ownerId,
        dietaryTags: meal.dietaryTags ?? []
      },
      permissions
    };
    try {
      const created = await tablesDB.createRow<MealRow>(row);
      if (meal.isPrivate === false) await notifyAppwriteFollowersOfRecipe(created, ownerId);
      return created;
    } catch (error) {
      if (!missingDietaryTagsAttribute(error)) throw error;
      const { dietaryTags: _dietaryTags, ...legacyData } = row.data;
      const created = await tablesDB.createRow<MealRow>({ ...row, data: legacyData });
      if (meal.isPrivate === false) await notifyAppwriteFollowersOfRecipe(created, ownerId);
      return created;
    }
  } catch (error) {
    await removeStoredImage(imageId);
    throw error;
  }
}

export async function updateAppwriteMeal(
  mealId: string,
  ownerId: string,
  data: Partial<Pick<Meal, 'name' | 'date' | 'recipe' | 'note' | 'circle' | 'dietaryTags' | 'groupIds' | 'isPrivate'>>,
  imageFile?: File,
  onPhase?: (phase: MealSavePhase) => void
) {
  if (!dataConfigured || !databaseId || !mealsTableId || mealId.startsWith('local-')) return null;
  if (usePrivateServerData) {
    if (imageFile) onPhase?.('uploading-image');
    return privateData<MealRow>('update-meal', { mealId, data }, imageFile, onPhase);
  }
  const existing = await tablesDB.getRow<MealRow>({ databaseId, tableId: mealsTableId, rowId: mealId });
  if (existing.ownerId !== ownerId) throw new Error('You can only edit your own meals.');
  const { groupIds, isPrivate, ...mealData } = data;
  const previous = mealAccess(existing.$permissions, existing.circle);
  const permissions = sharingPermissions(ownerId, groupIds ?? previous.groupIds, isPrivate ?? previous.isPrivate);
  if (!imageFile && bucketId && existing.imageId && (groupIds !== undefined || isPrivate !== undefined)) {
    await storage.updateFile({ bucketId, fileId: existing.imageId, permissions });
  }
  let imageId: string | undefined;
  if (imageFile && bucketId) {
    onPhase?.('uploading-image');
    imageId = (await storage.createFile(bucketId, ID.unique(), imageFile, permissions)).$id;
  }
  onPhase?.('saving-meal');
  const updateData = { ...mealData, ...(imageId ? { imageId } : {}) };
  try {
    const updated = await tablesDB.updateRow<MealRow>({
      databaseId,
      tableId: mealsTableId,
      rowId: mealId,
      data: updateData,
      permissions
    });
    if (previous.isPrivate && isPrivate === false) await notifyAppwriteFollowersOfRecipe(updated, ownerId);
    if (imageId && existing.imageId && existing.imageId !== imageId) {
      await removeStoredImage(existing.imageId);
    }
    return updated;
  } catch (error) {
    if (missingDietaryTagsAttribute(error) && 'dietaryTags' in updateData) {
      const { dietaryTags: _dietaryTags, ...legacyData } = updateData;
      try {
        const updated = await tablesDB.updateRow<MealRow>({
          databaseId,
          tableId: mealsTableId,
          rowId: mealId,
          data: legacyData,
          permissions
        });
        if (previous.isPrivate && isPrivate === false) await notifyAppwriteFollowersOfRecipe(updated, ownerId);
        if (imageId && existing.imageId && existing.imageId !== imageId) {
          await removeStoredImage(existing.imageId);
        }
        return updated;
      } catch (legacyError) {
        await removeStoredImage(imageId);
        throw legacyError;
      }
    }
    await removeStoredImage(imageId);
    throw error;
  }
}

export async function deleteAppwriteMeal(mealId: string, ownerId: string) {
  if (!dataConfigured || !databaseId || !mealsTableId || mealId.startsWith('local-')) return null;
  if (usePrivateServerData) return privateData<{ success: boolean }>('delete-meal', { mealId });
  const meal = await tablesDB.getRow<MealRow>({ databaseId, tableId: mealsTableId, rowId: mealId });
  if (meal.ownerId !== ownerId) throw new Error('You can only delete your own meals.');
  const result = await tablesDB.deleteRow({ databaseId, tableId: mealsTableId, rowId: mealId });
  await removeStoredImage(meal.imageId);
  return result;
}

export async function unassignAppwriteMealsFromGroup(groupId: string) {
  if (!usePrivateServerData) return;
  await privateData<null>('unassign-meals', { groupId });
}

export async function upsertAppwriteRating(mealId: string, rating: Rating, ownerId: string, groupIds: string[] = []) {
  if (!dataConfigured || !databaseId || !ratingsTableId) return null;
  if (usePrivateServerData) {
    return privateData<RatingRow>('upsert-rating', { mealId, rating });
  }

  const existing = await tablesDB.listRows<RatingRow>({
    databaseId,
    tableId: ratingsTableId,
    queries: [Query.equal('mealId', mealId), Query.equal('ownerId', ownerId), Query.limit(1)]
  });

  const data = {
    mealId,
    value: Math.round(rating.value),
    valueHalf: Math.round(rating.value * 2),
    name: rating.name,
    initials: rating.initials,
    color: rating.color,
    ownerId,
    review: rating.review?.trim() ?? ''
  };
  const permissions = sharingPermissions(ownerId, groupIds);

  const writeRating = (ratingData: Record<string, unknown>) => existing.rows[0]
    ? tablesDB.updateRow<RatingRow>({
        databaseId,
        tableId: ratingsTableId,
        rowId: existing.rows[0].$id,
        data: ratingData as Partial<RatingRow>,
        permissions
      })
    : tablesDB.createRow<RatingRow>({
        databaseId,
        tableId: ratingsTableId,
        rowId: ID.unique(),
        data: ratingData as Omit<RatingRow, keyof Models.Row>,
        permissions
      });

  try {
    return await writeRating(data);
  } catch (error) {
    if (missingReviewAttribute(error)) {
      const { review: _review, ...withoutReview } = data;
      try {
        return await writeRating(withoutReview);
      } catch (legacyError) {
        if (!(legacyError instanceof Appwrite.AppwriteException) || !legacyError.message.includes('valueHalf')) throw legacyError;
        if (!Number.isInteger(rating.value)) {
          throw new Error('Add the optional valueHalf column to the Appwrite Ratings table to sync half-star ratings.', { cause: legacyError });
        }
        const { valueHalf: _valueHalf, ...legacyData } = withoutReview;
        return writeRating(legacyData);
      }
    }
    if (!(error instanceof Appwrite.AppwriteException) || !error.message.includes('valueHalf')) throw error;
    if (!Number.isInteger(rating.value)) {
      throw new Error('Add the optional valueHalf column to the Appwrite Ratings table to sync half-star ratings.', { cause: error });
    }
    const { valueHalf: _valueHalf, ...legacyData } = data;
    return writeRating(legacyData);
  }
}

export async function listAppwriteCircles(ownerId: string) {
  if (!circlesConfigured || !databaseId || !circlesTableId) return [];
  if (usePrivateServerData) {
    const rows = await privateData<CircleRow[]>('list-circles');
    return rows.map((row): Circle => ({
      id: row.$id,
      name: row.name,
      color: row.color || '#48a868',
      ownerId: row.ownerId,
      privacy: 'invited',
      invitedEmails: [],
      memberIds: row.memberIds ?? [row.ownerId]
    }));
  }
  let teamIds = new Set<string>();
  try {
    const memberships = await teams.list();
    teamIds = new Set(memberships.teams.map((team) => team.$id));
  } catch {
    // The table remains useful for owned groups even if the Teams endpoint is
    // unavailable for the current project configuration.
  }
  const response = await tablesDB.listRows<CircleRow>({
    databaseId,
    tableId: circlesTableId,
    queries: [Query.orderAsc('name'), Query.limit(100)]
  });
  return response.rows
    .filter((row) => row.ownerId === ownerId || teamIds.has(row.$id) || (row.memberIds ?? []).includes(ownerId))
    .map((row): Circle => ({
      id: row.$id,
      name: row.name,
      color: row.color || '#48a868',
      ownerId: row.ownerId,
      privacy: 'invited',
      invitedEmails: [],
      memberIds: row.memberIds ?? [row.ownerId]
    }));
}

export async function createAppwriteCircle(circle: Pick<Circle, 'name' | 'color'>, ownerId: string) {
  if (!circlesConfigured || !databaseId || !circlesTableId) return null;
  const team = await teams.create({ teamId: ID.unique(), name: circle.name, roles: ['owner'] });
  try {
    if (usePrivateServerData) {
      return await privateData<CircleRow>('create-circle', { circleId: team.$id, circle });
    }
    return await tablesDB.createRow<CircleRow>({
      databaseId,
      tableId: circlesTableId,
      rowId: team.$id,
      data: { name: circle.name, color: circle.color, ownerId },
      permissions: groupPermissions(ownerId, team.$id)
    });
  } catch (error) {
    try {
      await teams.delete({ teamId: team.$id });
    } catch {
      // Do not mask the original table error.
    }
    throw error;
  }
}

export async function updateAppwriteCircle(circleId: string, ownerId: string, data: Pick<Circle, 'name' | 'color'>) {
  if (!circlesConfigured || !databaseId || !circlesTableId) return null;
  if (usePrivateServerData) {
    return privateData<CircleRow>('update-circle', { circleId, data });
  }
  const circle = await tablesDB.getRow<CircleRow>({ databaseId, tableId: circlesTableId, rowId: circleId });
  if (circle.ownerId !== ownerId) throw new Error('You can only manage groups you own.');
  await teams.updateName({ teamId: circleId, name: data.name });
  return tablesDB.updateRow<CircleRow>({ databaseId, tableId: circlesTableId, rowId: circleId, data });
}

export async function listAppwriteCircleMembers(circleId: string) {
  if (!circlesConfigured || !databaseId || !circlesTableId) return [] as CircleMember[];
  if (usePrivateServerData) return privateData<CircleMember[]>('list-circle-members', { circleId });
  const circle = await tablesDB.getRow<CircleRow>({ databaseId, tableId: circlesTableId, rowId: circleId });
  const { memberships } = await teams.listMemberships({ teamId: circleId, queries: [Query.limit(100)] });
  const invitations = notificationsConfigured && notificationsTableId
    ? await tablesDB.listRows<NotificationRow>({
        databaseId,
        tableId: notificationsTableId,
        queries: [Query.equal('senderId', circle.ownerId), Query.equal('circleId', circleId), Query.limit(100)]
      }).then((result) => result.rows.filter((row) => row.type === 'group-invite'))
        .catch(() => [] as NotificationRow[])
    : [];
  const resolvedMembers: (CircleMember | null)[] = await Promise.all(memberships.map(async (membership): Promise<CircleMember | null> => {
    const invitation = invitations.find((row) => row.membershipId === membership.$id);
    if (!membership.userId && !invitation) return null;
    const memberUserId = membership.userId || invitation!.recipientId;
    let profile: ProfileRow | null = null;
    if (profilesConfigured && profilesTableId) {
      try {
        profile = await tablesDB.getRow<ProfileRow>({ databaseId, tableId: profilesTableId, rowId: memberUserId });
      } catch { /* Older or pending members may not have a profile row yet. */ }
    }
    return {
      id: membership.$id,
      userId: memberUserId,
      username: profile?.username || normalizeUsername(membership.userName || memberUserId),
      displayName: profile?.displayName || membership.userName || (invitation ? '' : memberUserId),
      isAdmin: memberUserId === circle.ownerId,
      isPending: !membership.userId && Boolean(invitation)
    };
  }));
  const members = resolvedMembers.filter((member): member is CircleMember => member !== null);
  if (!members.some((member) => member.userId === circle.ownerId)) {
    try {
      const profile = profilesConfigured && profilesTableId
        ? await tablesDB.getRow<ProfileRow>({ databaseId, tableId: profilesTableId, rowId: circle.ownerId })
        : null;
      members.unshift({ id: '', userId: circle.ownerId, username: profile?.username || normalizeUsername(circle.ownerId), displayName: profile?.displayName || circle.ownerId, isAdmin: true });
    } catch {
      members.unshift({ id: '', userId: circle.ownerId, username: normalizeUsername(circle.ownerId), displayName: circle.ownerId, isAdmin: true });
    }
  }
  return members.sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || a.username.localeCompare(b.username));
}

export async function removeAppwriteCircleMember(circleId: string, membershipId: string, adminId: string) {
  if (!circlesConfigured || !databaseId || !circlesTableId || !mealsTableId || !ratingsTableId) throw new Error('Group sharing is not configured yet.');
  if (usePrivateServerData) {
    await privateData<{ success: boolean }>('remove-circle-member', { circleId, membershipId });
    return;
  }
  const circle = await tablesDB.getRow<CircleRow>({ databaseId, tableId: circlesTableId, rowId: circleId });
  if (circle.ownerId !== adminId) throw new Error('Only the group admin can remove members.');
  const { memberships } = await teams.listMemberships({ teamId: circleId, queries: [Query.limit(100)] });
  const target = memberships.find((membership) => membership.$id === membershipId);
  if (!target) throw new Error('That group member could not be found.');
  if (target.userId === circle.ownerId) throw new Error('The group admin cannot be removed.');
  await teams.deleteMembership({ teamId: circleId, membershipId });
}

export async function deleteAppwriteCircle(circleId: string, ownerId: string) {
  if (!circlesConfigured || !databaseId || !circlesTableId) return null;
  if (usePrivateServerData) return privateData<{ cleanupError: unknown }>('delete-circle', { circleId });
  const circle = await tablesDB.getRow<CircleRow>({ databaseId, tableId: circlesTableId, rowId: circleId });
  if (circle.ownerId !== ownerId) throw new Error('You can only delete groups you own.');
  await tablesDB.deleteRow({ databaseId, tableId: circlesTableId, rowId: circleId });
  let cleanupError: unknown = null;
  try {
    await teams.delete({ teamId: circleId });
  } catch (error) {
    cleanupError = error;
  }
  return { cleanupError };
}

export async function inviteToAppwriteCircle(circleId: string, username: string, inviterId: string, inviterName: string) {
  if (!circlesConfigured || !databaseId || !circlesTableId) throw new Error('Group sharing is not configured yet.');
  if (!notificationsConfigured || !notificationsTableId) throw new Error('Group invite notifications are not configured yet.');
  if (usePrivateServerData) {
    return privateData<{ profile: UserProfile; membership: Models.Membership; notification: NotificationRow }>(
      'invite-circle-member',
      { circleId, username, inviterName, origin: window.location.origin }
    );
  }
  const profile = await findAppwriteProfile(username);
  if (!profile) throw new Error(`No RateMyPlate user was found for @${normalizeUsername(username)}.`);
  if (profile.userId === inviterId) throw new Error('You are already a member of this group.');
  const circle = await tablesDB.getRow<CircleRow>({ databaseId, tableId: circlesTableId, rowId: circleId });
  if (circle.ownerId !== inviterId) throw new Error('Only the group owner can invite people.');
  let membership: Models.Membership | null = null;
  try {
    membership = await teams.createMembership({
      teamId: circleId,
      roles: ['member'],
      userId: profile.userId,
      name: profile.displayName,
      url: `${window.location.origin}/`
    });
  } catch (error) {
    // Direct row permissions below make an existing-user invite usable even
    // when Appwrite keeps the Teams membership in its pending state.
    if (!(error instanceof Appwrite.AppwriteException) || !/already|exist|member/i.test(error.message)) throw error;
  }
  await tablesDB.updateRow<CircleRow>({
    databaseId,
    tableId: circlesTableId,
    rowId: circleId,
    permissions: groupPermissions(inviterId, circleId)
  });
  const notification = await createAppwriteNotification({
    recipientId: profile.userId,
    type: 'group-invite',
    senderId: inviterId,
    senderName: inviterName,
    circleId,
    circleName: circle.name,
    membershipId: membership?.$id
  });
  return { profile, membership, notification };
}
