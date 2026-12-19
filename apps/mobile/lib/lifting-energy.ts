import { toRows, rowSets } from "./set-rows";
import type { StoredSettings, StoredWorkout } from "../services/storage";
import { weightInKg } from "./units";

export interface BodyMeasurements {
  weightKg?: number;
  bodyFatPct?: number;
  leanMassKg?: number;
  heightCm?: number;
  waistCm?: number;
  hipCm?: number;
  chestCm?: number;
  calfCm?: number;
  neckCm?: number;
  thighCm?: number;
  bicepCm?: number;
}

export function bodyMassKg(settings: StoredSettings) {
  return (
    settings.bodyMeasurements?.weightKg ??
    weightInKg(settings.bodyweight ?? 0, settings.displayUnit ?? "kg")
  );
}

// Heuristic active (above resting) energy. Reps proxy time under tension;
// set count limits how much of a long idle session can count as recovery.
export function liftingEnergy(workout: StoredWorkout, settings: StoredSettings) {
  const kg = bodyMassKg(settings);
  if (workout.kind === "rest" || !workout.endTime || !(kg > 0 && kg <= 600)) return;
  let minutes = (Date.parse(workout.endTime) - Date.parse(workout.startTime)) / 60000;
  let sets = 0,
    reps = 0;
  for (const exercise of workout.exercises) {
    for (const row of toRows(exercise.sets)) {
      let working = false;
      for (const set of rowSets(row)) {
        if (set.durationSeconds || exercise.measure === "timed") {
          minutes -= (set.durationSeconds ?? 0) / 60;
          continue;
        }
        if (set.warmup || !set.reps || set.reps <= 0) continue;
        working = true;
        reps += Math.min(20, set.reps);
      }
      if (working) sets++;
    }
  }
  if (!sets || !(minutes > 0)) return;
  const lean = settings.bodyMeasurements?.leanMassKg;
  const restingPerMinute = lean && lean <= kg ? (370 + 21.6 * lean) / 1440 : kg / 60;
  const work = Math.min(minutes, (reps * 3) / 60);
  const recovery = Math.min(minutes - work, sets * 3);
  // 5.5 and 3.5 times resting expenditure, minus the resting component.
  return restingPerMinute * (4.5 * work + 2.5 * recovery);
}

export function estimatedKcal(base?: number, avgHr?: number, count = 0) {
  if (base == null) return;
  const adjustment = avgHr && count >= 5 ? Math.max(-0.08, Math.min(0.08, (avgHr - 120) / 500)) : 0;
  return Math.round(base * (1 + adjustment));
}
