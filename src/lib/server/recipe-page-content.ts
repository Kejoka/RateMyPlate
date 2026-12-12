import { DomUtils, ElementType, Parser, parseDocument } from 'htmlparser2';

type HtmlNode = ReturnType<typeof parseDocument>['children'][number];
type HtmlDocument = ReturnType<typeof parseDocument>;
type JsonRecord = Record<string, unknown>;
type CaptionTrack = { url: string; language?: string; format?: string };

const hiddenElements = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'nav', 'footer', 'aside', 'form', 'button']);
const blockElements = new Set(['article', 'main', 'section', 'div', 'p', 'br', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr']);
const recipeSection = /^(?:ingredients?|zutaten|instructions?|directions|method|preparation|zubereitung|anleitung)\s*[:\-]?(?:\s|$)/i;

export function jsonRecord(value: unknown): JsonRecord | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : undefined;
}

export function parsePageJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function visibleText(root: HtmlNode, maxLength: number) {
  const pending: (HtmlNode | '\n')[] = [root];
  let text = '';
  while (pending.length && text.length < maxLength) {
    const node = pending.pop()!;
    if (node === '\n') {
      text += node;
    } else if (node.type === ElementType.Text) {
      text += node.data.slice(0, maxLength - text.length);
    } else if ('children' in node) {
      if ('attribs' in node && (hiddenElements.has(node.name) || 'hidden' in node.attribs || node.attribs['aria-hidden'] === 'true')) continue;
      if ('name' in node && blockElements.has(node.name)) {
        text += '\n';
        pending.push('\n');
      }
      for (let index = node.children.length - 1; index >= 0; index--) pending.push(node.children[index]);
    }
  }
  return text.replace(/[^\S\n]+/g, ' ').replace(/ *\n[\n ]*/g, '\n').trim();
}

function plainText(value: unknown, limit: number) {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, limit * 3);
  return (/[<&]/.test(text) ? visibleText(parseDocument(text), limit) : text.trim()).slice(0, limit);
}

function values(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
}

function pageMetadata(html: string, social?: 'instagram' | 'tiktok') {
  const linkedData: string[] = [];
  const socialState = new Map<string, string>();
  const tracks: CaptionTrack[] = [];
  let description = '';
  let openGraphDescription = '';
  let openGraphImage = '';
  let scriptKind = '';
  let script = '';
  new Parser({
    onopentag(name, attributes) {
      if (name === 'script') {
        if (attributes.type === 'application/ld+json' && linkedData.length < 24) scriptKind = 'linked-data';
        else if (social === 'tiktok' && ['__UNIVERSAL_DATA_FOR_REHYDRATION__', 'SIGI_STATE'].includes(attributes.id)) {
          scriptKind = attributes.id;
        }
      } else if (name === 'meta') {
        if (['og:image', 'og:image:secure_url'].includes(attributes.property) && !openGraphImage) openGraphImage = attributes.content ?? '';
        if (social && attributes.property === 'og:description' && !openGraphDescription) openGraphDescription = attributes.content ?? '';
        if (social && attributes.name === 'description' && !description) description = attributes.content ?? '';
      } else if (social && name === 'track' && attributes.src && tracks.length < 12
        && /^(?:subtitles|captions)$/i.test(attributes.kind ?? 'subtitles')) {
        tracks.push({ url: attributes.src, language: attributes.srclang });
      }
    },
    ontext(text) {
      if (scriptKind) script += text;
    },
    onclosetag(name) {
      if (name !== 'script' || !scriptKind) return;
      if (scriptKind === 'linked-data') linkedData.push(script);
      else socialState.set(scriptKind, script);
      scriptKind = '';
      script = '';
    }
  }).end(html);
  return { linkedData, socialState, tracks, description: openGraphDescription || description, openGraphImage };
}

function structuredContent(scripts: string[]) {
  const pending: unknown[] = scripts.flatMap((script) => values(parsePageJson(script))).reverse();
  const found: { recipe?: JsonRecord; video?: JsonRecord } = {};
  for (let count = 0; pending.length && count < 200; count++) {
    const item = jsonRecord(pending.pop());
    if (!item) continue;
    const types = values(item['@type']);
    if (!found.recipe && (item.recipeIngredient || item.recipeInstructions)
      && types.some((type) => typeof type === 'string' && /(?:^|\/)Recipe$/.test(type))) found.recipe = item;
    if (!found.video && types.some((type) => typeof type === 'string' && /(?:^|\/)VideoObject$/.test(type))) found.video = item;
    pending.push(...[item.video, item.mainEntity, item['@graph']].flatMap((value) => values(value).slice(0, 200)).reverse());
    if (found.recipe && found.video) break;
  }
  return found;
}

function ingredientText(value: unknown, depth = 0): string {
  if (depth > 3) return '';
  if (typeof value === 'string') return plainText(value, 300);
  const item = jsonRecord(value);
  if (!item) return '';
  if (item.itemListElement) return values(item.itemListElement).slice(0, 60)
    .map((child) => ingredientText(child, depth + 1)).filter(Boolean).join('\n');
  const amount = typeof item.value === 'number' ? String(item.value) : plainText(item.value, 40);
  return plainText(item.text, 300) || [amount, plainText(item.unitText, 32), plainText(item.name, 240)].filter(Boolean).join(' ');
}

function instructionText(value: unknown, depth = 0): string {
  if (depth > 4) return '';
  if (typeof value === 'string') return plainText(value, depth ? 1200 : 6500);
  if (Array.isArray(value)) return value.slice(0, 40).map((child) => instructionText(child, depth + 1)).filter(Boolean).join('\n');
  const item = jsonRecord(value);
  if (!item) return '';
  const text = plainText(item.text, 1200) || instructionText(item.itemListElement, depth + 1);
  const name = plainText(item.name, 160);
  return name && text && !text.startsWith(name) ? `${name}\n${text}` : text || name;
}

function structuredRecipeText(recipe?: JsonRecord) {
  if (!recipe) return '';
  const ingredients = values(recipe.recipeIngredient).slice(0, 60).map((value) => ingredientText(value)).filter(Boolean).join('\n').slice(0, 4000);
  const steps = instructionText(recipe.recipeInstructions).slice(0, 6500);
  if (!ingredients && !steps) return '';
  const servings = values(recipe.recipeYield).map((value) => typeof value === 'number' ? String(value) : plainText(value, 120)).find(Boolean);
  return [
    plainText(recipe.name, 160),
    servings && `Yield: ${servings}`,
    plainText(recipe.recipeCategory, 120),
    ingredients && `Ingredients:\n${ingredients}`,
    steps && `Instructions:\n${steps}`
  ].filter(Boolean).join('\n\n');
}

function visibleRecipeText(document: HtmlDocument) {
  const recipe = DomUtils.findOne((node) => /(?:^|\s)(?:https?:\/\/schema\.org\/Recipe)(?:\s|$)/i.test(node.attribs.itemtype ?? '')
    || /(?:^|\s)(?:wprm-recipe-container|tasty-recipes)(?:\s|$)/.test(node.attribs.class ?? ''), document);
  const headline = DomUtils.findOne((node) => node.name === 'h1', document);
  const title = headline ? visibleText(headline, 160) : '';
  if (recipe) return [title, visibleText(recipe, 10000)].filter(Boolean).join('\n');
  const article = DomUtils.findOne((node) => node.name === 'article', document)
    ?? DomUtils.findOne((node) => node.name === 'main', document)
    ?? DomUtils.findOne((node) => node.name === 'body', document);
  if (!article) return '';
  const text = visibleText(article, 30000);
  const lines = text.split('\n');
  const firstSection = lines.findIndex((line) => recipeSection.test(line));
  if (firstSection < 0 && text.length < 60) return '';
  const excerpt = firstSection < 0 ? text : lines.slice(Math.max(firstSection - 3, 0)).join('\n');
  return [title, excerpt.slice(0, 10000)].filter(Boolean).join('\n');
}

function tiktokItem(state: Map<string, string>, videoId?: string) {
  const data = jsonRecord(parsePageJson(state.get('__UNIVERSAL_DATA_FOR_REHYDRATION__') ?? ''));
  const detail = jsonRecord(jsonRecord(data?.__DEFAULT_SCOPE__)?.['webapp.video-detail']);
  const item = jsonRecord(jsonRecord(detail?.itemInfo)?.itemStruct);
  if (item && (!videoId || String(item.id) === videoId)) return item;
  if (!videoId) return undefined;
  const legacyData = jsonRecord(parsePageJson(state.get('SIGI_STATE') ?? ''));
  return jsonRecord(jsonRecord(legacyData?.ItemModule)?.[videoId]);
}

export function readRecipePage(html: string, social?: 'instagram' | 'tiktok', videoId?: string) {
  const { linkedData, socialState, tracks, description, openGraphImage } = pageMetadata(html, social);
  const { recipe, video } = structuredContent(linkedData);
  const recipeImage = imageUrl(recipe?.image);
  if (!social) return {
    text: structuredRecipeText(recipe) || visibleRecipeText(parseDocument(html)), transcript: '', tracks,
    image: recipeImage || openGraphImage, imageNeedsReview: !recipeImage
  };

  const item = social === 'tiktok' ? tiktokItem(socialState, videoId) : undefined;
  const videoData = jsonRecord(item?.video);
  const captionInfo = jsonRecord(videoData?.claInfo);
  for (const value of [...values(videoData?.subtitleInfos), ...values(captionInfo?.captionInfos)].slice(0, 24)) {
    const subtitle = jsonRecord(value);
    const url = subtitle?.Url ?? subtitle?.url;
    if (typeof url === 'string') {
      const language = subtitle?.LanguageCodeName ?? subtitle?.lang;
      const format = subtitle?.Format ?? subtitle?.format;
      tracks.push({ url, language: typeof language === 'string' ? language : undefined, format: typeof format === 'string' ? format : undefined });
    }
  }
  return {
    text: structuredRecipeText(recipe) || plainText(item?.desc, 4500)
      || plainText(video?.description, 4500) || plainText(description, 4500),
    transcript: plainText(video?.transcript, 6500),
    tracks,
    image: recipeImage || imageUrl(videoData?.cover) || imageUrl(video?.thumbnailUrl) || openGraphImage,
    imageNeedsReview: !recipeImage
  };
}

function imageUrl(value: unknown) {
  for (const entry of values(value).slice(0, 8)) {
    const image = jsonRecord(entry);
    const url = typeof entry === 'string' ? entry : image?.contentUrl ?? image?.url;
    if (typeof url === 'string' && url.trim()) return url.trim();
  }
  return '';
}

export function readEmbedCaption(html: string) {
  const document = parseDocument(html);
  const instagramCaption = DomUtils.findOne((node) => (node.attribs.class ?? '').split(/\s+/).includes('Caption'), document);
  if (instagramCaption) return visibleText(instagramCaption, 4500);
  const post = DomUtils.findOne((node) => node.name === 'blockquote', document);
  return post ? DomUtils.findAll((node) => node.name === 'p', post)
    .map((node) => visibleText(node, 4500)).filter(Boolean).join('\n').slice(0, 4500) : '';
}

export function readCaptionTrack(text: string) {
  const data = jsonRecord(parsePageJson(text));
  if (data) {
    return values(data.utterances).slice(0, 500).map((value) => plainText(jsonRecord(value)?.text, 300))
      .filter(Boolean).join('\n').slice(0, 6500);
  }
  if (/^\s*(?:<\?xml[^>]*>\s*)?<tt[\s>]/i.test(text)) {
    return DomUtils.findAll((node) => node.name === 'p', parseDocument(text)).slice(0, 500)
      .map((node) => visibleText(node, 650)).filter(Boolean).join('\n').slice(0, 6500);
  }
  const cues = text.trim().split(/\r?\n\s*\r?\n/).flatMap((section) => {
    const lines = section.split(/\r?\n/);
    const timing = lines.findIndex((line) => /^\s*\d[\d:.,]+\s+-->\s+\d/.test(line));
    return timing < 0 ? [] : [plainText(lines.slice(timing + 1).join(' '), 650)];
  });
  return cues.filter((line, index) => line && line !== cues[index - 1]).join('\n').slice(0, 6500);
}
