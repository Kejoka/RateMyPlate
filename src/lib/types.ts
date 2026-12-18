export const mealSaveStreamType = 'application/x-ndjson';

export type MealSavePhase = 'uploading-image' | 'saving-meal';

export type MealSaveEvent<T> =
  | { type: 'saving-meal' }
  | { type: 'result'; result: T }
  | { type: 'error'; error: string };

export type Rating = {
  id: string;
  name: string;
  initials: string;
  value: number;
  review?: string;
  color: string;
  isCurrentUser?: boolean;
  ownerId?: string;
};

export type Circle = {
  id: string;
  name: string;
  color: string;
  ownerId?: string;
  mealCount?: number;
  privacy?: 'private' | 'invited';
  invitedEmails?: string[];
  memberIds?: string[];
};

export type CircleMember = {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  isPending?: boolean;
};

export type DietaryTag = 'vegetarian' | 'vegan';

export const foodCategories = [
  'breakfast', 'brunch', 'lunch', 'dinner', 'starter', 'main', 'side',
  'soup', 'salad', 'dessert', 'snack', 'baking', 'sauce', 'drink', 'other'
] as const;
export type FoodCategory = typeof foodCategories[number];

export type RecipeUnitSystem = 'metric' | 'imperial';
export type RecipeIngredient = { id: string; name: string; amount: number; unit: string; category: string };
export type StructuredRecipe = {
  version: 1;
  portions: number;
  source?: string;
  foodCategory?: FoodCategory;
  categories: string[];
  ingredients: RecipeIngredient[];
  steps: { id: string; instructions: string }[];
};

export type UserProfile = {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  changelogVersion?: string;
};

export type AppNotification = {
  id: string;
  recipientId: string;
  type: 'group-invite' | 'follow' | 'new-recipe';
  senderId: string;
  senderName: string;
  circleId: string;
  circleName: string;
  membershipId?: string;
  mealId?: string;
  read: boolean;
  createdAt?: string;
};

export type Meal = {
  id: string;
  name: string;
  date: string;
  image: string;
  recipe?: string;
  recipeData?: StructuredRecipe;
  note: string;
  circle: string;
  groupId?: string;
  groupIds?: string[];
  isPrivate?: boolean;
  addedBy: string;
  ratings: Rating[];
  accent: string;
  ownerId?: string;
  createdAt?: string;
  dietaryTags?: DietaryTag[];
};

export type NewMeal = {
  name: string;
  date: string;
  recipe: string;
  recipeData: StructuredRecipe;
  note: string;
  groupIds: string[];
  isPrivate: boolean;
  image: string;
  dietaryTags: DietaryTag[];
};
