/**
 * Standard metric unit conversion utility.
 * Handles common weight and volume conversions.
 */

export function getUnitConversionFactor(fromUnit: string, toUnit: string): number | null {
  const from = fromUnit.trim().toLowerCase();
  const to = toUnit.trim().toLowerCase();

  if (from === to) return 1;

  // Weight conversions
  const isKgFrom = ["kg", "kilogram", "kilograms"].includes(from);
  const isGramFrom = ["g", "gram", "grams", "gr"].includes(from);
  const isKgTo = ["kg", "kilogram", "kilograms"].includes(to);
  const isGramTo = ["g", "gram", "grams", "gr"].includes(to);

  if (isKgFrom && isGramTo) return 1000;
  if (isGramFrom && isKgTo) return 0.001;

  // Volume conversions
  const isLiterFrom = ["l", "liter", "liters", "litre", "litres"].includes(from);
  const isMlFrom = ["ml", "milliliter", "milliliters", "millilitre", "millilitres"].includes(from);
  const isLiterTo = ["l", "liter", "liters", "litre", "litres"].includes(to);
  const isMlTo = ["ml", "milliliter", "milliliters", "millilitre", "millilitres"].includes(to);

  if (isLiterFrom && isMlTo) return 1000;
  if (isMlFrom && isLiterTo) return 0.001;

  // If no known metric conversion applies, return null
  return null;
}

/**
 * Converts a quantity from one unit to another.
 * Returns null if the conversion is unknown.
 */
export function convertUnit(quantity: number, fromUnit: string, toUnit: string): number | null {
  const factor = getUnitConversionFactor(fromUnit, toUnit);
  if (factor === null) return null;
  return quantity * factor;
}

/**
 * Returns alternative selectable units for UI dropdowns.
 * E.g., if base unit is kg, allow selecting gram.
 */
export function getAlternativeUnits(baseUnit: string): string[] {
  const unit = baseUnit.trim().toLowerCase();
  
  if (["kg", "kilogram", "kilograms"].includes(unit)) return ["gram", "g"];
  if (["g", "gram", "grams", "gr"].includes(unit)) return ["kg"];
  
  if (["l", "liter", "liters", "litre", "litres"].includes(unit)) return ["ml"];
  if (["ml", "milliliter", "milliliters", "millilitre", "millilitres"].includes(unit)) return ["L"];
  
  return [];
}
