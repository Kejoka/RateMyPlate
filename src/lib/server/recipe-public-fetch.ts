import { recipeImportUrlMaxLength } from '$lib/recipe-import';

const localDomain = /(?:^|\.)(?:localhost|local|localdomain|internal|home|lan|onion|test|invalid)$/i;
const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export function publicRecipeUrl(input: string, base?: URL, maxLength = recipeImportUrlMaxLength) {
  if (input.length > maxLength || /[\u0000-\u0020\u007f]/.test(input)) return null;
  try {
    const url = new URL(input, base);
    const hostname = url.hostname.replace(/\.$/, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port
      || hostname.length > 253 || !dnsName.test(hostname) || localDomain.test(hostname)) return null;
    url.hostname = hostname;
    url.hash = '';
    return url.href.length <= maxLength ? url : null;
  } catch {
    return null;
  }
}

async function localPublicDispatcher() {
  const [{ Agent }, { lookup }, { default: ipaddr }] = await Promise.all([
    import('undici'), import('node:dns'), import('ipaddr.js')
  ]);
  // Node's fetch can reach the developer's local network. Validate the DNS answers used by the socket itself.
  return new Agent({
    connect: {
      lookup(hostname, options, callback) {
        lookup(hostname, { ...options, all: true }, (error, addresses) => {
          if (error || !addresses.length || addresses.some(({ address }) => ipaddr.process(address).range() !== 'unicast')) {
            callback(error ?? new Error('Public address required'), '', 0);
          } else if (options.all) {
            callback(null, addresses);
          } else {
            callback(null, addresses[0].address, addresses[0].family);
          }
        });
      }
    }
  });
}

async function readLimitedBody(response: Response, maxBytes: number) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      const remaining = maxBytes - bytes;
      text += decoder.decode(value.subarray(0, remaining), { stream: true });
      bytes += value.byteLength;
      if (bytes >= maxBytes) {
        await reader.cancel();
        return text + decoder.decode();
      }
    }
  } finally {
    reader.releaseLock();
  }
}

type PublicResourceOptions = {
  accept: string;
  contentType: RegExp;
  maxBytes: number;
  allowedHost?: (hostname: string) => boolean;
};

export async function fetchPublicRecipeResource(initialUrl: URL, signal: AbortSignal, options: PublicResourceOptions) {
  return readPublicResource(initialUrl, signal, options, async (response, url) => ({
    url, text: await readLimitedBody(response, options.maxBytes)
  }));
}

export async function readPublicResource<T>(initialUrl: URL, signal: AbortSignal, options: PublicResourceOptions,
  readBody: (response: Response, url: URL) => Promise<T>) {
  // Cloudflare and workerd enforce public-only fetch destinations. Vite uses the checked Node dispatcher.
  const dispatcher = import.meta.env.DEV ? await localPublicDispatcher() : undefined;
  let url = initialUrl;
  try {
    for (let redirects = 0; redirects <= 4; redirects++) {
      if (options.allowedHost && !options.allowedHost(url.hostname)) return null;
      const request = {
        headers: { Accept: options.accept }, redirect: 'manual' as const, signal, dispatcher
      };
      const response = await fetch(url, request);
      if (redirectStatuses.has(response.status)) {
        const location = response.headers.get('Location');
        await response.body?.cancel();
        const next = location && publicRecipeUrl(location, url, 8192);
        if (!next || (url.protocol === 'https:' && next.protocol !== 'https:')) return null;
        url = next;
        continue;
      }
      if (!response.ok || !options.contentType.test(response.headers.get('Content-Type') ?? '')) {
        await response.body?.cancel();
        return null;
      }
      try {
        return await readBody(response, url);
      } finally {
        if (response.body && !response.bodyUsed) await response.body.cancel();
      }
    }
    return null;
  } finally {
    await dispatcher?.destroy();
  }
}

export async function readMediaBytes(response: Response, maxBytes: number) {
  if (!response.body || Number(response.headers.get('Content-Length')) > maxBytes) return;
  const reader = response.body.getReader();
  const data = new Uint8Array(maxBytes);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > maxBytes) {
        await reader.cancel();
        return;
      }
      data.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return data.subarray(0, size);
}
