import type { StoredSet } from "../services/storage";
import { splitSession } from "./previous-sets";
import { convertWeight } from "./units";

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

// Weights within 1.5% are the same weight: unit conversion rounding, 221 vs 220 lbs.
const SAME_WEIGHT = 0.015;

/** Epley estimated one-rep max: w * (1 + reps / 30). Bodyweight-only sets use reps. */
export function estimatedOneRepMax(weight: number, reps: number): number {
  return weight > 0 ? weight * (1 + reps / 30) : reps;
}

function weightChange(done: number, last: number): -1 | 0 | 1 {
  const base = Math.max(Math.abs(last), Math.abs(done));
  if (base === 0 || Math.abs(done - last) <= base * SAME_WEIGHT) return 0;
  return done > last ? 1 : -1;
}

/**
 * The one rule behind the arrows. Change it here and every arrow follows.
 * - More weight: up while reps stay at or above the range bottom (8x210 then 6x215);
 *   below the bottom it was too big a jump, so down.
 * - Same weight: reps decide (more up, equal same, fewer down).
 * - Less weight: down, unless reps went up enough that the estimated 1RM is not lower
 *   (8x135 after 6x140 is up; 7x100 after 6x200 is down).
 */
export function compareProgress(done: LiftValues, last: LiftValues, range: RepRange): Progress {
  const w = weightChange(done.weight, last.weight);
  if (w > 0) return done.reps >= range.min ? "above" : "below";
  if (w === 0) {
    if (done.reps === last.reps) return "same";
    return done.reps > last.reps ? "above" : "below";
  }
  if (done.reps <= last.reps) return "below";
  const gain =
    estimatedOneRepMax(done.weight, done.reps) / estimatedOneRepMax(last.weight, last.reps) - 1;
  if (gain > SAME_WEIGHT) return "above";
  return gain >= -SAME_WEIGHT ? "same" : "below";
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
): { weight: number; reps: number; lowest: number } | null {
  // One side stands for a per-side session, so an L/R pair counts once.
  const stored: StoredSet[] = sets
    .filter((s) => Number(s.reps) > 0 && s.duration_seconds == null && s.side !== "L")
    .map((s, i) => ({
      id: String(i),
      reps: Number(s.reps),
      weight: convertWeight(Number(s.weight), s.weight_unit ?? unit, unit),
      weightUnit: unit,
      createdAt: "",
      ...(s.is_warmup ? { warmup: true } : {}),
    }));
  const working = [
    ...splitSession(stored.filter((s) => s.side == null)).working,
    ...splitSession(stored.filter((s) => s.side != null)).working,
  ];
  if (working.length === 0) return null;
  const weight = Math.max(...working.map((s) => s.weight ?? 0));
  const atTop = working.filter((s) => weightChange(s.weight ?? 0, weight) === 0);
  return {
    weight,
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
    if (weightChange(after.weight, before.weight) > 0 && after.reps < before.reps) {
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
