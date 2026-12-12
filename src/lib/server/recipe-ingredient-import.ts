import { translateIngredientUnit } from '$lib/i18n';
import { createRecipeId } from '$lib/recipe';
import type { RecipeImportLanguage } from '$lib/recipe-import';
import type { RecipeIngredient } from '$lib/types';

const unitAliases: Record<string, string> = {
  g: 'g', gram: 'g', grams: 'g', gramm: 'g',
  kg: 'kg', kilogram: 'kg', kilograms: 'kg', kilogramm: 'kg',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', tl: 'tsp', teelöffel: 'tsp',
  tbsp: 'tbsp', tbsps: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', el: 'tbsp', esslöffel: 'tbsp',
  cup: 'cup', cups: 'cup', tasse: 'cup', tassen: 'cup',
  pinch: 'pinch', pinches: 'pinch', prise: 'pinch', prisen: 'pinch',
  handful: 'handful', handfuls: 'handful', handvoll: 'handful',
  package: 'package', packages: 'package', packet: 'package', packets: 'package',
  packung: 'package', packungen: 'package', päckchen: 'package',
  piece: 'piece', pieces: 'piece', stück: 'piece', stücke: 'piece',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb'
};

const amounts: Record<string, number> = {
  a: 1, an: 1, one: 1, ein: 1, eine: 1, einen: 1, einem: 1,
  two: 2, zwei: 2, three: 3, drei: 3,
  half: 0.5, 'half a': 0.5, 'half an': 0.5, halb: 0.5, halbe: 0.5, 'eine halbe': 0.5,
  '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125
};
const namesByLength = (values: Record<string, unknown>) => Object.keys(values).sort((a, b) => b.length - a.length).join('|');
const measurement = new RegExp(
  `^(?:(?<quantity>\\d+(?:[.,]\\d+|\\s+\\d+\\s*/\\s*\\d+|\\s*/\\s*\\d+|\\s*[¼½¾⅓⅔⅛])?|${namesByLength(amounts)})\\s*)?` +
  `(?<unit>${namesByLength(unitAliases)})\\.?\\s+(?:of\\s+)?(?<name>.+)$`, 'iu'
);
const singularMeasure = /^(?:pinch|prise|handful|handvoll)$/i;

function parseQuantity(text: string) {
  const key = text.toLowerCase();
  if (Object.hasOwn(amounts, key)) return amounts[key];
  const mixed = key.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (mixed && Number(mixed[3])) return Number(mixed[1] ?? 0) + Number(mixed[2]) / Number(mixed[3]);
  const unicodeFraction = key.match(/^(\d+)\s*([¼½¾⅓⅔⅛])$/);
  if (unicodeFraction) return Number(unicodeFraction[1]) + amounts[unicodeFraction[2]];
  return Number(key.replace(',', '.'));
}

export function importedIngredientAmount(value: unknown) {
  if (value === null || value === '') return 0;
  return typeof value === 'string' ? parseQuantity(value.trim()) : value;
}

function canonicalUnit(unit: string) {
  const key = unit.toLowerCase().replace(/\.$/, '');
  return Object.hasOwn(unitAliases, key) ? unitAliases[key] : undefined;
}

function localizedUnit(unit: string, language: RecipeImportLanguage) {
  return language === 'original' ? unit : translateIngredientUnit(language, unit, 1);
}

export function normalizeImportMeasurement(ingredient: RecipeIngredient, language: RecipeImportLanguage) {
  const { groups } = ingredient.name.match(measurement) ?? {};
  let originalUnit = /^(?:none|no unit|keine?|n\/a|-)$/i.test(ingredient.unit) ? '' : ingredient.unit;
  let unit = canonicalUnit(originalUnit) ?? originalUnit;
  let { name, amount } = ingredient;
  if (groups) {
    const embeddedUnit = unitAliases[groups.unit.toLowerCase()];
    const singularQuantity = singularMeasure.test(groups.unit) ? 1 : 0;
    const quantity = groups.quantity ? parseQuantity(groups.quantity) : singularQuantity;
    if ((!unit || unit === embeddedUnit || (unit === 'piece' && quantity > 0))
      && Number.isFinite(quantity) && quantity <= 100000
      && (quantity > 0 || (unit === embeddedUnit && amount > 0))) {
      name = groups.name.trim();
      originalUnit = groups.unit;
      unit = embeddedUnit;
      amount ||= quantity;
    }
  }
  if (!amount && singularMeasure.test(originalUnit)) amount = 1;
  return { ...ingredient, name, amount, unit: language === 'original' ? originalUnit : localizedUnit(unit, language) };
}

const selfRisingFlour = /(?:self[\s\u2010-\u2015-]*(?:rising|raising)\s+(?:(?:all[- ]?purpose|whole[- ]?wheat|gluten[- ]?free)\s+)?flour|selbst\s*(?:treibend(?:es|e|em|en)|aufgehend(?:es|e|em|en)|backend(?:es|e|em|en))\s+(?:(?:glutenfreies|Vollkorn-)\s*)?(?:Weizen)?mehl|Mehl\s+mit\s+Backpulver)/iu;
const glutenFreeFlour = /gluten[ -]?frei|gluten[ -]?free/i;
const wholeWheatFlour = /vollkorn|whole[- ]?wheat/i;
const gramsPerUnit: Record<string, number> = { g: 1, kg: 1000, cup: 120, oz: 28.3495, lb: 453.592 };

export function localizeImportedFlour(ingredient: RecipeIngredient, language: RecipeImportLanguage) {
  if (language !== 'de' || !selfRisingFlour.test(ingredient.name) || glutenFreeFlour.test(ingredient.name)) {
    return [ingredient];
  }
  const unit = canonicalUnit(ingredient.unit) ?? ingredient.unit;
  // The wheat-flour substitute uses 1½ teaspoons of baking powder per 120 g (1 cup) of flour.
  const flourGrams = ingredient.amount * (Object.hasOwn(gramsPerUnit, unit) ? gramsPerUnit[unit] : 0);
  const powder = Math.round(flourGrams * 1.5 / 120 * 100) / 100;
  const flourName = wholeWheatFlour.test(ingredient.name) ? 'Weizenvollkornmehl' : 'Weizenmehl';
  return [
    { ...ingredient, name: flourName },
    { ...ingredient, id: createRecipeId(), name: 'Backpulver', amount: powder, unit: powder ? localizedUnit('tsp', 'de') : '' }
  ];
}

export function localizeFlourInstructions(instructions: string) {
  return instructions.replace(new RegExp(selfRisingFlour, 'giu'), (name) => {
    if (glutenFreeFlour.test(name)) return name;
    return wholeWheatFlour.test(name) ? 'Weizenvollkornmehl und Backpulver' : 'Weizenmehl und Backpulver';
  });
}
