import { getPreviousSetSuggestion, lastWarmupCount } from "./previous-sets";
import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import type { StoredSet, StoredWorkout } from "../services/storage";
import { liveStateFor } from "./live-activity";
import { warmupKinds } from "./warmup-apply";

let n = 0;
const set = (reps?: number, weight?: number, side?: "L" | "R", layout?: "combined"): StoredSet => ({
  id: `s${++n}`,
  reps,
  weight,
  side,
  layout,
  weightUnit: "lbs",
  createdAt: "2026-11-05",
});

const workout = (sets: StoredSet[]): StoredWorkout => ({
  id: "w1",
  startTime: "2026-11-05T19:00:00Z",
  privacy: "friends",
  kind: "workout",
  exercises: [{ exerciseId: "bench", exerciseName: "Bench Press", sets }],
});

const deps = (
  target: number | null,
  rest: { startedAt: number; endsAt: number } | null = null,
) => ({
  targetSetCount: () => target,
  suggestion: (_e: string, _p: string | undefined, setNumber: number) =>
    setNumber <= 4
      ? { reps: 6, weight: 220, weightUnit: "lbs" }
      : { reps: null, weight: null, weightUnit: null },
  unit: "lbs",
  speedUnit: "km/h" as const,
  rest,
  now: 1000,
});

test("shows the next set against the usual count, with last and target lifts", () => {
  const w = workout([set(6, 215), set(6, 220), set(), set()]);
  expect(liveStateFor(w, 0, deps(4))).toEqual({
    exercise: "Bench Press",
    setLabel: "Set 3/4",
    detail: "Last 6×220 lbs · Target 6×220 lbs",
  });
  expect(liveStateFor(w, 0, deps(null)).setLabel).toBe("Set 3");
});

test("says when the usual set count is done", () => {
  const w = workout([set(6, 215), set(6, 220)]);
  expect(liveStateFor(w, 0, deps(2))).toMatchObject({
    setLabel: "2/2 sets done",
    detail: "Last 6×220 lbs",
  });
});

test("an L/R pair is one set; a running rest timer is passed through", () => {
  const w = workout([
    set(10, 30, "R", "combined"),
    set(10, 30, "L", "combined"),
    set(8, 30, "R"),
    set(undefined, undefined, "L"),
  ]);
  const state = liveStateFor(w, 0, deps(3, { startedAt: 500, endsAt: 2000 }));
  expect(state).toMatchObject({ setLabel: "Set 2/3", restStartedAt: 500, restEndsAt: 2000 });
  expect(state.detail.startsWith("Last 10×30 lbs ·")).toBe(true);
  // An expired rest is not shown.
  expect(liveStateFor(w, 0, deps(3, { startedAt: 0, endsAt: 900 })).restEndsAt).toBeUndefined();
});

test("the Add Exercise page shows the last exercise; an empty workout says so", () => {
  expect(liveStateFor(workout([set(5, 100)]), 1, deps(null)).exercise).toBe("Bench Press");
  expect(liveStateFor({ ...workout([]), exercises: [] }, 0, deps(null)).setLabel).toBe(
    "Add an exercise",
  );
});

test("the widget's copy of the activity attributes matches the app's", () => {
  const root = join(import.meta.dir, "..");
  const block = (p: string) => {
    const src = readFileSync(join(root, p), "utf8");
    return src.slice(
      src.indexOf("// SHARED-ATTRIBUTES-BEGIN"),
      src.indexOf("// SHARED-ATTRIBUTES-END"),
    );
  };
  const app = block("modules/uplifting-live/ios/UpliftingWorkoutAttributes.swift");
  expect(app.length).toBeGreaterThan(100);
  expect(block("targets/workout-widget/UpliftingWorkoutAttributes.swift")).toBe(app);
});

test("superset: points at the next exercise, shows both, and carries the day title", async () => {
  const { liveStateFor } = await import("./live-activity");
  const set = (id: string, reps?: number, weight?: number) => ({
    id,
    reps,
    weight,
    weightUnit: "lbs",
    createdAt: "2026-11-06T22:00:00Z",
  });
  const workout = {
    id: "w",
    startTime: "2026-11-06T22:00:00Z",
    privacy: "friends",
    kind: "workout" as const,
    exercises: [
      {
        exerciseId: "tib",
        exerciseName: "Tibialis Raise",
        sets: [set("a", 25, 0), set("b", 25, 0), set("c")],
      },
      { exerciseId: "lunge", exerciseName: "Reverse Lunge", sets: [set("d", 10, 20), set("e")] },
    ],
  };
  const state = liveStateFor(workout, 0, {
    targetSetCount: () => 3,
    suggestion: () => ({ reps: null, weight: null, weightUnit: null }),
    unit: "lbs",
    speedUnit: "km/h" as const,
    rest: null,
    now: 0,
    title: "Lower",
    supersets: [["tib", "lunge"]],
  });
  expect(state.exercise).toBe("Reverse Lunge");
  expect(state.setLabel).toBe("Next · Set 2/3");
  expect(state.superset).toBe("Tibialis Raise 2/3 · Reverse Lunge 1/3");
  expect(state.title).toBe("Lower");
  // Bodyweight reads as reps, not 25×0.
  const tib = liveStateFor(workout, 0, {
    targetSetCount: () => 3,
    suggestion: () => ({ reps: null, weight: null, weightUnit: null }),
    unit: "lbs",
    speedUnit: "km/h" as const,
    rest: null,
    now: 0,
  });
  expect(tib.detail).toBe("Last 25 reps");
});

test("a treadmill set shows km/h and its running or paused timer", () => {
  const walk = (extra: Partial<StoredSet>): StoredSet => ({
    ...set(),
    durationSeconds: 600,
    speed: 3.5,
    speedUnit: "mph",
    incline: 3.5,
    reps: 1,
    weight: 0,
    ...extra,
  });
  const base = { ...deps(null), now: 100_000 };
  const running = liveStateFor(
    workout([walk({}), { ...set(), timerStartedAt: 40_000, timerAccumMs: 30_000 }]),
    0,
    base,
  );
  // An old mph set, shown in his km/h setting.
  expect(running.detail).toStartWith("Last 10:00 · 5.6 km/h · 3.5%");
  // 60 s running plus 30 s from before a pause: counts up from 90 s ago.
  expect(running.setTimerStartedAt).toBe(10_000);
  expect(running.setTimerPaused).toBeUndefined();

  const paused = liveStateFor(workout([{ ...set(), timerAccumMs: 754_000 }]), 0, base);
  expect(paused.setTimerPaused).toBe("12:34");
  expect(paused.setTimerStartedAt).toBeUndefined();

  const none = liveStateFor(workout([walk({})]), 0, base);
  expect("setTimerStartedAt" in none || "setTimerPaused" in none).toBe(false);
});

// Alex, Dec 8: Pendulum Squat, 1 warmup + 3 working; the Lock Screen read "Set 2/4 · Last 6×45".
test("warmups are not counted: Set 1/3 after the warmup, and Last skips it", () => {
  const warm = { ...set(6, 45), warmup: true };
  const squat = (sets: StoredSet[]): StoredWorkout => ({
    ...workout(sets),
    exercises: [{ exerciseId: "pendulum", exerciseName: "Pendulum Squat", sets }],
  });
  const deps3 = {
    ...deps(3),
    rowKinds: (e: StoredWorkout["exercises"][number]) => warmupKinds(e, []),
  };

  const afterWarmup = liveStateFor(squat([warm, set(), set(), set()]), 0, deps3);
  expect(afterWarmup.setLabel).toBe("Set 1/3");
  expect(afterWarmup.detail).not.toContain("6×45");

  const afterOne = liveStateFor(squat([warm, set(6, 100), set(), set()]), 0, deps3);
  expect(afterOne.setLabel).toBe("Set 2/3");
  expect(afterOne.detail).toStartWith("Last 6×100 lbs");

  const allDone = liveStateFor(squat([warm, set(6, 100), set(6, 100), set(6, 100)]), 0, deps3);
  expect(allDone.setLabel).toBe("3/3 sets done");
});

test("superset progress does not count warmups", () => {
  const w: StoredWorkout = {
    ...workout([]),
    exercises: [
      {
        exerciseId: "pendulum",
        exerciseName: "Pendulum Squat",
        sets: [{ ...set(6, 45), warmup: true }, set(6, 100), set()],
      },
      { exerciseId: "curl", exerciseName: "Leg Curl", sets: [set(10, 80), set()] },
    ],
  };
  const state = liveStateFor(w, 0, {
    ...deps(3),
    supersets: [["pendulum", "curl"]],
    rowKinds: (e) => warmupKinds(e, []),
  });
  expect(state.superset).toBe("Pendulum Squat 1/3 · Leg Curl 1/3");
  expect(state.setLabel).toBe("Next · Set 2/3");
});

// Dec 10: the usual count is two, but three working rows are present today.
test("chest press counts today's working rows in the Lock Screen denominator", () => {
  const w = workout([set(6, 100), set(7, 215), set(), set()]);
  const previous = [set(6, 100), set(7, 215), set(6, 215)];
  const state = liveStateFor(w, 0, {
    ...deps(2),
    rowKinds: (e) => warmupKinds(e, previous),
  });
  expect(state.setLabel).toBe("Set 2/3");
});

test("Live Activity uses the active exercise profile's unit", () => {
  const w = workout([set(6, 198), set()]);
  expect(liveStateFor(w, 0, { ...deps(2), unitFor: () => "kg" }).detail).toContain("89.8 kg");
});

test("Plate Loaded Standing Leg Curl Machine uses the Uni row, not the 6×60 bilateral history", () => {
  const pair = (reps?: number, weight?: number) => [
    set(reps, weight, "R", "combined"),
    set(reps, weight, "L", "combined"),
  ];
  const history = [set(6, 60), ...pair(8, 45), ...pair(6, 50), ...pair(6, 50)];
  const previous = { curl_default: history };
  const w = workout([...pair(undefined, 45), ...pair(undefined, 50), ...pair()]);
  Object.assign(w.exercises[0], {
    exerciseId: "curl",
    exerciseName: "Plate Loaded Standing Leg Curl Machine",
    exerciseType: "plate_loaded_machine",
  });
  const state = () =>
    liveStateFor(w, 0, {
      ...deps(2),
      rowKinds: (e) => warmupKinds(e, history),
      suggestion: (id, p, n, side, opts) =>
        getPreviousSetSuggestion(previous, id, p, n, side, opts),
      getWarmupCount: (id, p, side) => lastWarmupCount(previous, id, p, side),
    });
  expect(state()).toMatchObject({ setLabel: "Set 1/3", detail: "Target 8×45 lbs" });
  w.exercises[0].sets.splice(0, 2, ...pair(8, 45));
  expect(state()).toMatchObject({ setLabel: "Set 2/3", detail: "Last 8×45 lbs · Target 6×50 lbs" });
  w.exercises[0].sets.splice(2, 2, ...pair(6, 50));
  expect(state()).toMatchObject({ setLabel: "Set 3/3", detail: "Last 6×50 lbs · Target 6×50 lbs" });
  w.exercises[0].sets = [set()];
  expect(state().detail).toBe("Target 6×60 lbs");
});

test("Split respects each unfinished side and entered values in the profile unit", () => {
  const w = workout([set(undefined, 45, "R"), set(7, undefined, "L")]);
  const state = () =>
    liveStateFor(w, 0, {
      ...deps(2),
      unitFor: () => "kg",
      suggestion: (_id, _p, _n, side) => ({
        reps: side === "R" ? 8 : 6,
        weight: side === "R" ? 55 : 50,
        weightUnit: "lbs",
      }),
    });
  expect(state().detail).toBe("Target R 8×20.41 kg / L 7×22.7 kg");
  w.exercises[0].sets[0].reps = 8;
  expect(state().detail).toBe("Target L 7×22.7 kg");
});

test("Uni uses the visible L fallback and respects pending warmup slots", () => {
  const pair = [
    set(undefined, undefined, "R", "combined"),
    set(undefined, undefined, "L", "combined"),
  ];
  const w = workout([
    ...pair,
    set(undefined, undefined, "R", "combined"),
    set(undefined, undefined, "L", "combined"),
  ]);
  const state = () =>
    liveStateFor(w, 0, {
      ...deps(2),
      rowKinds: (e) => warmupKinds(e, []),
      getWarmupCount: () => 1,
      suggestion: (_id, _p, n, side, opts) =>
        side === "L" && n === 1
          ? { reps: opts?.warmup ? 10 : 8, weight: opts?.warmup ? 25 : 45, weightUnit: "lbs" }
          : { reps: null, weight: null, weightUnit: null },
    });
  expect(state()).toMatchObject({ setLabel: "Warmup 1", detail: "Target 10×25 lbs" });
  for (const s of pair) Object.assign(s, { warmup: true, reps: 10, weight: 25 });
  expect(state()).toMatchObject({ setLabel: "Set 1/2", detail: "Target 8×45 lbs" });
});
