import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { TablesDB } from 'appwrite';

const config = {
  ENDPOINT: 'https://appwrite.test', PROJECT_ID: 'test', DATABASE_ID: 'db', STORAGE_BUCKET_ID: 'images',
  PROFILES_TABLE_ID: 'profiles', NOTIFICATIONS_TABLE_ID: 'notifications',
  MEALS_TABLE_ID: 'meals', RATINGS_TABLE_ID: 'ratings', CIRCLES_TABLE_ID: 'circles'
};
const vite = await createServer({
  configFile: false, envFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  resolve: { alias: { $lib: resolve('src/lib') } },
  define: Object.fromEntries(Object.entries(config).map(([key, value]) =>
    ['import.meta.env.VITE_APPWRITE_' + key, JSON.stringify(value)]))
});
after(() => vite.close());
const { GET, POST } = await vite.ssrLoadModule('/src/routes/api/private-data/+server.ts');

async function request(user, operation, args = {}, status = 200) {
  const request = new Request('https://example.test/api/private-data', {
    method: 'POST', headers: { authorization: 'Bearer ' + user, 'content-type': 'application/json' },
    body: JSON.stringify({ operation, args })
  });
  const response = await POST({ request, platform: { env: { APPWRITE_API_KEY: 'test' } } });
  const data = await response.json();
  assert.equal(response.status, status, data.error);
  return data.result;
}

function matches(row, { method, attribute, values }) {
  if (method === 'equal') return values.includes(row[attribute]);
  if (method === 'notEqual') return !values.includes(row[attribute]);
  if (method === 'or') return values.some((query) => matches(row, query));
  if (method === 'startsWith') return row[attribute].toLowerCase().startsWith(values[0].toLowerCase());
  return true;
}

function mockAppwrite(t) {
  const tables = {
    profiles: ['alice', 'bob', 'chris'].map(($id) => ({
      $id, username: $id, displayName: $id === 'bob' ? 'Robert' : $id, email: 'private@example.test'
    })),
    circles: [{ $id: 'club', ownerId: 'alice' }],
    notifications: [],
    meals: [
      { $id: 'public', ownerId: 'bob', $permissions: ['read("users")'] },
      { $id: 'group', ownerId: 'bob', circle: 'Club', $permissions: ['read("team:club")'] },
      { $id: 'private', ownerId: 'bob', $permissions: ['read("user:bob")'] },
      { $id: 'legacy', ownerId: 'bob' },
      { $id: 'unrelated', ownerId: 'alice', $permissions: ['read("users")'] }
    ],
    ratings: [{ $id: 'review', mealId: 'group' }]
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname, searchParams, origin } = new URL(url);
    assert.equal(origin, config.ENDPOINT);
    const viewer = new Headers(options.headers).get('X-Appwrite-JWT');
    if (pathname === '/account') return Response.json({ $id: viewer });
    if (pathname === '/teams') return Response.json({ teams: [] });
    if (pathname === '/storage/buckets/images/files/photo') return Response.json({ $id: 'photo' });
    if (pathname === '/storage/buckets/images/files/photo/view') {
      return new Response('photo', { headers: { 'content-type': 'image/jpeg' } });
    }
    const [, table, id] = pathname.match(/^\/tablesdb\/db\/tables\/(\w+)\/rows(?:\/([\w-]+))?$/);
    if (table === 'meals' && !id && !viewer) {
      assert.ok(new Headers(options.headers).get('X-Appwrite-Key'));
      assert.ok([...searchParams.values()].some((value) => JSON.parse(value).attribute === 'ownerId'));
    }
    const rows = tables[table];
    const body = options.body && JSON.parse(options.body);
    const row = rows.find((item) => item.$id === (id || body?.rowId));
    if (id && !row) return Response.json({}, { status: 404 });
    if (options.method === 'POST') {
      if (row) return Response.json({}, { status: 409 });
      const created = { $id: body.rowId, ...body.data, $permissions: body.permissions };
      rows.push(created);
      return Response.json(created);
    }
    if (options.method === 'DELETE') {
      rows.splice(rows.indexOf(row), 1);
      return new Response(null, { status: 204 });
    }
    if (options.method === 'PATCH') {
      Object.assign(row, body.data, { $updatedAt: '2026-12-13T10:00:00Z' });
      if (body.permissions) row.$permissions = body.permissions;
    }
    if (id) return Response.json(row);
    const queries = [...searchParams.values()].map((value) => JSON.parse(value));
    const offset = queries.find((q) => q.method === 'offset')?.values[0] ?? 0;
    const limit = queries.find((q) => q.method === 'limit')?.values[0] ?? 25;
    const filtered = rows.filter((item) => {
      if (table === 'meals' && viewer === 'chris' && item.$id === 'group') return false;
      return queries.every((query) => matches(item, query));
    });
    return Response.json({ rows: filtered.slice(offset, offset + limit) });
  });
  return tables;
}

test('discovery and profiles expose only public identity fields', async (t) => {
  mockAppwrite(t);
  const bob = { id: 'bob', userId: 'bob', username: 'bob', displayName: 'Robert' };
  for (const search of ['@BO', 'Rob']) {
    assert.deepEqual(await request('alice', 'discover-people', { search }), [bob]);
  }
  assert.deepEqual(await request('alice', 'discover-people', { search: '@alice' }), []);
  assert.deepEqual(await request('alice', 'get-profile', { targetId: 'bob' }), bob);
  await request('alice', 'get-profile', { targetId: '..' }, 400);
});

test('follows are directional, private to the participants and independent of read state', async (t) => {
  const { notifications } = mockAppwrite(t);
  const follow = { targetId: 'bob', following: true, senderId: 'chris' };
  await request('alice', 'set-follow', { ...follow, targetId: 'alice' }, 400);
  await request('alice', 'set-follow', { ...follow, targetId: 'unknown' }, 404);
  await request('alice', 'set-follow', follow);
  await request('alice', 'set-follow', follow);
  assert.equal(notifications.length, 1);
  const [notice] = await request('bob', 'list-notifications');
  assert.equal(notice.type, 'follow');
  assert.equal(notice.senderId, 'alice');
  const read = { notificationId: notice.$id };
  await request('chris', 'mark-notification-read', read, 403);
  await request('bob', 'mark-notification-read', read);
  assert.equal(notifications[0].read, true);
  assert.deepEqual(notifications[0].$permissions, ['read("user:alice")', 'read("user:bob")']);
  assert.deepEqual(await request('chris', 'list-connections', { userId: 'bob' }), { followers: [], following: [] });
  assert.equal((await request('bob', 'list-connections')).followers[0].id, 'alice');
  assert.equal((await request('alice', 'list-connections')).following[0].id, 'bob');
  await request('bob', 'set-follow', { targetId: 'alice', following: true });
  for (let i = 0; i < 2; i++) await request('alice', 'set-follow', { ...follow, following: false });
  assert.deepEqual((await request('bob', 'list-connections')).followers, []);
  assert.equal((await request('alice', 'list-connections')).followers[0].id, 'bob');
});

test('public recipes stay on profiles across group assignments', async (t) => {
  const { meals } = mockAppwrite(t);
  const recipe = meals.find((meal) => meal.$id === 'public');
  for (const grant of ['read("users")', 'read("any")']) {
    recipe.$permissions = ['read("team:club")', grant];
    for (const viewer of ['alice', 'chris']) {
      const rows = await request(viewer, 'list-meals', { profileId: 'bob', includeRatings: true });
      assert.deepEqual(rows.map((row) => row.$id), ['public']);
    }
  }
});

test('a shared group recipe appears on its author’s profile even for nonmembers', async (t) => {
  const { meals } = mockAppwrite(t);
  meals.find((meal) => meal.$id === 'group').circle = '';
  const ids = async (viewer) => (await request(viewer, 'list-meals', {
    profileId: 'bob', includeRatings: true
  })).map((meal) => meal.$id);
  assert.deepEqual(await ids('alice'), ['public', 'group']);
  assert.deepEqual(await ids('chris'), ['public', 'group']);
  assert.deepEqual((await request('chris', 'list-ratings', { mealId: 'group' })).map((r) => r.$id), ['review']);
});

test('named groups saved before the Private option are visible to nonfollowers until marked private', async (t) => {
  const { meals } = mockAppwrite(t);
  const group = meals.find((meal) => meal.$id === 'group');
  Object.assign(group, {
    circle: 'Dinner', imageId: 'photo',
    $createdAt: '2026-11-30T20:50:00Z', $updatedAt: '2026-11-30T21:46:00.000+00:00',
    $permissions: ['read("user:bob")', 'update("user:bob")', 'delete("user:bob")', 'read("team:club")']
  });
  meals.find((meal) => meal.$id === 'private').$updatedAt = group.$updatedAt;
  const profile = () => request('chris', 'list-meals', { profileId: 'bob', includeRatings: true });
  const photo = () => {
    const url = new URL('https://example.test/api/private-data?mealId=group&fileId=photo');
    const request = new Request(url, { headers: { authorization: 'Bearer chris' } });
    return GET({ request, url, platform: { env: { APPWRITE_API_KEY: 'test' } } });
  };
  const rows = await profile();
  assert.deepEqual(rows.map((row) => row.$id), ['public', 'group']);
  assert.deepEqual(rows[1].ratings.map((rating) => rating.$id), ['review']);
  assert.equal((await photo()).status, 200);

  // An older recipe can still be marked Private after the feature shipped.
  await request('bob', 'update-meal', { mealId: 'group', data: { isPrivate: true } });
  assert.deepEqual((await profile()).map((row) => row.$id), ['public']);
  assert.equal((await photo()).status, 404);
  await request('chris', 'list-ratings', { mealId: 'group' }, 403);
});

test('a follow and group access never expose private recipes on another profile', async (t) => {
  mockAppwrite(t);
  await request('alice', 'set-follow', { targetId: 'bob', following: true });
  const ids = async (viewer, profileId) => (await request(viewer, 'list-meals', {
    profileId, includeRatings: true
  })).map((meal) => meal.$id);
  assert.deepEqual(await ids('alice'), ['public', 'group', 'unrelated']);
  assert.deepEqual(await ids('alice', 'bob'), ['public']);
  assert.deepEqual(await ids('chris', 'bob'), ['public']);
  assert.deepEqual(await ids('bob', 'bob'), ['public', 'group', 'private', 'legacy']);
  await request('chris', 'list-ratings', { mealId: 'group' }, 403);
});

test('followers include older connections outside the notification preview', async (t) => {
  const { profiles, notifications } = mockAppwrite(t);
  for (let i = 0; i < 105; i++) {
    const id = 'follower' + i;
    profiles.push({ $id: id, username: id, displayName: id });
    notifications.push({ $id: id, senderId: id, recipientId: 'alice', type: 'follow' });
  }
  assert.equal((await request('alice', 'list-notifications')).length, 50);
  assert.equal((await request('alice', 'list-connections')).followers.length, 105);
});

test('the development SDK also excludes private group recipes before loading ratings', async (t) => {
  const { meals } = mockAppwrite(t);
  const client = await vite.ssrLoadModule('/src/lib/appwrite.ts');
  const ratings = [];
  t.mock.method(TablesDB.prototype, 'listRows', async ({ tableId, queries }) => {
    if (tableId === 'meals') return { rows: meals };
    assert.equal(tableId, 'ratings');
    ratings.push(JSON.parse(queries[0]).values[0]);
    return { rows: [] };
  });
  const result = await client.listAppwriteMeals('alice', [{ id: 'club' }], 'bob');
  assert.deepEqual(result.map((meal) => meal.id), ['public']);
  assert.deepEqual(ratings, ['public']);
  meals.find((meal) => meal.$id === 'group').$updatedAt = '2026-11-30T21:46:00Z';
  const legacy = await client.listAppwriteMeals('chris', [], 'bob');
  assert.deepEqual(legacy.map((meal) => [meal.id, meal.isPrivate]), [['public', false], ['group', false]]);
  Object.assign(meals.find((meal) => meal.$id === 'group'), { circle: '', $updatedAt: '2026-12-13T10:00:00Z' });
  const shared = await client.listAppwriteMeals('chris', [], 'bob');
  assert.deepEqual(shared.map((meal) => meal.id), ['public', 'group']);
});
