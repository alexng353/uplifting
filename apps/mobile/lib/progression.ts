import type { StoredSet } from "../services/storage";
import { splitSession } from "./previous-sets";
import { convertWeight, weightInKg } from "./units";

/**
 * Set arrows under double progression (Alex, Dec 7: "I do the 6..7..8 +weight 6..7").
 * Reps climb at one weight through a rep range; at the top he adds weight and drops back
 * to the bottom. The range is read off his own history (inferRepRange), so there is
 * nothing to set up.
 */

export interface RepRange {
  min: number;
  max: number;
}

export const DEFAULT_REP_RANGE: RepRange = { min: 6, max: 8 };

export type Progress = "above" | "same" | "below";

export interface LiftValues {
  reps: number;
  /** Same unit on both sides; 0 for bodyweight-only. */
  weight: number;
}

export interface CompareOptions {
  /**
   * True when both sets were logged in the same unit (default). When false, weights
   * within 1.5% count as equal to absorb kg/lbs conversion rounding (e.g. 100 kg vs 220 lbs).
   */
  sameUnit?: boolean;
}

// 1.5% tolerance absorbs kg/lbs plate conversion rounding (100 kg vs 220 lbs) and e1RM noise
// when dropping weight for extra reps. Same-unit lifts use a 0.06 absolute floor — large
// enough to absorb 1-decimal display-rounding when accepting a converted suggestion (e.g.
// 70 kg displayed as 154.3 lbs -> 69.989 kg), small enough that every real plate increment
// (+0.25 kg, +0.5 kg, +1 lb, +2.5 lbs, +5 lbs) is recognized.
const UNIT_WEIGHT_TOLERANCE = 0.015;
const E1RM_TOLERANCE = 0.015;
const SAME_UNIT_EPSILON = 0.06;

/** Epley estimated one-rep max: w * (1 + reps / 30). Bodyweight-only sets use reps. */
export function estimatedOneRepMax(weight: number, reps: number): number {
  return weight > 0 ? weight * (1 + reps / 30) : reps;
}

function weightChange(done: number, last: number, sameUnit = true): -1 | 0 | 1 {
  const diff = done - last;
  if (sameUnit) {
    if (Math.abs(diff) <= SAME_UNIT_EPSILON) return 0;
    return diff > 0 ? 1 : -1;
  }
  const base = Math.max(Math.abs(last), Math.abs(done));
  if (base === 0 || Math.abs(diff) <= base * UNIT_WEIGHT_TOLERANCE) return 0;
  return diff > 0 ? 1 : -1;
}

function compareWeights(
  doneWeight: number,
  doneUnit: string,
  lastWeight: number,
  lastUnit: string,
  displayUnit?: string,
): -1 | 0 | 1 {
  // New sets are stored in canonical kg even when entered in lbs (canonicalWeightUpdate),
  // so a kg-stored set compared against a legacy lbs set while viewing in lbs is same-unit.
  const sameUnit =
    doneUnit === lastUnit || (doneUnit === "kg" && displayUnit != null && displayUnit === lastUnit);
  const done = doneUnit === lastUnit ? doneWeight : weightInKg(doneWeight, doneUnit);
  const last = doneUnit === lastUnit ? lastWeight : weightInKg(lastWeight, lastUnit);
  return weightChange(done, last, sameUnit);
}

/**
 * The one rule behind the arrows. Change it here and every arrow follows.
 * - More weight: up when reps stay at or above the range bottom or match/beat last time's
 *   reps (8x210 -> 6x215, 3x315 -> 3x320); same when a normal weight jump drops at most
 *   2 reps and lands within 1 rep of the effective floor (6x260 -> 5x262.5, 6x225 -> 5x230);
 *   below when the jump overshot further (8x200 -> 1x250, 6x225 -> 2x250, 8x210 -> 5x215).
 * - Same weight: reps decide (more up, equal same, fewer down).
 * - Less weight: down, unless reps went up enough that the estimated 1RM is not lower
 *   (8x135 after 6x140 is up; 7x100 after 6x200 is down).
 */
export function compareProgress(
  done: LiftValues,
  last: LiftValues,
  range: RepRange,
  options: CompareOptions = {},
): Progress {
  const w = weightChange(done.weight, last.weight, options.sameUnit ?? true);
  if (w > 0) {
    if (done.reps <= 0) return last.reps <= 0 ? "same" : "below";
    if (done.reps >= range.min || done.reps >= last.reps) return "above";
    const floor = Math.min(range.min, last.reps);
    if (last.reps - done.reps <= 2 && floor - done.reps <= 1) return "same";
    return "below";
  }
  if (w === 0) {
    if (done.reps === last.reps) return "same";
    return done.reps > last.reps ? "above" : "below";
  }
  if (done.reps <= last.reps) return "below";
  const lastE1rm = estimatedOneRepMax(last.weight, last.reps);
  if (lastE1rm <= 0) return "above";
  const gain = estimatedOneRepMax(done.weight, done.reps) / lastE1rm - 1;
  if (gain > E1RM_TOLERANCE) return "above";
  return gain >= -E1RM_TOLERANCE ? "same" : "below";
}

/** A set from the exercise history API. */
export interface HistoryRangeSet {
  reps: number;
  weight: number | string;
  weight_unit?: string | null;
  side?: string | null;
  is_warmup?: boolean;
  duration_seconds?: number | null;
}

/** A session's top working set: its heaviest weight and the most reps done at it. */
function topSet(
  sets: readonly HistoryRangeSet[],
  unit: string,
): { weight: number; weightUnit: string; reps: number; lowest: number } | null {
  // One side stands for a per-side session, so an L/R pair counts once.
  const stored: StoredSet[] = sets
    .filter((s) => Number(s.reps) > 0 && s.duration_seconds == null && s.side !== "L")
    .map((s, i) => ({
      id: String(i),
      reps: Number(s.reps),
      weight: Number(s.weight),
      weightUnit: s.weight_unit ?? unit,
      createdAt: "",
      ...(s.is_warmup ? { warmup: true } : {}),
    }));
  const working = splitSession(stored).working;
  if (working.length === 0) return null;
  let top = working[0];
  for (const s of working.slice(1)) {
    if (weightInKg(s.weight ?? 0, s.weightUnit) > weightInKg(top.weight ?? 0, top.weightUnit)) {
      top = s;
    }
  }
  const atTop = working.filter(
    (s) => compareWeights(s.weight ?? 0, s.weightUnit, top.weight ?? 0, top.weightUnit, unit) === 0,
  );
  return {
    weight: top.weight ?? 0,
    weightUnit: top.weightUnit,
    reps: Math.max(...atTop.map((s) => s.reps ?? 0)),
    lowest: Math.min(...working.map((s) => s.reps ?? 0)),
  };
}

/**
 * His rep range for an exercise, from history (oldest first; the last `sessions` are
 * used). Each session is reduced to its top working set. A double-progression cycle is a
 * session whose weight went up while its reps went down: the reps after the jump are the
 * bottom of the range, the reps before it the top. The most recent cycle wins, so an old
 * range he has moved on from doesn't stick. Without a cycle: 6-8, with the bottom lowered
 * to the fewest working reps he has done lately, so a 3-5 rep lifter isn't called down
 * for every heavier set.
 */
export function inferRepRange(
  history: readonly { sets: readonly HistoryRangeSet[] }[],
  unit = "kg",
  sessions = 8,
  fallback: RepRange = DEFAULT_REP_RANGE,
): RepRange {
  const tops = history
    .slice(-sessions)
    .map((s) => topSet(s.sets, unit))
    .filter((t): t is NonNullable<typeof t> => t != null);
  for (let i = tops.length - 1; i > 0; i--) {
    const [before, after] = [tops[i - 1], tops[i]];
    if (
      compareWeights(after.weight, after.weightUnit, before.weight, before.weightUnit, unit) > 0 &&
      after.reps < before.reps
    ) {
      return { min: after.reps, max: before.reps };
    }
  }
  const lowest = Math.min(...tops.map((t) => t.lowest));
  const min = Number.isFinite(lowest) ? Math.min(fallback.min, lowest) : fallback.min;
  return { min, max: Math.max(min, fallback.max) };
}

/** Heaviest working set, compared after unit conversion; reps break equal-load ties. */
export function personalBest(
  history: readonly { sets: readonly HistoryRangeSet[] }[],
  unit: string,
): LiftValues | null {
  let best: LiftValues | null = null;
  for (const s of history.flatMap((session) => session.sets)) {
    if (s.is_warmup || s.duration_seconds != null || !(s.reps > 0)) continue;
    const weight = convertWeight(Number(s.weight), s.weight_unit ?? "kg", unit);
    if (!best || weight > best.weight || (weight === best.weight && s.reps > best.reps))
      best = { reps: s.reps, weight };
  }
  return best;
}
