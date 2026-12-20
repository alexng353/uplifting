import type { StoredWorkout } from "../services/storage";

export interface HealthWorkout {
  start: Date;
  end: Date;
  metadata: Record<string, string | boolean>;
}

/** What a finished workout becomes in Health, or null when it shouldn't go there. */
export function healthWorkoutFor(workout: StoredWorkout): HealthWorkout | null {
  if ((workout.kind ?? "workout") !== "workout" || !workout.endTime) return null;
  // Both Finish and the auto-cap path can carry empty rows; only sets with reps count.
  const hasWork = workout.exercises.some((exercise) =>
    exercise.sets.some((set) => set.reps != null && set.reps > 0),
  );
  if (!hasWork) return null;
  const start = new Date(workout.startTime);
  const end = new Date(workout.endTime);
  if (!(end.getTime() > start.getTime())) return null;
  return {
    start,
    end,
    // HKMetadataKeyExternalUUID ties the Health entry back to this workout.
    metadata: { HKExternalUUID: workout.id, HKIndoorWorkout: true },
  };
}

interface Reading {
  quantity: number;
  sourceRevision: { productType?: string };
  device?: { model?: string; hardwareVersion?: string };
}

function watchValues(samples: readonly Reading[]) {
  return samples
    .filter(
      (s) =>
        s.sourceRevision.productType?.startsWith("Watch") ||
        s.device?.hardwareVersion?.startsWith("Watch") ||
        s.device?.model === "Watch",
    )
    .map((s) => s.quantity)
    .filter((n) => Number.isFinite(n) && n >= 0);
}

export function watchStats(heart: readonly Reading[], energy: readonly Reading[]) {
  const rates = watchValues(heart).filter((n) => n > 0 && n <= 300);
  const kcal = watchValues(energy);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return {
    avg_hr: rates.length ? sum(rates) / rates.length : undefined,
    max_hr: rates.length ? rates.reduce((a, b) => Math.max(a, b)) : undefined,
    hr_sample_count: rates.length || undefined,
    watch_active_kcal: kcal.length ? sum(kcal) : undefined,
  };
}
