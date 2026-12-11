// Pure so UI code and tests can convert without loading native storage.
export function convertWeight(
  weight: number,
  fromUnit: string,
  toUnit: string,
  decimals = 1,
): number {
  if (fromUnit === toUnit) return Math.round(weight * 100) / 100;
  const scale = 10 ** decimals;
  if (fromUnit === "kg" && toUnit === "lbs") {
    return Math.round((weight / 0.45359237) * scale) / scale;
  }
  if (fromUnit === "lbs" && toUnit === "kg") {
    return Math.round(weight * 0.45359237 * scale) / scale;
  }
  return weight;
}

export type WeightUnit = "kg" | "lbs";

/** Full precision for storage; display rounding must never feed back into old records. */
export function weightInKg(weight: number, unit: string): number {
  return unit === "lbs" ? weight * 0.45359237 : weight;
}

export function weightStep(unit: string, exerciseType?: string): number {
  return unit === "kg" ? (/barbell/i.test(exerciseType ?? "") ? 5 : 2.5) : 5;
}

export function nextWeight(weight: number, unit: string, exerciseType?: string): number {
  const step = weightStep(unit, exerciseType);
  return Math.round(weight / step + 1) * step;
}
