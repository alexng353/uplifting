import { convertWeight } from "./units";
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
  const weight = convertWeight(suggested.weight ?? 0, suggested.weightUnit ?? unit, unit);
  return compareProgress(
    { reps: done.reps, weight: done.weight ?? 0 },
    { reps: suggested.reps, weight },
    range,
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
