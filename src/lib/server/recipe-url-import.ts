import type { RecipeImportLanguage } from '$lib/recipe-import';
import { jsonRecord, parsePageJson, readCaptionTrack, readEmbedCaption, readRecipePage } from './recipe-page-content';
import { readMediaBytes, readPublicResource, fetchPublicRecipeResource, publicRecipeUrl } from './recipe-public-fetch';
import type { RecipePhotoCandidate } from './recipe-photo';

const htmlOptions = {
  accept: 'text/html, application/xhtml+xml',
  contentType: /^(?:text\/html|application\/xhtml\+xml)\b/i,
  maxBytes: 1200 * 1024
};
const embedOptions = {
  accept: 'application/json',
  contentType: /^application\/(?:[\w.+-]+\+)?json\b/i,
  maxBytes: 96 * 1024
};
const captionOptions = {
  accept: 'text/vtt, application/json, application/x-subrip, application/ttml+xml, text/plain',
  contentType: /^(?:text\/(?:vtt|plain)|application\/(?:x-subrip|(?:[\w.+-]+\+)?json|ttml\+xml|octet-stream))\b/i,
  maxBytes: 128 * 1024
};

type SocialPlatform = 'instagram' | 'tiktok';

function onDomain(hostname: string, domain: string) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function socialPlatform(url: URL): SocialPlatform | undefined {
  if (onDomain(url.hostname, 'instagram.com')) return 'instagram';
  if (onDomain(url.hostname, 'tiktok.com')) return 'tiktok';
}

function socialPostUrl(url: URL, platform: SocialPlatform) {
  if (platform === 'instagram') {
    const post = url.pathname.match(/^\/(?:p|reels?|tv)\/[a-z\d_-]+\/?$/i)?.[0];
    if (!post) return null;
    return new URL(post.replace(/^\/reels\//i, '/reel/').replace(/\/?$/, '/'), 'https://www.instagram.com');
  }
  if (!/^\/@[^/]+\/(?:video|photo)\/\d+\/?$/.test(url.pathname)) return null;
  return new URL(url.pathname.replace(/\/$/, ''), 'https://www.tiktok.com');
}

function isSocialAsset(hostname: string, platform: SocialPlatform) {
  const domains = platform === 'instagram'
    ? ['instagram.com', 'cdninstagram.com', 'fbcdn.net']
    : ['tiktok.com', 'tiktokcdn.com', 'tiktokcdn-eu.com', 'tiktokcdn-us.com', 'byteoversea.com', 'ibytedtos.com'];
  return domains.some((domain) => onDomain(hostname, domain));
}

function photoCandidate(content: ReturnType<typeof readRecipePage>, page: URL, platform?: SocialPlatform): RecipePhotoCandidate | undefined {
  const url = content.image && publicRecipeUrl(content.image, page, 8192);
  const allowedHost = platform ? (hostname: string) => isSocialAsset(hostname, platform) : undefined;
  if (!url || (allowedHost && !allowedHost(url.hostname))) return;
  return { url, needsReview: content.imageNeedsReview, allowedHost };
}

async function optionalRead(url: URL, signal: AbortSignal, options: Parameters<typeof fetchPublicRecipeResource>[2]) {
  try {
    return await fetchPublicRecipeResource(url, signal, options);
  } catch {
    return null;
  }
}

async function socialEmbed(url: URL, platform: SocialPlatform, signal: AbortSignal) {
  const endpoint = new URL(platform === 'instagram'
    ? 'https://graph.facebook.com/v27.0/instagram_oembed'
    : 'https://www.tiktok.com/oembed');
  endpoint.searchParams.set('url', url.href);
  if (platform === 'instagram') endpoint.searchParams.set('omitscript', 'true');
  const result = await optionalRead(endpoint, signal, {
    ...embedOptions, allowedHost: (hostname) => hostname === endpoint.hostname
  });
  const data = jsonRecord(parsePageJson(result?.text ?? ''));
  const caption = typeof data?.html === 'string' ? readEmbedCaption(data.html) : '';
  return caption || (typeof data?.title === 'string' ? data.title.trim().slice(0, 4500) : '');
}

async function socialTranscript(page: ReturnType<typeof readRecipePage>, url: URL, platform: SocialPlatform,
  language: RecipeImportLanguage, signal: AbortSignal) {
  if (page.transcript) return page.transcript;
  const score = (track: (typeof page.tracks)[number]) => {
    const code = track.language?.toLowerCase();
    const preferred = language !== 'original' && (code?.startsWith(language) || (language === 'de' && code?.startsWith('ger')));
    return Number(preferred) * 2 + Number(track.format === 'webvtt' || track.format === 'srt');
  };
  const visited = new Set<string>();
  for (const track of page.tracks.sort((a, b) => score(b) - score(a))) {
    const trackUrl = publicRecipeUrl(track.url, url, 8192);
    if (!trackUrl || visited.has(trackUrl.href) || !isSocialAsset(trackUrl.hostname, platform)) continue;
    visited.add(trackUrl.href);
    const result = await optionalRead(trackUrl, signal, {
      ...captionOptions, allowedHost: (hostname) => isSocialAsset(hostname, platform)
    });
    const transcript = result && readCaptionTrack(result.text);
    if (transcript) return transcript;
    if (visited.size >= 3 || signal.aborted) break;
  }
  return '';
}

type Transcriber = (audio: string) => Promise<unknown>;

export function instagramVideo(html: string) {
  // The embed stores its media metadata inside a second JSON string.
  const escaped = html.match(/\\"video_url\\"\s*:\s*\\"([^"]{1,16000})\\"/)?.[1];
  if (!escaped) return null;
  const decoded = parsePageJson('"' + escaped + '"');
  const media = typeof decoded === 'string' && parsePageJson('"' + decoded + '"');
  const url = typeof media === 'string' && publicRecipeUrl(media, undefined, 8192);
  return url && url.protocol === 'https:' && isSocialAsset(url.hostname, 'instagram') ? url : null;
}

async function reelTranscript(url: URL, signal: AbortSignal, transcribe: Transcriber) {
  const maxBytes = 16 * 1024 * 1024;
  try {
    const audio = await readPublicResource(url, AbortSignal.any([signal, AbortSignal.timeout(15000)]), {
      accept: 'video/mp4',
      contentType: /^video\/mp4\b/i,
      maxBytes,
      allowedHost: (host) => isSocialAsset(host, 'instagram')
    }, async (response) => {
      const bytes = await readMediaBytes(response, maxBytes);
      if (!bytes) return;
      const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
      if (buffer.toString('ascii', 4, 8) === 'ftyp') return buffer.toString('base64');
    });
    if (!audio || signal.aborted) return '';
    const result = jsonRecord(await transcribe(audio));
    return typeof result?.text === 'string' ? result.text.trim().slice(0, 6500) : '';
  } catch {
    console.warn('Instagram transcription unavailable');
    return '';
  }
}

export async function fetchRecipeUrl(url: URL, language: RecipeImportLanguage, signal: AbortSignal, transcribe?: Transcriber) {
  const pageSignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  const platform = socialPlatform(url);
  const postUrl = platform && socialPostUrl(url, platform);
  const allowedHost = platform ? (hostname: string) => onDomain(hostname, `${platform}.com`) : undefined;
  const [page, instagramEmbedPage] = await Promise.all([
    optionalRead(postUrl || url, pageSignal, { ...htmlOptions, allowedHost }),
    platform === 'instagram' && postUrl
      ? optionalRead(new URL('embed/captioned/', postUrl), pageSignal, { ...htmlOptions, allowedHost })
      : null
  ]);

  if (!platform) {
    if (!page) return null;
    const redirectedPlatform = socialPlatform(page.url);
    if (redirectedPlatform) return fetchRecipeUrl(page.url, language, signal, transcribe);
    const content = readRecipePage(page.text);
    return { source: url.href, text: content.text, photo: photoCandidate(content, page.url) };
  }

  const canonicalUrl = postUrl || (page && socialPostUrl(page.url, platform));
  if (!canonicalUrl) return null;
  const videoId = platform === 'tiktok' ? canonicalUrl.pathname.split('/').pop() : undefined;
  const content = readRecipePage(page?.text ?? '', platform, videoId);
  const embedCaption = instagramEmbedPage ? readEmbedCaption(instagramEmbedPage.text) : '';
  const caption = embedCaption || content.text;
  const fallbackSignal = AbortSignal.any([signal, AbortSignal.timeout(5500)]);
  const [fallbackCaption, trackText] = await Promise.all([
    caption ? '' : socialEmbed(canonicalUrl, platform, fallbackSignal),
    socialTranscript(content, page?.url ?? canonicalUrl, platform, language, fallbackSignal)
  ]);
  let transcript = trackText;
  if (!transcript && transcribe && instagramEmbedPage) {
    const video = instagramVideo(instagramEmbedPage.text);
    if (video) transcript = await reelTranscript(video, signal, transcribe);
  }
  signal.throwIfAborted();
  if (!page && !caption && !fallbackCaption && !transcript) return null;
  return {
    source: canonicalUrl.href,
    text: [caption || fallbackCaption, transcript].filter(Boolean).join('\n\n'),
    photo: photoCandidate(content, canonicalUrl, platform)
  };
}
