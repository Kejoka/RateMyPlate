import type { Language } from './i18n';
import type { DietaryTag, StructuredRecipe } from './types';

export const recipeImageMaxBytes = 1_500_000;
export const recipeImportMaxLength = 4000;
export const recipeImportUrlMaxLength = 1000;
export const recipeRevisionInstructionMaxLength = 700;
export const recipeRevisionMaxLength = 40_000;

export type RecipeImportLanguage = Language | 'original';
export type RecipeImportMode = 'text' | 'url' | 'image';
export type RecipeImportSource = RecipeImportMode | 'revise' | 'veganize';

export function isRecipeImportLanguage(value: string): value is RecipeImportLanguage {
  return value === 'en' || value === 'de' || value === 'original';
}

export type ImportedRecipe = {
  name: string;
  recipeData: StructuredRecipe;
  reviewPortions: boolean;
  dietaryTag?: DietaryTag;
  photo?: ImportedRecipePhoto;
};

export type ImportedRecipePhoto = {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
};

export function recipeRevisionInput(name: string, recipe: StructuredRecipe, changes = '', reviewPortions = false) {
  const ingredients = recipe.ingredients.filter((item) => item.name.trim());
  const ingredientIndices = new Map(ingredients.map((ingredient, index) => [ingredient.id, index + 1]));
  return JSON.stringify({
    recipe: {
      name,
      portions: reviewPortions ? null : recipe.portions,
      foodCategory: recipe.foodCategory ?? '',
      ingredients: ingredients.map(({ name, amount, unit, category }) => ({
        name, amount: amount || null, unit, category
      })),
      steps: recipe.steps.map(({ instructions }) => instructions.replace(/\{\{([^}]+)\}\}/g, (_, id: string) => {
        const index = ingredientIndices.get(id);
        if (index === undefined) return '';
        return ingredients[index - 1].amount ? `[[${index}]]` : ingredients[index - 1].name;
      })).filter((step) => step.trim())
    },
    changes
  });
}
