import type { StoredWorkoutExercise, StoredSet } from "../services/storage";
import { suggestionSlot, type SetSuggestion } from "./previous-sets";
import { rowSets, type SetRow } from "./set-rows";
import { convertWeight } from "./units";
import type { WarmupKind } from "./warmup";

export type SuggestionLookup = (
  exerciseId: string,
  profileId: string | undefined,
  n: number,
  side?: "R" | "L",
  opts?: { warmup?: boolean },
) => SetSuggestion;
export type WarmupLookup = (
  exerciseId: string,
  profileId: string | undefined,
  side?: "R" | "L",
) => number;

// Resolve history against the original rows. Removing warmups first shifts pending
// slots and can make a sided row pick a different suggestion on the Lock Screen.
export function rowSuggestions(
  exercise: StoredWorkoutExercise,
  rows: SetRow[],
  kinds: readonly WarmupKind[],
  getSuggestion: SuggestionLookup,
  getWarmupCount: WarmupLookup = () => 0,
) {
  const rowsDone = rows.map((r) => rowSets(r).every((s) => s.reps != null && s.weight != null));
  const flags = rows.map((r) => rowSets(r).find((s) => s.warmup != null)?.warmup);
  const slotFor = (index: number, side?: "L" | "R") =>
    suggestionSlot(
      kinds,
      rowsDone,
      index,
      getWarmupCount(exercise.exerciseId, exercise.profileId, side),
      flags,
    );
  const suggestFor = (index: number, side?: "L" | "R") => {
    const slot = slotFor(index, side);
    return getSuggestion(exercise.exerciseId, exercise.profileId, slot.n, side, {
      warmup: slot.warmup,
    });
  };
  return { rowsDone, slotFor, suggestFor };
}

export function displaySet(storedSet: StoredSet, displayUnit: string) {
  return {
    ...storedSet,
    weight:
      storedSet.weight == null
        ? undefined
        : convertWeight(storedSet.weight, storedSet.weightUnit, displayUnit, 2),
    weightUnit: displayUnit,
  };
}
export const DEFAULT_REPS = 10;
export const DEFAULT_WEIGHT = 20;

/** What a row can copy from history, in its own unit; defaults stay hints. */
export function acceptValues(set: StoredSet, suggestion: SetSuggestion, isBodyweight?: boolean) {
  const acceptReps = suggestion.reps ?? undefined;
  const acceptWeight =
    suggestion.weight != null
      ? convertWeight(suggestion.weight, suggestion.weightUnit ?? set.weightUnit, set.weightUnit)
      : isBodyweight && acceptReps != null
        ? 0
        : undefined;
  // Fill only the empty fields so a value typed by hand is never overwritten.
  const updates: Partial<StoredSet> = {};
  if (set.reps == null && acceptReps != null) updates.reps = acceptReps;
  if (set.weight == null && acceptWeight != null) updates.weight = acceptWeight;
  return {
    updates,
    canAccept: Object.keys(updates).length > 0,
    isFilled: set.reps != null && set.weight != null,
    suggestedReps: acceptReps ?? DEFAULT_REPS,
    suggestedWeight: acceptWeight ?? (isBodyweight ? 0 : DEFAULT_WEIGHT),
  };
}
