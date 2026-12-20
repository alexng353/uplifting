import { expect, test } from "bun:test";
import { liftingEnergy, estimatedKcal } from "./lifting-energy";
import type { StoredSettings, StoredWorkout } from "../services/storage";
import { watchStats, healthWorkoutFor } from "./apple-health";

const base: StoredWorkout = {
  id: "w1",
  startTime: "2026-11-02T18:00:00Z",
  endTime: "2026-11-02T19:02:00Z",
  privacy: "friends",
  kind: "workout",
  exercises: [
    {
      exerciseId: "bench",
      exerciseName: "Bench",
      sets: [{ id: "s", reps: 5, weight: 100, weightUnit: "kg", createdAt: "2026-11-02" }],
    },
  ],
};

test("a finished workout keeps its times and its id", () => {
  expect(healthWorkoutFor(base)).toEqual({
    start: new Date("2026-11-02T18:00:00Z"),
    end: new Date("2026-11-02T19:02:00Z"),
    metadata: { HKExternalUUID: "w1", HKIndoorWorkout: true },
  });
});

test("rest days, unfinished, empty and zero-length workouts stay out of Health", () => {
  expect(healthWorkoutFor({ ...base, kind: "rest" })).toBeNull();
  expect(healthWorkoutFor({ ...base, endTime: undefined })).toBeNull();
  expect(healthWorkoutFor({ ...base, exercises: [] })).toBeNull();
  expect(healthWorkoutFor({ ...base, exercises: [{ ...base.exercises[0], sets: [] }] })).toBeNull();
  expect(
    healthWorkoutFor({
      ...base,
      exercises: [
        { ...base.exercises[0], sets: [{ id: "e", weightUnit: "kg", createdAt: "2026-11-02" }] },
      ],
    }),
  ).toBeNull();
  expect(healthWorkoutFor({ ...base, endTime: base.startTime })).toBeNull();
});

test("Watch-only raw measurements survive independent missing permissions", () => {
  const sample = (quantity: number, productType = "Watch6,2") => ({
    sourceRevision: { productType },
    quantity,
  });
  expect(
    watchStats(
      [sample(90), sample(151), sample(180, "iPhone")],
      [sample(304.5), sample(201), sample(500, "iPhone")],
    ),
  ).toEqual({ avg_hr: 120.5, max_hr: 151, hr_sample_count: 2, watch_active_kcal: 505.5 });
  expect(watchStats([], [sample(42)]).avg_hr).toBeUndefined();
  expect(watchStats([sample(92)], []).watch_active_kcal).toBeUndefined();
});

test("lifting estimate bounds HR and discounts long rests, warmups and timed work", () => {
  const settings = {
    bodyweight: 225,
    displayUnit: "lbs",
    bodyMeasurements: { leanMassKg: 225 * 0.45359237 * 0.78 },
  } as StoredSettings;
  const session = (count: number, minutes: number): StoredWorkout => ({
    ...base,
    endTime: new Date(Date.parse(base.startTime) + minutes * 60000).toISOString(),
    exercises: [
      {
        ...base.exercises[0],
        sets: Array.from({ length: count }, () => ({ ...base.exercises[0].sets[0], reps: 10 })),
      },
    ],
  });
  // 79.606 kg lean mass, 11 minutes of work plus 49 minutes of recovery.
  expect(liftingEnergy(session(22, 60), settings)).toBeCloseTo(249.57653, 4);
  for (const minutes of [60, 75]) {
    const energy = liftingEnergy(session(22, minutes), settings)!;
    expect(estimatedKcal(energy)!).toBeGreaterThanOrEqual(250);
    expect(estimatedKcal(energy, 220, 100)!).toBeLessThan(400);
    expect(estimatedKcal(energy, 220, 100)).toBe(Math.round(energy * 1.08));
    expect(estimatedKcal(energy, 220, 1)).toBe(Math.round(energy));
  }
  expect(liftingEnergy(session(22, 60), { ...settings, bodyMeasurements: undefined })).toBeCloseTo(
    ((225 * 0.45359237) / 60) * 172,
  );
  expect(liftingEnergy(session(1, 120), settings)!).toBeLessThan(20);
  const mixed = session(2, 60);
  mixed.exercises[0].sets[0].warmup = true;
  mixed.exercises[0].sets[1].durationSeconds = 300;
  expect(liftingEnergy(mixed, settings)).toBeUndefined();
  expect(liftingEnergy(base, { ...settings, bodyweight: null })).toBeUndefined();
});
