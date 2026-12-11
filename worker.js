import app from './.svelte-kit/cloudflare/_worker.js';

const dayMs = 24 * 60 * 60 * 1000;

/** @param {number} scheduledTime */
async function isLoginDay(scheduledTime) {
  const day = Math.floor(scheduledTime / dayMs);
  const dayInCycle = day % 11;
  if (dayInCycle === 0) return true;
  if (dayInCycle !== 5 && dayInCycle !== 6) return false;

  // Each 11-day cycle has one five-day gap and one six-day gap.
  // Hash the cycle so their order varies without storing scheduling state.
  const cycle = Math.floor(day / 11);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(cycle)));
  const midpoint = 5 + new Uint8Array(digest)[0] % 2;
  return dayInCycle === midpoint;
}

/**
 * @param {{
 *   APPWRITE_LOGIN_ENDPOINT?: string,
 *   APPWRITE_LOGIN_PROJECT_ID?: string,
 *   APPWRITE_LOGIN_EMAIL?: string,
 *   APPWRITE_LOGIN_PASSWORD?: string
 * }} env
 */
async function runScheduledLogin(env) {
  const {
    APPWRITE_LOGIN_ENDPOINT: endpoint,
    APPWRITE_LOGIN_PROJECT_ID: projectId,
    APPWRITE_LOGIN_EMAIL: email,
    APPWRITE_LOGIN_PASSWORD: password
  } = env;
  if (!endpoint || !projectId || !email || !password) {
    throw new Error('Scheduled Appwrite sign-in is missing its configuration or credentials.');
  }

  const sessionsUrl = `${endpoint.replace(/\/+$/, '')}/account/sessions`;
  const headers = { 'X-Appwrite-Project': projectId };
  const login = await fetch(`${sessionsUrl}/email`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });
  if (!login.ok) {
    await login.body?.cancel();
    throw new Error(`Scheduled Appwrite sign-in failed (HTTP ${login.status}).`);
  }

  const cookieName = `a_session_${projectId}=`;
  const cookie = login.headers.getAll('Set-Cookie')
    .map((header) => header.split(';', 1)[0].trim())
    .find((value) => value.startsWith(cookieName) && value.length > cookieName.length);
  await login.body?.cancel();
  if (!cookie) throw new Error('Appwrite did not return a session cookie to close.');

  const logout = await fetch(`${sessionsUrl}/current`, {
    method: 'DELETE',
    headers: { ...headers, Cookie: cookie },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });
  await logout.body?.cancel();
  if (!logout.ok) {
    throw new Error(`Scheduled Appwrite sign-in succeeded, but sign-out failed (HTTP ${logout.status}).`);
  }
  console.info('Scheduled Appwrite sign-in and sign-out completed.');
}

export default {
  fetch: app.fetch,
  /**
   * @param {{ scheduledTime: number }} controller
   * @param {Parameters<typeof runScheduledLogin>[0]} env
   */
  async scheduled(controller, env) {
    if (await isLoginDay(controller.scheduledTime)) {
      await runScheduledLogin(env);
    }
  }
};
