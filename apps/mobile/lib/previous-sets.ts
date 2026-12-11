import type { StoredPreviousSets, StoredSet } from "../services/storage";
import { weightInKg } from "./units";
import { RAMP_SHARE } from "./warmup";

// A null field means the history has no value for it; callers pick their own fallback.
export interface SetSuggestion {
  reps: number | null;
  weight: number | null;
  weightUnit: string | null;
  /** Timed exercises: last time's values for this set. */
  durationSeconds?: number;
  speed?: number;
  speedUnit?: string;
  incline?: number;
}

/**
 * Last session's sets of one mode, split into warmups and working sets. Flagged sessions
 * use their flags. Sessions logged before warmups existed carry no flags, so the same
 * rule applies to them: sets before the first one at 90% of the session's top weight
 * were warmups. Without that, working set 1 suggested last time's warmup weight.
 */
export function splitSession(sets: readonly StoredSet[]): {
  warmups: StoredSet[];
  working: StoredSet[];
} {
  if (sets.some((s) => s.warmup != null)) {
    return { warmups: sets.filter((s) => s.warmup), working: sets.filter((s) => !s.warmup) };
  }
  const top = Math.max(0, ...sets.map((s) => weightInKg(s.weight ?? 0, s.weightUnit)));
  const first =
    top > 0
      ? sets.findIndex((s) => weightInKg(s.weight ?? 0, s.weightUnit) >= top * RAMP_SHARE)
      : 0;
  return { warmups: sets.slice(0, first), working: sets.slice(first) };
}

/** Which of last session's sets a row should suggest: its nth warmup or nth working set. */
export interface SuggestionSlot {
  warmup: boolean;
  n: number;
}

/**
 * Reserve history slots for pending warmups as well as logged ones. Otherwise a ghost
 * suggesting warmup 1 also consumes working slot 1, shifting later suggestions when
 * the warmup is accepted.
 */
export function suggestionSlot(
  kinds: readonly ("warmup" | "working")[],
  done: readonly boolean[],
  index: number,
  lastWarmups: number,
  flags: readonly (boolean | undefined)[] = [],
): SuggestionSlot {
  let warm = 0;
  let work = 0;
  let workingLogged = false;
  for (let i = 0; i <= index; i++) {
    const isWarmup =
      kinds[i] === "warmup" ||
      (!done[i] && flags[i] !== false && !workingLogged && work === 0 && warm < lastWarmups);
    const slot = isWarmup ? { warmup: true, n: ++warm } : { warmup: false, n: ++work };
    if (i === index) return slot;
    if (!isWarmup && done[i]) workingLogged = true;
  }
  return { warmup: false, n: work + 1 };
}

/** Last session's sets for this exercise and mode: this profile, else another one. */
function sessionSets(
  previousSets: StoredPreviousSets,
  exerciseId: string,
  profileId: string | undefined,
  side?: "L" | "R",
): StoredSet[] {
  const matchingMode = (sets: StoredSet[] = []) =>
    sets.filter((set) => (set.side != null) === (side != null));
  const primaryKey = `${exerciseId}_${profileId ?? "default"}`;
  let sets = matchingMode(previousSets[primaryKey]);
  if (sets.length === 0) {
    for (const [key, history] of Object.entries(previousSets)) {
      if (key.startsWith(`${exerciseId}_`) && key !== primaryKey) {
        sets = matchingMode(history);
        if (sets.length > 0) break;
      }
    }
  }
  if (side) {
    const sideSets = sets.filter((set) => set.side === side);
    if (sideSets.length > 0) sets = sideSets;
  }
  return sets;
}

/** How many warmups last session had in this mode (for suggestionSlot). */
export function lastWarmupCount(
  previousSets: StoredPreviousSets,
  exerciseId: string,
  profileId: string | undefined,
  side?: "L" | "R",
): number {
  return splitSession(sessionSets(previousSets, exerciseId, profileId, side)).warmups.length;
}

export function getPreviousSetSuggestion(
  previousSets: StoredPreviousSets,
  exerciseId: string,
  profileId: string | undefined,
  setNumber: number,
  side?: "L" | "R",
  opts: { warmup?: boolean } = {},
): SetSuggestion {
  // A working row suggests last session's working sets, a warmup row its warmups.
  const split = splitSession(sessionSets(previousSets, exerciseId, profileId, side));
  const sets = opts.warmup ? split.warmups : split.working;

  const targetSet = sets[Math.min(setNumber - 1, sets.length - 1)];
  if (!targetSet) return { reps: null, weight: null, weightUnit: null };
  return {
    reps: targetSet.reps ?? null,
    weight: targetSet.weight ?? null,
    weightUnit: targetSet.weightUnit,
    ...(targetSet.durationSeconds != null
      ? {
          durationSeconds: targetSet.durationSeconds,
          speed: targetSet.speed,
          speedUnit: targetSet.speedUnit,
          incline: targetSet.incline,
        }
      : null),
  };
}
