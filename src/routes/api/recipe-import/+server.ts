import { env } from '$env/dynamic/private';
import {
  recipeImageMaxBytes, type ImportedRecipePhoto, isRecipeImportLanguage, recipeImportMaxLength, recipeImportUrlMaxLength,
  recipeRevisionInstructionMaxLength, recipeRevisionMaxLength
} from '$lib/recipe-import';
import { importRecipe, recipeImportProviders, recipePhotoMatches, type RecipeImportEnv } from '$lib/server/recipe-import';
import { jsonRecord, parsePageJson } from '$lib/server/recipe-page-content';
import { imageDimensionsFromData } from 'image-dimensions';
import { readImageBytes, fetchRecipePhoto, type RecipePhotoCandidate } from '$lib/server/recipe-photo';
import { publicRecipeUrl } from '$lib/server/recipe-public-fetch';
import { fetchRecipeUrl } from '$lib/server/recipe-url-import';
import { json, type RequestHandler } from '@sveltejs/kit';

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined;
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined;
const headers = { 'Cache-Control': 'no-store' };

function failure(error: string, status: number) {
  return json({ error }, { status, headers });
}

async function readRecipeText(request: Request, maxLength: number) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return (text + decoder.decode()).trim();
      if (value.byteLength > maxLength * 3) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
      if (text.length > maxLength) {
        await reader.cancel();
        return null;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export const POST: RequestHandler = async ({ request, url, platform }) => {
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return failure('signIn', 403);
  const jwt = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!jwt) return failure('signIn', 401);
  if (!endpoint || !projectId) return failure('unavailable', 503);
  const language = url.searchParams.get('language') ?? 'original';
  if (!isRecipeImportLanguage(language)) return failure('invalidLanguage', 400);
  const source = url.searchParams.get('source') ?? 'text';
  if (source !== 'image' && source !== 'text' && source !== 'url' && source !== 'revise' && source !== 'veganize') return failure('invalidSource', 400);

  const mime = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (source === 'image' ? mime !== 'image/jpeg' : mime !== 'text/plain') {
    return failure(source === 'image' ? 'invalidImage' : 'invalidText', 415);
  }

  const bindings = (platform as { env?: RecipeImportEnv } | undefined)?.env;
  const providerEnv: RecipeImportEnv = {
    OPENROUTER_API_KEY: bindings?.OPENROUTER_API_KEY ?? env.OPENROUTER_API_KEY,
    GOOGLE_AI_STUDIO_API_KEY: bindings?.GOOGLE_AI_STUDIO_API_KEY ?? env.GOOGLE_AI_STUDIO_API_KEY,
    RECIPE_IMPORT_WORKERS_AI_FREE: bindings?.RECIPE_IMPORT_WORKERS_AI_FREE ?? env.RECIPE_IMPORT_WORKERS_AI_FREE,
    AI: bindings?.AI
  };

  let stage = 'account';
  try {
    const account = await fetch(`${endpoint}/account`, {
      headers: { 'X-Appwrite-Project': projectId, 'X-Appwrite-JWT': jwt },
      redirect: 'manual',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)])
    });
    if (!account.ok) {
      await account.body?.cancel();
      if (account.status === 401 || account.status === 403) return failure('signIn', 401);
      console.warn('Recipe import Appwrite request failed', account.status);
      return failure('unavailable', 503);
    }
    const user = await account.json() as { $id?: string };
    if (!user.$id) return failure('signIn', 401);

    stage = 'rateLimit';
    const limiter = bindings?.RECIPE_IMPORT_RATE_LIMIT;
    if (limiter && !(await limiter.limit({ key: user.$id })).success) {
      return failure('rateLimited', 429);
    }

    stage = 'input';
    const revision = source === 'revise' || source === 'veganize';
    const maxLength = revision ? recipeRevisionMaxLength : source === 'url' ? recipeImportUrlMaxLength : recipeImportMaxLength;
    let image: ImportedRecipePhoto | undefined;
    if (source === 'image') {
      const bytes = await readImageBytes(request, recipeImageMaxBytes);
      const dimensions = bytes && imageDimensionsFromData(bytes);
      if (!bytes || dimensions?.type !== 'jpeg' || !dimensions.width || !dimensions.height
        || Math.max(dimensions.width, dimensions.height) > 2560) return failure('invalidImage', 400);
      image = { mimeType: 'image/jpeg', data: Buffer.from(bytes).toString('base64') };
    }
    const input = image ? '' : await readRecipeText(request, maxLength);
    if (input === null || input.length > maxLength) return failure('tooLong', 413);
    if (!image && !input) return failure(source === 'url' ? 'invalidUrl' : 'invalidText', 400);
    let text = input;
    let sourceUrl: string | undefined;
    let photoCandidate: RecipePhotoCandidate | undefined;
    if (revision) {
      const payload = jsonRecord(parsePageJson(input));
      const base = jsonRecord(payload?.recipe);
      const changes = source === 'revise' && typeof payload?.changes === 'string' ? payload.changes.trim() : '';
      if (!base || !Array.isArray(base.ingredients) || !Array.isArray(base.steps)
        || (!base.ingredients.length && !base.steps.length)
        || (source === 'revise' && (!changes || changes.length > recipeRevisionInstructionMaxLength))) {
        return failure('invalidRevision', 400);
      }
      text = JSON.stringify({ recipe: base, changes });
    }
    if (source === 'url') {
      const link = publicRecipeUrl(input);
      if (!link) return failure('invalidUrl', 400);
      const page = await fetchRecipeUrl(link, language, request.signal);
      if (!page) return failure('urlUnreadable', 422);
      if (!page.text) return failure('urlRecipeMissing', 422);
      text = page.text;
      sourceUrl = page.source;
      photoCandidate = page.photo;
    }
    stage = 'providers';
    const providers = recipeImportProviders(providerEnv, text, language, source, image);
    if (!providers.length) {
      console.warn('No recipe import providers are configured');
      return failure('unavailable', 503);
    }

    const googleKey = providerEnv.GOOGLE_AI_STUDIO_API_KEY;
    const photoRequest = photoCandidate && (!photoCandidate.needsReview || googleKey)
      ? fetchRecipePhoto(photoCandidate, request.signal) : undefined;
    const recipe = await importRecipe(providers, text, request.signal, language);
    if (!recipe) return failure('parseFailed', 503);
    if (sourceUrl) recipe.recipeData.source = sourceUrl;
    const photo = await photoRequest;
    if (photo) {
      const matches = !photoCandidate?.needsReview || Boolean(googleKey && await recipePhotoMatches(
        googleKey, recipe.name, photo, AbortSignal.any([request.signal, AbortSignal.timeout(6500)])
      ).catch(() => false));
      if (matches) recipe.photo = photo;
    }
    return json(recipe, { headers });
  } catch (error) {
    console.warn('Recipe import request failed', stage, error instanceof Error ? error.name : 'UnknownError');
    return failure('unavailable', 503);
  }
};
