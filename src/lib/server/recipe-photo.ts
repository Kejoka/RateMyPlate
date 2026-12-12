import type { ImportedRecipePhoto } from '$lib/recipe-import';
import { imageDimensionsFromData } from 'image-dimensions';
import { readMediaBytes, readPublicResource } from './recipe-public-fetch';

export type RecipePhotoCandidate = {
  url: URL;
  needsReview: boolean;
  allowedHost?: (hostname: string) => boolean;
};

export async function fetchRecipePhoto(candidate: RecipePhotoCandidate, signal: AbortSignal): Promise<ImportedRecipePhoto | undefined> {
  const maxBytes = 750_000;
  try {
    const photo = await readPublicResource(candidate.url, AbortSignal.any([signal, AbortSignal.timeout(4500)]), {
      accept: 'image/jpeg,image/png,image/webp',
      contentType: /^image\/(?:jpeg|png|webp)\b/i,
      allowedHost: candidate.allowedHost,
      maxBytes
    }, async (response) => {
      const bytes = await readMediaBytes(response, maxBytes);
      if (!bytes) return;
      const image = imageDimensionsFromData(bytes);
      if (!image || Math.min(image.width, image.height) < 240 || image.width * image.height > 16_000_000) return;
      if (image.type !== 'jpeg' && image.type !== 'png' && image.type !== 'webp') return;
      const mimeType = `image/${image.type}` as const;
      const header = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (mimeType !== header) return;
      return { mimeType, data: Buffer.from(bytes).toString('base64') };
    });
    return photo ?? undefined;
  } catch {
    return undefined;
  }
}
