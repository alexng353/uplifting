import type { StoredSet, StoredWorkout, StoredWorkoutExercise } from "../services/storage";
import type { SetSuggestion } from "./previous-sets";
import { fromRows, rowSets, toRows } from "./set-rows";
import { convertWeight } from "./units";
import {
  formatDuration,
  formatTimedSet,
  isTimedSet,
  liftLabel,
  timerClockStart,
  timerElapsedMs,
  timerRunning,
  hasTimer,
  type SpeedUnit,
} from "./timed";
import { supersetProgress } from "./supersets";
import type { WarmupKind } from "./warmup";

/** What the Live Activity shows. Mirrors UpliftingWorkoutAttributes.ContentState. */
export interface LiveWorkoutState {
  exercise: string;
  setLabel: string;
  detail: string;
  restStartedAt?: number;
  restEndsAt?: number;
  title?: string;
  superset?: string;
  /** A running set timer: epoch ms it would have started at, so the widget counts up. */
  setTimerStartedAt?: number;
  /** A paused set timer's time, e.g. "12:34". */
  setTimerPaused?: string;
}

export interface RestWindow {
  startedAt: number;
  endsAt: number;
}

export interface LiveStateDeps {
  targetSetCount: (exerciseId: string, profileId?: string) => number | null;
  suggestion: (
    exerciseId: string,
    profileId: string | undefined,
    setNumber: number,
  ) => SetSuggestion;
  unit: string;
  unitFor?: (exercise: StoredWorkoutExercise) => string;
  /** Treadmill speed is shown in this unit (Settings -> Speed Unit). */
  speedUnit: SpeedUnit;
  rest: RestWindow | null;
  now: number;
  /** The day label (picked at Start, or inferred once there's enough to go on). */
  title?: string;
  /** Live superset groups (lib/supersets); none when omitted. */
  supersets?: string[][];
  /**
   * Warmup or working per row, as the workout screen shows it (lib/warmup-apply). The Lock
   * Screen counts working sets only: "Set 1/3" after a warmup, never "Set 2/4".
   */
  rowKinds?: (exercise: StoredWorkoutExercise) => readonly WarmupKind[];
}

/** The workout with warmup rows left out, so set numbers, Last and progress skip them. */
function workingOnly(workout: StoredWorkout, deps: LiveStateDeps): StoredWorkout {
  const kindsOf = deps.rowKinds;
  if (!kindsOf) return workout;
  return {
    ...workout,
    exercises: workout.exercises.map((e) => {
      const kinds = kindsOf(e);
      if (!kinds.includes("warmup")) return e;
      // Rebuilt from whole rows, so L/R pairs stay paired as they were.
      return { ...e, sets: fromRows(toRows(e.sets).filter((_, i) => kinds[i] !== "warmup")) };
    }),
  };
}

/** A set counts as done once both fields hold a value, the same as the green check. */
export function isSetDone(set: StoredSet): boolean {
  return set.reps != null && set.weight != null;
}

// "25 reps" for bodyweight-only sets, never "25×0 lbs".
const lift = liftLabel;

function rowLift(sets: StoredSet[], unit: string, speedUnit: SpeedUnit): string | null {
  const done = sets.filter(isSetDone);
  if (done.length === 0) return null;
  const labels = done.map((s) =>
    isTimedSet(s)
      ? formatTimedSet(s, speedUnit)
      : lift(s.reps!, convertWeight(s.weight!, s.weightUnit, unit), unit),
  );
  // An L/R pair with equal sides reads as one lift.
  return labels.every((l) => l === labels[0]) ? labels[0] : labels.join(" / ");
}

/**
 * The exercise to show: the one on screen, or the last one with sets when the
 * Add Exercise page is showing.
 */
function exerciseFor(workout: StoredWorkout, index: number): StoredWorkoutExercise | undefined {
  const onScreen = workout.exercises[index];
  if (onScreen) return onScreen;
  return workout.exercises.at(-1);
}

/** The set timer on the Lock Screen: the running one, else a paused one; none when off. */
function setTimerState(
  workout: StoredWorkout,
  now: number,
): Pick<LiveWorkoutState, "setTimerStartedAt" | "setTimerPaused"> {
  const sets = workout.exercises.flatMap((e) => e.sets).filter(hasTimer);
  const running = sets.find(timerRunning);
  if (running) return { setTimerStartedAt: timerClockStart(running, now) };
  const paused = sets[0];
  return paused
    ? { setTimerPaused: formatDuration(Math.floor(timerElapsedMs(paused, now) / 1000)) }
    : {};
}

export function liveStateFor(
  full: StoredWorkout,
  activeIndex: number,
  deps: LiveStateDeps,
): LiveWorkoutState {
  const titled = {
    ...(deps.title ? { title: deps.title } : {}),
    ...setTimerState(full, deps.now),
  };
  // Everything below counts working sets only; exercises keep their indexes.
  const workout = workingOnly(full, deps);
  const inner = { ...deps, rowKinds: undefined };
  // In a superset the Lock Screen points at the next exercise of the round and shows
  // every member's progress.
  const active = exerciseFor(workout, activeIndex);
  const group = active && deps.supersets?.find((g) => g.includes(active.exerciseId));
  if (group) {
    const doneRows = (id: string) => {
      const e = workout.exercises.find((x) => x.exerciseId === id);
      return e ? toRows(e.sets).filter((r) => rowSets(r).every(isSetDone)).length : 0;
    };
    const start = group.indexOf(active.exerciseId);
    const order = [...group.slice(start + 1), ...group.slice(0, start + 1)];
    const fewest = Math.min(...order.map(doneRows));
    const nextId = order.find((id) => doneRows(id) === fewest)!;
    const nextIndex = workout.exercises.findIndex((e) => e.exerciseId === nextId);
    const base = liveStateFor(workout, nextIndex, { ...inner, supersets: undefined });
    const progress = supersetProgress(group, workout.exercises, (id) =>
      deps.targetSetCount(id, workout.exercises.find((e) => e.exerciseId === id)?.profileId),
    );
    return { ...base, setLabel: `Next · ${base.setLabel}`, superset: progress, ...titled };
  }
  return { ...singleState(workout, activeIndex, inner), ...titled };
}

function singleState(
  workout: StoredWorkout,
  activeIndex: number,
  deps: LiveStateDeps,
): LiveWorkoutState {
  const rest =
    deps.rest && deps.rest.endsAt > deps.now
      ? { restStartedAt: deps.rest.startedAt, restEndsAt: deps.rest.endsAt }
      : {};
  const exercise = exerciseFor(workout, activeIndex);
  if (!exercise) {
    return { exercise: "Workout", setLabel: "Add an exercise", detail: "", ...rest };
  }

  const unit = deps.unitFor?.(exercise) ?? deps.unit;
  const rows = toRows(exercise.sets);
  const doneRows = rows.filter((row) => rowSets(row).every(isSetDone));
  const nextIndex = rows.findIndex((row) => !rowSets(row).every(isSetDone));
  // Every row done: the next set would be a new one.
  const setNumber = (nextIndex === -1 ? rows.length : nextIndex) + 1;
  const usualTarget = deps.targetSetCount(exercise.exerciseId, exercise.profileId);
  // Extra working rows belong to today's workout even when history usually stops earlier.
  const target = usualTarget == null ? null : Math.max(usualTarget, rows.length);
  const allDone = target != null && doneRows.length >= target && nextIndex === -1;
  const setLabel = allDone
    ? `${doneRows.length}/${target} sets done`
    : target != null
      ? `Set ${setNumber}/${target}`
      : `Set ${setNumber}`;

  const parts: string[] = [];
  const lastRow = doneRows.at(-1);
  const last = lastRow ? rowLift(rowSets(lastRow), unit, deps.speedUnit) : null;
  if (last) parts.push(`Last ${last}`);
  if (!allDone) {
    const s = deps.suggestion(exercise.exerciseId, exercise.profileId, setNumber);
    if (s.durationSeconds != null) {
      parts.push(`Target ${formatTimedSet(s, deps.speedUnit)}`);
    } else if (s.reps != null) {
      const w = convertWeight(s.weight ?? 0, s.weightUnit ?? unit, unit);
      parts.push(`Target ${lift(s.reps, w, unit)}`);
    }
  }

  return { exercise: exercise.exerciseName, setLabel, detail: parts.join(" · "), ...rest };
}
