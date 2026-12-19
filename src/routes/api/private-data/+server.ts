import { json, type RequestHandler } from '@sveltejs/kit';
import { ID, Permission, Query, Role } from 'appwrite';
import { mealSaveStreamType, type MealSaveEvent } from '$lib/types';
import { mealAccess, mealPermissions } from '$lib/meal-access';
import { followId, followNotification, followPermissions, loadConnections, mapProfile, peopleQueries, recipeNotificationId } from '$lib/social';

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined;
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined;
const databaseId = import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined;
const mealsTableId = import.meta.env.VITE_APPWRITE_MEALS_TABLE_ID as string | undefined;
const ratingsTableId = import.meta.env.VITE_APPWRITE_RATINGS_TABLE_ID as string | undefined;
const circlesTableId = import.meta.env.VITE_APPWRITE_CIRCLES_TABLE_ID as string | undefined;
const profilesTableId = import.meta.env.VITE_APPWRITE_PROFILES_TABLE_ID as string | undefined;
const notificationsTableId = import.meta.env.VITE_APPWRITE_NOTIFICATIONS_TABLE_ID as string | undefined;
const bucketId = import.meta.env.VITE_APPWRITE_STORAGE_BUCKET_ID as string | undefined;

type Row = {
  $id: string;
  $createdAt?: string;
  $updatedAt?: string;
  $permissions?: string[];
  [key: string]: unknown;
};

type AppwriteError = Error & { status?: number; code?: number };
type User = { $id: string; name: string; email?: string };
type CircleRow = Row & { name: string; ownerId: string; memberIds?: string[]; color?: string };
type MealRow = Row & { ownerId: string; circle: string; imageId?: string; name: string };
type MealRatingRow = Row & { mealId: string };
type ProfileRow = Row & { username: string; displayName: string; userId: string; changelogVersion?: string };
type StoredFile = { $id: string; $permissions?: string[]; mimeType?: string };
type Membership = {
  $id: string;
  userId?: string;
  userName?: string;
  roles?: string[];
  status?: string;
};

function runtimeKey(event: Parameters<RequestHandler>[0]) {
  return (event.platform as { env?: { APPWRITE_API_KEY?: string } } | undefined)?.env?.APPWRITE_API_KEY;
}

function requireConfig(apiKey: string | undefined) {
  if (!endpoint || !projectId || !databaseId || !apiKey) {
    throw Object.assign(new Error('Private Appwrite data access is not configured.'), { status: 503 });
  }
}

function pathPart(value: string) {
  return encodeURIComponent(value);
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

async function appwriteRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; jwt?: string; apiKey?: string; formData?: FormData }
): Promise<T> {
  const headers = new Headers({ 'X-Appwrite-Project': projectId! });
  if (options.jwt) headers.set('X-Appwrite-JWT', options.jwt);
  if (options.apiKey) headers.set('X-Appwrite-Key', options.apiKey);
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${endpoint}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({})) as { message?: string; code?: number };
    throw Object.assign(new Error(detail.message || `Appwrite request failed (${response.status}).`), {
      status: response.status,
      code: detail.code
    }) satisfies AppwriteError;
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

function tablePath(tableId: string) {
  return `/tablesdb/${pathPart(databaseId!)}/tables/${pathPart(tableId)}/rows`;
}

function withQueries(path: string, queries: string[]) {
  const params = new URLSearchParams();
  queries.forEach((query, index) => params.set(`queries[${index}]`, query));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

async function listRows<T extends Row>(apiKey: string, tableId: string, queries: string[] = []) {
  return appwriteRequest<{ rows: T[]; total: number }>(withQueries(tablePath(tableId), queries), { apiKey });
}

async function listAllRows<T extends Row>(apiKey: string, tableId: string, queries: string[] = []) {
  const rows: T[] = [];
  let offset = 0;
  while (true) {
    const response = await listRows<T>(apiKey, tableId, [...queries, Query.limit(100), Query.offset(offset)]);
    rows.push(...response.rows);
    if (response.rows.length < 100) return rows;
    offset += response.rows.length;
  }
}

function hasTeamReadPermission(row: Row, teamId: string) {
  const expected = Permission.read(Role.team(teamId));
  return row.$permissions?.includes(expected) ?? false;
}

function mealBelongsToCircle(meal: MealRow, circle: CircleRow) {
  return hasTeamReadPermission(meal, circle.$id);
}

async function getRow<T extends Row>(apiKey: string, tableId: string, rowId: string) {
  return appwriteRequest<T>(`${tablePath(tableId)}/${pathPart(rowId)}`, { apiKey });
}

async function getRowOrNull<T extends Row>(apiKey: string, tableId: string, rowId: string) {
  try {
    return await getRow<T>(apiKey, tableId, rowId);
  } catch (error) {
    if ((error as AppwriteError).status === 404) return null;
    throw error;
  }
}

async function createRow<T extends Row>(apiKey: string, tableId: string, rowId: string, data: Record<string, unknown>, permissions: string[]) {
  return appwriteRequest<T>(tablePath(tableId), {
    method: 'POST',
    apiKey,
    body: { rowId, data, permissions }
  });
}

async function updateRow<T extends Row>(
  apiKey: string,
  tableId: string,
  rowId: string,
  data?: Record<string, unknown>,
  permissions?: string[]
) {
  return appwriteRequest<T>(`${tablePath(tableId)}/${pathPart(rowId)}`, {
    method: 'PATCH',
    apiKey,
    body: { ...(data ? { data } : {}), ...(permissions ? { permissions } : {}) }
  });
}

async function deleteRow(apiKey: string, tableId: string, rowId: string) {
  return appwriteRequest(`${tablePath(tableId)}/${pathPart(rowId)}`, { method: 'DELETE', apiKey });
}

async function currentUser(jwt: string) {
  return appwriteRequest<User>('/account', { jwt });
}

async function userTeams(jwt: string) {
  return appwriteRequest<{ teams: Array<{ $id: string; name: string }> }>(withQueries('/teams', [Query.limit(100)]), { jwt });
}

function profilePermissions(userId: string) {
  return [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
    Permission.delete(Role.user(userId))
  ];
}

function circlePermissions(ownerId: string, teamId: string) {
  return [
    Permission.read(Role.user(ownerId)),
    Permission.update(Role.user(ownerId)),
    Permission.delete(Role.user(ownerId)),
    Permission.read(Role.team(teamId))
  ];
}

function notificationPermissions(recipientId: string, senderId: string) {
  return [
    Permission.read(Role.user(recipientId)),
    Permission.read(Role.user(senderId)),
    Permission.update(Role.user(recipientId)),
    Permission.delete(Role.user(recipientId))
  ];
}

async function notifyFollowersAboutRecipe(apiKey: string, meal: MealRow, senderName: string) {
  if (!notificationsTableId) return;
  try {
    const follows = await listAllRows<Row & { senderId: string; recipientId: string }>(apiKey, notificationsTableId, [
      Query.equal('type', 'follow'), Query.equal('recipientId', meal.ownerId)
    ]);
    for (let start = 0; start < follows.length; start += 20) {
      await Promise.all(follows.slice(start, start + 20).map(async (follow) => {
        const recipientId = follow.senderId;
        if (!recipientId || recipientId === meal.ownerId) return;
        const rowId = await recipeNotificationId(meal.$id, recipientId);
        try {
          await createRow(apiKey, notificationsTableId!, rowId, {
            recipientId,
            type: 'new-recipe',
            senderId: meal.ownerId,
            senderName,
            circleId: '',
            circleName: '',
            mealId: meal.$id,
            read: false
          }, notificationPermissions(recipientId, meal.ownerId));
        } catch (error) {
          if ((error as AppwriteError).status !== 409) {
            console.error('Could not notify a follower about a new recipe.', error);
          }
        }
      }));
    }
  } catch (error) {
    console.error('Could not load followers for a new recipe notification.', error);
  }
}

async function getCirclesForUser(apiKey: string, jwt: string, userId: string) {
  if (!circlesTableId) return [] as CircleRow[];
  const teams = await userTeams(jwt).catch(() => ({ teams: [] }));
  const owned = await listAllRows<CircleRow>(apiKey, circlesTableId, [Query.equal('ownerId', userId)]);
  const teamCircles = await Promise.all(teams.teams.map((team) => getRowOrNull<CircleRow>(apiKey, circlesTableId, team.$id)));
  const byId = new Map<string, CircleRow>();
  for (const circle of [...owned, ...teamCircles.filter((item): item is CircleRow => Boolean(item))]) {
    if (circle.ownerId === userId || teams.teams.some((team) => team.$id === circle.$id)) {
      byId.set(circle.$id, circle);
    }
  }
  return [...byId.values()];
}

async function getAccessibleCircle(apiKey: string, jwt: string, userId: string, circleId: string) {
  if (!circlesTableId) throw Object.assign(new Error('Groups are not configured.'), { status: 503 });
  const circle = await getRow<CircleRow>(apiKey, circlesTableId, circleId);
  if (circle.ownerId === userId) return circle;
  const memberships = await userTeams(jwt);
  if (memberships.teams.some((team) => team.$id === circleId)) return circle;
  throw Object.assign(new Error('You do not have access to this group.'), { status: 403 });
}

async function ownedCircle(apiKey: string, userId: string, circleId: string) {
  if (!circlesTableId) throw Object.assign(new Error('Groups are not configured.'), { status: 503 });
  const circle = await getRow<CircleRow>(apiKey, circlesTableId, circleId);
  if (circle.ownerId !== userId) throw Object.assign(new Error('Only the group admin can do that.'), { status: 403 });
  return circle;
}

function mealIsVisible(meal: MealRow, userId: string, circles: CircleRow[]) {
  return meal.ownerId === userId || !mealAccess(meal).isPrivate ||
    circles.some((circle) => mealBelongsToCircle(meal, circle));
}

async function canAccessMeal(apiKey: string, jwt: string, userId: string, meal: MealRow) {
  if (meal.ownerId === userId || !mealAccess(meal).isPrivate) return true;
  return mealIsVisible(meal, userId, await getCirclesForUser(apiKey, jwt, userId));
}

async function listVisibleMeals(apiKey: string, jwt: string, userId: string, profileId?: string) {
  if (!mealsTableId) return [];
  const circles = profileId ? [] : await getCirclesForUser(apiKey, jwt, userId);
  const meals: MealRow[] = [];
  let cursor: string | undefined;
  while (true) {
    const queries = [Query.orderDesc('date'), Query.limit(100)];
    if (profileId) queries.push(Query.equal('ownerId', profileId));
    if (cursor) queries.push(Query.cursorAfter(cursor));
    const { rows } = await appwriteRequest<{ rows: MealRow[] }>(
      // A viewer JWT would omit older group rows before we can check privacy.
      withQueries(tablePath(mealsTableId), queries), profileId ? { apiKey } : { jwt }
    );
    meals.push(...rows.filter((meal) =>
      (!profileId || meal.ownerId === profileId) && mealIsVisible(meal, userId, circles)));
    if (rows.length < 100) return meals;
    cursor = rows.at(-1)?.$id;
  }
}

async function resolveMealSharing(
  apiKey: string, jwt: string, userId: string, input: Record<string, unknown>, existing?: MealRow
) {
  const prior = mealAccess(existing);
  const isPrivate = typeof input.isPrivate === 'boolean' ? input.isPrivate : prior.isPrivate;
  if (!Array.isArray(input.groupIds) && input.circle === undefined && existing) {
    return { ...prior, isPrivate, circle: isPrivate ? existing.circle : '' };
  }
  const ids = Array.isArray(input.groupIds) ? [...new Set(input.groupIds)] : undefined;
  const legacyName = String(input.circle || '');
  const available = ids?.length || legacyName ? await getCirclesForUser(apiKey, jwt, userId) : [];
  const selected = ids
    ? ids.map((id) => available.find((circle) => circle.$id === id))
    : legacyName ? [available.find((circle) => circle.name === legacyName)] : [];
  if (selected.some((circle) => !circle)) {
    throw Object.assign(new Error('You do not have access to that group.'), { status: 403 });
  }
  return {
    isPrivate,
    groupIds: selected.map((circle) => circle!.$id),
    circle: isPrivate ? selected[0]?.name ?? '' : ''
  };
}

async function restrictMealAssets(apiKey: string, meal: MealRow) {
  // The Worker checks the parent meal before serving photos or ratings.
  // Remove legacy direct grants before changing who can see that meal.
  if (bucketId && meal.imageId) {
    await appwriteRequest(`/storage/buckets/${pathPart(bucketId)}/files/${pathPart(meal.imageId)}`, {
      method: 'PUT', apiKey, body: { permissions: mealPermissions(meal.ownerId) }
    }).catch((error: AppwriteError) => {
      if (error.status !== 404) throw error;
    });
  }
  if (ratingsTableId) {
    const ratings = await listAllRows<Row>(apiKey, ratingsTableId, [Query.equal('mealId', meal.$id)]);
    await Promise.all(ratings.map((rating) => updateRow(apiKey, ratingsTableId!, rating.$id, undefined,
      mealPermissions(String(rating.ownerId || meal.ownerId)))));
  }
}

async function uploadFile(apiKey: string, file: File, permissions: string[]) {
  if (!bucketId) throw Object.assign(new Error('Appwrite storage is not configured.'), { status: 503 });
  const form = new FormData();
  form.append('fileId', ID.unique());
  form.append('file', file, file.name || 'upload');
  permissions.forEach((permission) => form.append('permissions[]', permission));
  return appwriteRequest<{ $id: string }>(`/storage/buckets/${pathPart(bucketId)}/files`, {
    method: 'POST',
    apiKey,
    formData: form
  });
}

async function deleteFile(apiKey: string, fileId: string) {
  if (!bucketId || !fileId) return;
  await appwriteRequest(`/storage/buckets/${pathPart(bucketId)}/files/${pathPart(fileId)}`, { method: 'DELETE', apiKey });
}

async function profilesForMemberships(apiKey: string, memberships: Membership[], invitations: Row[]) {
  const members = await Promise.all(memberships.map(async (membership) => {
    const invite = invitations.find((row) => row.membershipId === membership.$id);
    const userId = membership.userId || (invite?.recipientId as string | undefined);
    if (!userId) return null;
    const profile = profilesTableId ? await getRowOrNull<ProfileRow>(apiKey, profilesTableId, userId) : null;
    const username = profile?.username || normalizeUsername(membership.userName || userId);
    return {
      id: membership.$id,
      userId,
      username,
      displayName: profile?.displayName || membership.userName || (invite ? '' : userId),
      isAdmin: Boolean(membership.roles?.includes('owner')),
      isPending: !membership.userId && Boolean(invite)
    };
  }));
  return members.filter((member): member is NonNullable<typeof member> => Boolean(member));
}

async function handleOperation(
  operation: string,
  args: Record<string, unknown>,
  file: File | null,
  user: User,
  jwt: string,
  apiKey: string,
  onMealSave?: () => void
) {
  const userId = user.$id;

  if (operation === 'ensure-profile') {
    if (!profilesTableId) throw Object.assign(new Error('Profiles are not configured.'), { status: 503 });
    const displayName = String(args.displayName || user.name || 'User');
    const requested = normalizeUsername(String(args.requestedUsername || ''));
    const fallback = normalizeUsername(String(user.email || '').split('@')[0] || displayName.split(/\s+/)[0] || `user-${userId.slice(-6)}`)
      || `user-${userId.slice(-6)}`;
    const existing = await getRowOrNull<ProfileRow>(apiKey, profilesTableId, userId);
    if (existing) {
      let username = existing.username;
      if (requested && requested !== existing.username) {
        const conflict = await listRows<ProfileRow>(apiKey, profilesTableId, [Query.equal('username', requested), Query.limit(1)]);
        if (!conflict.rows.some((row) => row.$id !== userId)) username = requested;
      }
      return updateRow<ProfileRow>(apiKey, profilesTableId, userId, { username, displayName }, profilePermissions(userId));
    }
    let username = requested || fallback;
    const conflict = await listRows<ProfileRow>(apiKey, profilesTableId, [Query.equal('username', username), Query.limit(1)]);
    if (conflict.rows.length) username = `${username}-${userId.slice(-4)}`;
    return createRow<ProfileRow>(apiKey, profilesTableId, userId, { userId, username, displayName }, profilePermissions(userId));
  }

  if (operation === 'get-changelog-version') {
    if (!profilesTableId) throw Object.assign(new Error('Profiles are not configured.'), { status: 503 });
    const profile = await getRowOrNull<ProfileRow>(apiKey, profilesTableId, userId);
    return profile?.changelogVersion ?? null;
  }

  if (operation === 'set-changelog-version') {
    if (!profilesTableId) throw Object.assign(new Error('Profiles are not configured.'), { status: 503 });
    const version = String(args.version || '');
    if (!/^\d+\.\d+$/.test(version)) throw Object.assign(new Error('Invalid changelog version.'), { status: 400 });
    const profile = await getRowOrNull<ProfileRow>(apiKey, profilesTableId, userId);
    if (!profile) throw Object.assign(new Error('Profile not found.'), { status: 404 });
    await updateRow(apiKey, profilesTableId, userId, { changelogVersion: version });
    return null;
  }

  if (operation === 'find-profile' || operation === 'search-profiles') {
    if (!profilesTableId) return operation === 'find-profile' ? null : [];
    const normalized = normalizeUsername(String(args.username || ''));
    if (!normalized) return operation === 'find-profile' ? null : [];
    if (operation === 'find-profile') {
      const result = await listRows<ProfileRow>(apiKey, profilesTableId, [Query.equal('username', normalized), Query.limit(1)]);
      return result.rows[0] ?? null;
    }
    const limit = Math.max(1, Math.min(20, Number(args.limit) || 8));
    try {
      const result = await listAllRows<ProfileRow>(apiKey, profilesTableId, [Query.startsWith('username', normalized)]);
      return result.sort((a, b) => a.username.localeCompare(b.username)).slice(0, limit);
    } catch {
      const result = await listAllRows<ProfileRow>(apiKey, profilesTableId);
      return result.filter((row) => row.username.toLowerCase().startsWith(normalized))
        .sort((a, b) => a.username.localeCompare(b.username)).slice(0, limit);
    }
  }

  if (operation === 'discover-people' || operation === 'get-profile' ||
      operation === 'list-connections' || operation === 'set-follow') {
    if (!profilesTableId || !notificationsTableId) {
      throw Object.assign(new Error('Social profiles are not configured.'), { status: 503 });
    }
    if (operation === 'discover-people') {
      const { rows } = await listRows<ProfileRow>(apiKey, profilesTableId, peopleQueries(String(args.search || ''), userId));
      return rows.map(mapProfile);
    }
    if (operation === 'list-connections') {
      return loadConnections(userId,
        (queries) => listAllRows<Row & { senderId: string; recipientId: string }>(apiKey, notificationsTableId, queries),
        async (queries) => (await listRows<ProfileRow>(apiKey, profilesTableId, queries)).rows);
    }
    const targetId = String(args.targetId || '');
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(targetId)) {
      throw Object.assign(new Error('Invalid profile ID.'), { status: 400 });
    }
    if (operation === 'get-profile') return mapProfile(await getRow<ProfileRow>(apiKey, profilesTableId, targetId));
    if (targetId === userId || typeof args.following !== 'boolean') {
      throw Object.assign(new Error('Invalid follow request.'), { status: 400 });
    }
    const rowId = await followId(userId, targetId);
    if (args.following) {
      const [sender] = await Promise.all([
        getRow<ProfileRow>(apiKey, profilesTableId, userId),
        getRow<ProfileRow>(apiKey, profilesTableId, targetId)
      ]);
      try {
        await createRow(apiKey, notificationsTableId, rowId, followNotification(sender, targetId),
          followPermissions(userId, targetId));
      } catch (error) {
        if ((error as AppwriteError).status !== 409) throw error;
      }
    } else {
      try {
        await deleteRow(apiKey, notificationsTableId, rowId);
      } catch (error) {
        if ((error as AppwriteError).status !== 404) throw error;
      }
    }
    return { following: args.following };
  }

  if (operation === 'list-notifications') {
    if (!notificationsTableId) return [];
    const { rows } = await listRows<Row>(apiKey, notificationsTableId, [
      Query.equal('recipientId', userId), Query.orderDesc('$createdAt'), Query.limit(50)
    ]);
    await Promise.all(rows.filter((row) => row.type === 'group-invite').map(async (row) => {
      const permissions = notificationPermissions(userId, String(row.senderId || userId));
      if (row.$permissions?.length === permissions.length &&
          permissions.every((permission) => row.$permissions?.includes(permission))) return;
      await updateRow(apiKey, notificationsTableId, row.$id, undefined, permissions);
    }));
    return rows;
  }

  if (operation === 'mark-notification-read') {
    if (!notificationsTableId) return null;
    const notificationId = String(args.notificationId || '');
    const notification = await getRow<Row>(apiKey, notificationsTableId, notificationId);
    if (notification.recipientId !== userId) throw Object.assign(new Error('You cannot change this notification.'), { status: 403 });
    return updateRow(apiKey, notificationsTableId, notificationId, { read: true },
      notification.type === 'follow' ? undefined : notificationPermissions(userId, String(notification.senderId)));
  }

  if (operation === 'list-circles') {
    if (!circlesTableId) return [];
    const circles = await getCirclesForUser(apiKey, jwt, userId);
    await Promise.all(circles.map((circle) => updateRow(apiKey, circlesTableId!, circle.$id, undefined,
      circlePermissions(circle.ownerId, circle.$id))));
    return circles;
  }

  if (operation === 'create-circle') {
    if (!circlesTableId) return null;
    const circleId = String(args.circleId || '');
    const team = await appwriteRequest<{ $id: string }>('/teams/' + pathPart(circleId), { jwt });
    if (team.$id !== circleId) throw Object.assign(new Error('The group team could not be verified.'), { status: 403 });
    const membershipsPath = withQueries(`/teams/${pathPart(circleId)}/memberships`, [Query.equal('userId', userId), Query.limit(1)]);
    const { memberships } = await appwriteRequest<{ memberships: Membership[] }>(membershipsPath, { jwt });
    if (!memberships.some((membership) => membership.roles?.includes('owner'))) {
      throw Object.assign(new Error('Only the group admin can create its group record.'), { status: 403 });
    }
    const data = args.circle as { name?: string; color?: string };
    return createRow<CircleRow>(apiKey, circlesTableId, circleId, {
      name: String(data?.name || ''), color: String(data?.color || '#48a868'), ownerId: userId
    }, circlePermissions(userId, circleId));
  }

  if (operation === 'update-circle') {
    if (!circlesTableId) return null;
    const circleId = String(args.circleId || '');
    const circle = await ownedCircle(apiKey, userId, circleId);
    const data = args.data as { name?: string; color?: string };
    if (typeof data?.name === 'string' && data.name !== circle.name) {
      await appwriteRequest(`/teams/${pathPart(circleId)}`, { method: 'PUT', apiKey, body: { name: data.name } });
    }
    const updated = await updateRow<CircleRow>(apiKey, circlesTableId, circleId, {
      ...(typeof data?.name === 'string' ? { name: data.name } : {}),
      ...(typeof data?.color === 'string' ? { color: data.color } : {})
    });
    if (typeof data?.name === 'string' && data.name !== circle.name && mealsTableId) {
      const meals = await listAllRows<MealRow>(apiKey, mealsTableId, [Query.equal('circle', circle.name)]);
      await Promise.all(meals.filter((meal) => mealBelongsToCircle(meal, circle)).map((meal) =>
        // Renaming a group advances $updatedAt. Keep public recipes in the current empty-circle format.
        updateRow(apiKey, mealsTableId!, meal.$id, { circle: mealAccess(meal).isPrivate ? data.name : '' })
      ));
    }
    return updated;
  }

  if (operation === 'list-circle-members') {
    if (!circlesTableId || !notificationsTableId) return [];
    const circleId = String(args.circleId || '');
    const circle = await getAccessibleCircle(apiKey, jwt, userId, circleId);
    const membershipsPath = withQueries(`/teams/${pathPart(circleId)}/memberships`, [Query.limit(100)]);
    const { memberships } = await appwriteRequest<{ memberships: Membership[] }>(membershipsPath, { apiKey });
    const invitations = await listAllRows<Row>(apiKey, notificationsTableId, [
      Query.equal('senderId', circle.ownerId), Query.equal('circleId', circleId)
    ]).catch(() => [] as Row[]);
    const members = await profilesForMemberships(apiKey, memberships, invitations.filter((row) => row.type === 'group-invite'));
    if (!members.some((member) => member.userId === circle.ownerId)) {
      const owner = profilesTableId ? await getRowOrNull<ProfileRow>(apiKey, profilesTableId, circle.ownerId) : null;
      members.unshift({ id: '', userId: circle.ownerId, username: owner?.username || normalizeUsername(circle.ownerId), displayName: owner?.displayName || circle.ownerId, isAdmin: true, isPending: false });
    }
    return members.sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || a.username.localeCompare(b.username));
  }

  if (operation === 'remove-circle-member') {
    if (!circlesTableId || !mealsTableId || !ratingsTableId) throw Object.assign(new Error('Group sharing is not configured.'), { status: 503 });
    const circleId = String(args.circleId || '');
    const circle = await ownedCircle(apiKey, userId, circleId);
    const membershipId = String(args.membershipId || '');
    const membershipsPath = withQueries(`/teams/${pathPart(circleId)}/memberships`, [Query.limit(100)]);
    const { memberships } = await appwriteRequest<{ memberships: Membership[] }>(membershipsPath, { apiKey });
    const target = memberships.find((membership) => membership.$id === membershipId);
    if (!target) throw Object.assign(new Error('That group member could not be found.'), { status: 404 });
    if (target.userId === circle.ownerId) throw Object.assign(new Error('The group admin cannot be removed.'), { status: 400 });
    await appwriteRequest(`/teams/${pathPart(circleId)}/memberships/${pathPart(membershipId)}`, { method: 'DELETE', apiKey });
    return { success: true };
  }

  if (operation === 'delete-circle') {
    if (!circlesTableId) return null;
    const circleId = String(args.circleId || '');
    await ownedCircle(apiKey, userId, circleId);
    const team = await appwriteRequest(`/teams/${pathPart(circleId)}`, { method: 'DELETE', apiKey }).catch(() => null);
    await deleteRow(apiKey, circlesTableId, circleId);
    return { cleanupError: null, team };
  }

  if (operation === 'invite-circle-member') {
    if (!circlesTableId || !profilesTableId || !notificationsTableId || !mealsTableId) {
      throw Object.assign(new Error('Group invites are not configured.'), { status: 503 });
    }
    const circleId = String(args.circleId || '');
    const circle = await ownedCircle(apiKey, userId, circleId);
    const username = normalizeUsername(String(args.username || ''));
    const profileResponse = await listRows<ProfileRow>(apiKey, profilesTableId, [Query.equal('username', username), Query.limit(1)]);
    const profile = profileResponse.rows[0];
    if (!profile) throw Object.assign(new Error(`No RateMyPlate user was found for @${username}.`), { status: 404 });
    if (profile.$id === userId) throw Object.assign(new Error('You are already a member of this group.'), { status: 400 });
    const membershipsPath = withQueries(`/teams/${pathPart(circleId)}/memberships`, [Query.limit(100)]);
    const listed = await appwriteRequest<{ memberships: Membership[] }>(membershipsPath, { apiKey });
    let membership = listed.memberships.find((item) => item.userId === profile.$id) ?? null;
    if (!membership) {
      const created = await appwriteRequest<Membership>(`/teams/${pathPart(circleId)}/memberships`, {
        method: 'POST', apiKey,
        body: { roles: ['member'], userId: profile.$id, name: profile.displayName, url: String(args.origin || '') }
      });
      membership = created;
    }
    await updateRow(apiKey, circlesTableId, circleId, undefined, circlePermissions(userId, circleId));
    const notification = await createRow<Row>(apiKey, notificationsTableId, ID.unique(), {
      recipientId: profile.$id,
      type: 'group-invite',
      senderId: userId,
      senderName: String(args.inviterName || user.name),
      circleId,
      circleName: circle.name,
      membershipId: membership.$id,
      read: false
    }, notificationPermissions(profile.$id, userId));
    return { profile, membership, notification };
  }

  if (operation === 'list-meals') {
    if (!mealsTableId) return [];
    const meals = await listVisibleMeals(apiKey, jwt, userId, String(args.profileId || '') || undefined);
    if (!args.includeRatings || !ratingsTableId) return meals;

    // Load ratings for the already-authorized dishes in batches to keep query URLs short.
    const ratingsByMeal = new Map<string, MealRatingRow[]>();
    for (let start = 0; start < meals.length; start += 25) {
      const ids = meals.slice(start, start + 25).map((meal) => meal.$id);
      const ratings = await listAllRows<MealRatingRow>(apiKey, ratingsTableId, [
        Query.equal('mealId', ids),
        Query.orderDesc('$createdAt')
      ]);
      for (const rating of ratings) {
        const group = ratingsByMeal.get(rating.mealId);
        if (group) group.push(rating);
        else ratingsByMeal.set(rating.mealId, [rating]);
      }
    }
    return meals.map((meal) => ({ ...meal, ratings: ratingsByMeal.get(meal.$id) ?? [] }));
  }

  if (operation === 'list-ratings') {
    if (!mealsTableId || !ratingsTableId) return [];
    const mealId = String(args.mealId || '');
    const meal = await getRow<MealRow>(apiKey, mealsTableId, mealId);
    if (!await canAccessMeal(apiKey, jwt, userId, meal)) throw Object.assign(new Error('You do not have access to those ratings.'), { status: 403 });
    const result = await listAllRows<Row>(apiKey, ratingsTableId, [Query.equal('mealId', mealId), Query.orderDesc('$createdAt')]);
    return result;
  }

  if (operation === 'migrate-meal-permissions') {
    // Older clients still invoke this operation. Existing grants are authoritative.
    return null;
  }

  if (operation === 'create-meal') {
    if (!mealsTableId) return null;
    const meal = args.meal as Record<string, unknown>;
    const sharing = await resolveMealSharing(apiKey, jwt, userId, meal);
    const permissions = mealPermissions(userId, sharing.groupIds, sharing.isPrivate);
    const profile = profilesTableId ? await getRowOrNull<ProfileRow>(apiKey, profilesTableId, userId) : null;
    let imageId = '';
    if (file) imageId = (await uploadFile(apiKey, file, mealPermissions(userId))).$id;
    onMealSave?.();
    const data = {
      name: String(meal.name || ''),
      date: String(meal.date || ''),
      recipe: String(meal.recipe || ''),
      note: String(meal.note || ''),
      circle: sharing.circle,
      imageId,
      addedBy: profile?.displayName || user.name,
      ownerId: userId,
      dietaryTags: Array.isArray(meal.dietaryTags) ? meal.dietaryTags : []
    };
    const rowId = ID.unique();
    try {
      const created = await createRow<MealRow>(apiKey, mealsTableId, rowId, data, permissions);
      if (!sharing.isPrivate) await notifyFollowersAboutRecipe(apiKey, created, data.addedBy);
      return created;
    } catch (error) {
      if (String((error as Error).message).toLowerCase().includes('dietarytags')) {
        const { dietaryTags: _tags, ...legacyData } = data;
        const created = await createRow<MealRow>(apiKey, mealsTableId, rowId, legacyData, permissions);
        if (!sharing.isPrivate) await notifyFollowersAboutRecipe(apiKey, created, data.addedBy);
        return created;
      }
      if (imageId) await deleteFile(apiKey, imageId).catch(() => undefined);
      throw error;
    }
  }

  if (operation === 'update-meal') {
    if (!mealsTableId) return null;
    const mealId = String(args.mealId || '');
    const existing = await getRow<MealRow>(apiKey, mealsTableId, mealId);
    if (existing.ownerId !== userId) throw Object.assign(new Error('You can only edit your own meals.'), { status: 403 });
    const data = args.data as Record<string, unknown>;
    const sharing = await resolveMealSharing(apiKey, jwt, userId, data, existing);
    const before = mealAccess(existing);
    const permissions = mealPermissions(userId, sharing.groupIds, sharing.isPrivate);
    if (before.isPrivate !== sharing.isPrivate ||
      before.groupIds.length !== sharing.groupIds.length ||
      before.groupIds.some((id) => !sharing.groupIds.includes(id))) {
      await restrictMealAssets(apiKey, existing);
    }
    const imageId = file ? (await uploadFile(apiKey, file, mealPermissions(userId))).$id : undefined;
    onMealSave?.();
    const allowedFields = ['name', 'date', 'recipe', 'note', 'circle', 'dietaryTags'];
    const updateData = Object.fromEntries(Object.entries(data).filter(([key]) => allowedFields.includes(key)));
    updateData.circle = sharing.circle;
    if (imageId) updateData.imageId = imageId;
    try {
      const updated = await updateRow(apiKey, mealsTableId, mealId, updateData, permissions);
      if (before.isPrivate && !sharing.isPrivate) {
        await notifyFollowersAboutRecipe(apiKey, updated as MealRow, String(updated.addedBy || existing.addedBy || user.name));
      }
      if (imageId && existing.imageId) await deleteFile(apiKey, existing.imageId).catch(() => undefined);
      return updated;
    } catch (error) {
      if (String((error as Error).message).toLowerCase().includes('dietarytags') && 'dietaryTags' in updateData) {
        delete updateData.dietaryTags;
        const updated = await updateRow(apiKey, mealsTableId, mealId, updateData, permissions);
        if (before.isPrivate && !sharing.isPrivate) {
          await notifyFollowersAboutRecipe(apiKey, updated as MealRow, String(updated.addedBy || existing.addedBy || user.name));
        }
        if (imageId && existing.imageId) await deleteFile(apiKey, existing.imageId).catch(() => undefined);
        return updated;
      }
      if (imageId) await deleteFile(apiKey, imageId).catch(() => undefined);
      throw error;
    }
  }

  if (operation === 'delete-meal') {
    if (!mealsTableId) return null;
    const mealId = String(args.mealId || '');
    const meal = await getRow<MealRow>(apiKey, mealsTableId, mealId);
    if (meal.ownerId !== userId) throw Object.assign(new Error('You can only delete your own meals.'), { status: 403 });
    await deleteRow(apiKey, mealsTableId, mealId);
    if (meal.imageId) await deleteFile(apiKey, meal.imageId).catch(() => undefined);
    return { success: true };
  }

  if (operation === 'unassign-meals') {
    if (!mealsTableId) return null;
    const groupId = String(args.groupId || '');
    const available = await getCirclesForUser(apiKey, jwt, userId);
    const circle = available.find((item) => groupId ? item.$id === groupId : item.name === args.groupName);
    if (!circle || circle.ownerId !== userId) throw Object.assign(new Error('Only the group admin can unassign its meals.'), { status: 403 });
    const meals = await listVisibleMeals(apiKey, jwt, userId);
    await Promise.all(meals.filter((meal) => mealBelongsToCircle(meal, circle)).map(async (meal) => {
      const { groupIds, isPrivate } = mealAccess(meal);
      const remaining = groupIds.filter((id) => id !== circle.$id);
      await restrictMealAssets(apiKey, meal);
      const legacyName = meal.circle === circle.name
        ? available.find((group) => group.$id === remaining[0])?.name ?? ''
        : meal.circle;
      await updateRow(apiKey, mealsTableId!, meal.$id, { circle: legacyName }, mealPermissions(meal.ownerId, remaining, isPrivate));
    }));
    return null;
  }

  if (operation === 'upsert-rating') {
    if (!mealsTableId || !ratingsTableId) return null;
    const mealId = String(args.mealId || '');
    const meal = await getRow<MealRow>(apiKey, mealsTableId, mealId);
    if (!await canAccessMeal(apiKey, jwt, userId, meal)) throw Object.assign(new Error('You do not have access to this meal.'), { status: 403 });
    const rating = args.rating as Record<string, unknown>;
    const existing = await listRows<Row>(apiKey, ratingsTableId, [Query.equal('mealId', mealId), Query.equal('ownerId', userId), Query.limit(1)]);
    const profile = profilesTableId ? await getRowOrNull<ProfileRow>(apiKey, profilesTableId, userId) : null;
    const data: Record<string, unknown> = {
      mealId,
      value: Math.round(Number(rating.value)),
      valueHalf: Math.round(Number(rating.value) * 2),
      name: profile?.displayName || user.name,
      initials: String(rating.initials || user.name.slice(0, 2).toUpperCase()),
      color: String(rating.color || '#90a98c'),
      ownerId: userId,
      review: String(rating.review || '').trim()
    };
    const write = (value: Record<string, unknown>) => existing.rows[0]
      ? updateRow(apiKey, ratingsTableId, existing.rows[0].$id, value, mealPermissions(userId))
      : createRow(apiKey, ratingsTableId, ID.unique(), value, mealPermissions(userId));
    const variant = { ...data };
    while (true) {
      try {
        const saved = await write(variant);
        return saved;
      } catch (error) {
        const message = String((error as Error).message).toLowerCase();
        if (/\breview\b/.test(message) && /unknown|not found|does not exist/.test(message) && 'review' in variant) {
          delete variant.review;
          continue;
        }
        if (message.includes('valuehalf') && 'valueHalf' in variant) {
          if (!Number.isInteger(Number(rating.value))) {
            throw new Error('This Ratings table is missing the valueHalf column, so it cannot save half-star ratings.');
          }
          delete variant.valueHalf;
          continue;
        }
        throw error;
      }
    }
  }

  if (operation === 'upload-profile-image') {
    if (!file) throw Object.assign(new Error('Choose an image first.'), { status: 400 });
    const permissions = [Permission.read(Role.user(userId)), Permission.update(Role.user(userId)), Permission.delete(Role.user(userId))];
    return uploadFile(apiKey, file, permissions);
  }

  throw Object.assign(new Error('Unsupported data operation.'), { status: 400 });
}

function streamMealSave(save: (onMealSave: () => void) => Promise<unknown>) {
  const encoder = new TextEncoder();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: MealSaveEvent<unknown>) => {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      };
      try {
        const result = await save(() => send({ type: 'saving-meal' }));
        send({ type: 'result', result });
      } catch (error) {
        send({
          type: 'error',
          error: (error as AppwriteError).message || 'Private Appwrite operation failed.'
        });
      } finally {
        if (!cancelled) controller.close();
      }
    },
    cancel() {
      cancelled = true;
    }
  });
  return new Response(body, {
    headers: { 'Content-Type': mealSaveStreamType, 'Cache-Control': 'no-store, no-transform' }
  });
}

export const POST: RequestHandler = async (event) => {
  try {
    const origin = event.request.headers.get('origin');
    if (origin && origin !== new URL(event.request.url).origin) {
      throw Object.assign(new Error('Cross-origin request rejected.'), { status: 403 });
    }
    const apiKey = runtimeKey(event);
    requireConfig(apiKey);
    const jwt = event.request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) throw Object.assign(new Error('Sign in to continue.'), { status: 401 });
    const user = await currentUser(jwt);
    const contentType = event.request.headers.get('content-type') || '';
    let operation = '';
    let args: Record<string, unknown> = {};
    let file: File | null = null;
    if (contentType.includes('multipart/form-data')) {
      const form = await event.request.formData();
      const payload = JSON.parse(String(form.get('payload') || '{}')) as { operation?: string; args?: Record<string, unknown> };
      operation = String(payload.operation || '');
      args = payload.args || {};
      const candidate = form.get('file');
      if (candidate instanceof File) file = candidate;
    } else {
      const payload = await event.request.json() as { operation?: string; args?: Record<string, unknown> };
      operation = String(payload.operation || '');
      args = payload.args || {};
    }
    if (file && (operation === 'create-meal' || operation === 'update-meal')
      && event.request.headers.get('Accept') === mealSaveStreamType) {
      return streamMealSave((onMealSave) =>
        handleOperation(operation, args, file, user, jwt, apiKey!, onMealSave)
      );
    }
    const result = await handleOperation(operation, args, file, user, jwt, apiKey!);
    return json({ result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const appwriteError = error as AppwriteError;
    return json({ error: appwriteError.message || 'Private Appwrite operation failed.' }, {
      status: appwriteError.status || 500,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
};

/** Serve private image bytes through the authenticated, same-origin Worker. */
export const GET: RequestHandler = async (event) => {
  try {
    const origin = event.request.headers.get('origin');
    if (origin && origin !== new URL(event.request.url).origin) {
      throw Object.assign(new Error('Cross-origin request rejected.'), { status: 403 });
    }

    const apiKey = runtimeKey(event);
    requireConfig(apiKey);
    if (!bucketId) throw Object.assign(new Error('Image storage is not configured.'), { status: 503 });
    const jwt = event.request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) throw Object.assign(new Error('Sign in to continue.'), { status: 401 });
    const user = await currentUser(jwt);
    const fileId = event.url.searchParams.get('fileId')?.trim();
    if (!fileId) throw Object.assign(new Error('An image ID is required.'), { status: 400 });

    const file = await appwriteRequest<StoredFile>(
      `/storage/buckets/${pathPart(bucketId)}/files/${pathPart(fileId)}`,
      { apiKey }
    );
    const mealId = event.url.searchParams.get('mealId')?.trim();
    let canRead: boolean;
    if (mealId) {
      const meal = mealsTableId ? await getRowOrNull<MealRow>(apiKey!, mealsTableId, mealId) : null;
      canRead = meal?.imageId === fileId && await canAccessMeal(apiKey!, jwt, user.$id, meal);
    } else {
      // Older recipe clients and profile photos still use standalone file grants.
      canRead = file.$permissions?.includes(Permission.read(Role.user(user.$id))) ?? false;
      if (!canRead) {
        const memberships = await userTeams(jwt);
        canRead = memberships.teams.some((team) => file.$permissions?.includes(Permission.read(Role.team(team.$id))));
      }
    }
    if (!canRead) {
      throw Object.assign(new Error('Image not found.'), { status: 404 });
    }

    const imageResponse = await fetch(
      `${endpoint}/storage/buckets/${pathPart(bucketId)}/files/${pathPart(fileId)}/view`,
      { headers: { 'X-Appwrite-Project': projectId!, 'X-Appwrite-Key': apiKey! } }
    );
    if (!imageResponse.ok) {
      throw Object.assign(new Error('Unable to load this image.'), { status: imageResponse.status });
    }
    const upstreamType = imageResponse.headers.get('content-type') || '';
    const contentType = upstreamType.toLowerCase().startsWith('image/')
      ? upstreamType
      : file.mimeType || upstreamType || 'application/octet-stream';
    if (!contentType.toLowerCase().startsWith('image/')) {
      throw Object.assign(new Error('This file is not an image.'), { status: 415 });
    }
    return new Response(await imageResponse.arrayBuffer(), {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Vary': 'Authorization'
      }
    });
  } catch (error) {
    const appwriteError = error as AppwriteError;
    return json({ error: appwriteError.message || 'Private image request failed.' }, {
      status: appwriteError.status || 500,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
};
