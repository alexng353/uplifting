import { weightInKg } from "./units";
import { compareProgress, DEFAULT_REP_RANGE, type RepRange } from "./progression";

export { estimatedOneRepMax } from "./progression";

/** How a finished set compares with what was suggested for it. */
export type SetResult = "above" | "same" | "below";

export interface Lift {
  reps?: number | null;
  weight?: number | null;
  weightUnit?: string | null;
}

/**
 * Compares a done set with its suggestion (last time's set) under double progression
 * (lib/progression compareProgress), with the exercise's rep range. Null when either
 * side lacks reps (no suggestion, not done).
 */
export function compareSet(
  done: Lift,
  suggested: Lift,
  unit: string,
  range: RepRange = DEFAULT_REP_RANGE,
): SetResult | null {
  if (done.reps == null || suggested.reps == null) return null;
  const doneUnit = done.weightUnit ?? unit;
  const suggestedUnit = suggested.weightUnit ?? unit;
  // New sets are stored in canonical kg even when entered in lbs (canonicalWeightUpdate),
  // so a kg-stored done set compared against a legacy lbs suggestion while viewing in lbs
  // is still a same-unit lbs comparison.
  const sameUnit = doneUnit === suggestedUnit || (doneUnit === "kg" && unit === suggestedUnit);
  const doneWeight =
    doneUnit === suggestedUnit ? (done.weight ?? 0) : weightInKg(done.weight ?? 0, doneUnit);
  const suggestedWeight =
    doneUnit === suggestedUnit
      ? (suggested.weight ?? 0)
      : weightInKg(suggested.weight ?? 0, suggestedUnit);
  return compareProgress(
    { reps: done.reps, weight: doneWeight },
    { reps: suggested.reps, weight: suggestedWeight },
    range,
    { sameUnit },
  );
}

/** A unilateral or split row shows its worse side. */
export function worseResult(results: (SetResult | null)[]): SetResult | null {
  const known = results.filter((r): r is SetResult => r != null);
  if (known.length === 0) return null;
  if (known.includes("below")) return "below";
  if (known.includes("same")) return "same";
  return "above";
}
