import type { RecipeImportLanguage } from '$lib/recipe-import';
import { jsonRecord, parsePageJson, readCaptionTrack, readEmbedCaption, readRecipePage } from './recipe-page-content';
import { fetchPublicRecipeResource, publicRecipeUrl } from './recipe-public-fetch';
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
    if (trackUrl && /\.(?:mp4|webm|mov|m4v|m3u8|mpd)$/i.test(trackUrl.pathname)) continue;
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

export async function fetchRecipeUrl(url: URL, language: RecipeImportLanguage, signal: AbortSignal) {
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
    if (redirectedPlatform) return fetchRecipeUrl(page.url, language, signal);
    const content = readRecipePage(page.text);
    return { source: url.href, text: content.text, photo: photoCandidate(content, page.url) };
  }

  const canonicalUrl = postUrl || (page && socialPostUrl(page.url, platform));
  if (!canonicalUrl) return null;
  const videoId = platform === 'tiktok' ? canonicalUrl.pathname.split('/').pop() : undefined;
  const content = readRecipePage(page?.text ?? '', platform, videoId);
  let caption = content.text;
  if (instagramEmbedPage) {
    const embed = readRecipePage(instagramEmbedPage.text, 'instagram');
    caption = readEmbedCaption(instagramEmbedPage.text) || caption || embed.text;
    content.transcript ||= embed.transcript;
    content.tracks.push(...embed.tracks);
  }
  const fallbackSignal = AbortSignal.any([signal, AbortSignal.timeout(5500)]);
  const [fallbackCaption, transcript] = await Promise.all([
    caption ? '' : socialEmbed(canonicalUrl, platform, fallbackSignal),
    socialTranscript(content, page?.url ?? canonicalUrl, platform, language, fallbackSignal)
  ]);
  signal.throwIfAborted();
  if (!page && !caption && !fallbackCaption && !transcript) return null;
  return {
    source: canonicalUrl.href,
    text: [caption || fallbackCaption, transcript].filter(Boolean).join('\n\n'),
    photo: photoCandidate(content, canonicalUrl, platform)
  };
}
