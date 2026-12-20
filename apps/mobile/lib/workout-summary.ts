import { previousFor, withWarmupFlags } from "./warmup-apply";
import type { StoredPreviousSets, StoredSet, StoredWorkoutExercise } from "../services/storage";
import { convertWeight } from "./units";
import { rowSets, toRows } from "./set-rows";
import { formatTimedSet, isTimedSet, withTimersStopped, type SpeedUnit } from "./timed";

/** A set counts once it has reps, the same rule finishWorkout uses before saving. */
export function isLoggedSet(set: StoredSet): boolean {
  return set.reps != null && set.reps > 0;
}

/** The preview, manual finish and auto-cap all classify the same logged sets. */
export function finishedExercises(
  exercises: StoredWorkoutExercise[],
  now: number,
  previous: StoredPreviousSets,
) {
  return withTimersStopped(exercises, now).map((e) => {
    const sets = e.sets.filter(isLoggedSet);
    return {
      ...e,
      sets: withWarmupFlags({ ...e, sets }, previousFor(previous, e.exerciseId, e.profileId)),
    };
  });
}

export interface SummaryExercise {
  exerciseId: string;
  exerciseName: string;
  /** Numbered sets as the workout screen shows them (an L/R pair is one set). */
  setCount: number;
  /** One label per logged set: bilateral as-is, pairs as `… L/R` or `R … · L …`. */
  labels: string[];
}

export interface WorkoutSummaryStats {
  exercises: SummaryExercise[];
  totalSets: number;
  totalReps: number;
  totalVolume: number;
}

/**
 * What the Finish sheet shows. Empty rows and grey suggestions are left out, so the
 * numbers match what is saved and synced. Reps and volume count both sides of a pair.
 */
export function summarizeWorkout(
  exercises: Pick<StoredWorkoutExercise, "exerciseId" | "exerciseName" | "profileId" | "sets">[],
  format: (
    set: StoredSet,
    exercise: Pick<StoredWorkoutExercise, "exerciseId" | "profileId">,
  ) => string,
  speedUnit: SpeedUnit = "km/h",
  volumeUnit?: string,
): WorkoutSummaryStats {
  const unit = volumeUnit ?? exercises[0]?.sets[0]?.weightUnit ?? "kg";
  let totalReps = 0;
  let totalVolume = 0;
  const out: SummaryExercise[] = [];
  for (const exercise of exercises) {
    const labels: string[] = [];
    for (const row of toRows(exercise.sets)) {
      const logged = rowSets(row).filter(isLoggedSet);
      if (logged.length === 0) continue;
      for (const s of logged) {
        if (isTimedSet(s)) continue;
        totalReps += s.reps ?? 0;
        totalVolume += (s.reps ?? 0) * convertWeight(s.weight ?? 0, s.weightUnit, unit);
      }
      if (row.kind === "bilateral") {
        labels.push(
          isTimedSet(row.set) ? formatTimedSet(row.set, speedUnit) : format(row.set, exercise),
        );
        continue;
      }
      const right = row.right && isLoggedSet(row.right) ? row.right : undefined;
      const left = row.left && isLoggedSet(row.left) ? row.left : undefined;
      if (right && left && format(right, exercise) === format(left, exercise)) {
        labels.push(`${format(right, exercise)} L/R`);
      } else {
        labels.push(
          [right && `R ${format(right, exercise)}`, left && `L ${format(left, exercise)}`]
            .filter(Boolean)
            .join(" · "),
        );
      }
    }
    if (labels.length === 0) continue;
    out.push({
      exerciseId: exercise.exerciseId,
      exerciseName: exercise.exerciseName,
      setCount: labels.length,
      labels,
    });
  }
  const totalSets = out.reduce((sum, e) => sum + e.setCount, 0);
  return { exercises: out, totalSets, totalReps, totalVolume };
}
