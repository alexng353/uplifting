import { useEffect, useState } from "react";
import { liveStateFor } from "../lib/live-activity";
import { getActiveSlide, subscribeActiveSlide } from "../lib/active-slide";
import { upliftingLive } from "../modules/uplifting-live";
import { clearRest, getRest, subscribeRest } from "../services/rest-timer";
import { getPreviousSetSuggestion, lastWarmupCount } from "../lib/previous-sets";
import { useExerciseUnits } from "./useExerciseUnits";
import { useSettings } from "./useSettings";
import { supersetGroups, useWorkout } from "./useWorkout";
import { inferDayTitle } from "../lib/day-types";
import { speedUnitSetting } from "../lib/timed";
import { previousFor, warmupKinds } from "../lib/warmup-apply";
import { targetSetCount } from "../lib/target-sets";
import {
  getExercises,
  getPreviousSets,
  getSetCounts,
  subscribeSetCounts,
  type StoredWorkout,
} from "../services/storage";

/** "Leg day" or "Upper" from what has been logged, when no day was picked at Start. */
function inferredTitle(workout: StoredWorkout): string | null {
  const logged = workout.exercises
    .filter((e) => e.sets.some((s) => s.reps != null && s.reps > 0))
    .map((e) => e.exerciseId);
  const byId = new Map(getExercises().map((e) => [e.id, e.primaryMuscles]));
  return inferDayTitle(logged, (id) => byId.get(id) ?? []);
}

/**
 * Keeps the workout Live Activity (Lock Screen + Dynamic Island) in step with the
 * workout: started with the workout, updated on every change, ended at Finish/cancel.
 * Mounted once in the tab layout.
 */
export function useLiveActivity(): void {
  const { workout } = useWorkout();
  const [activeIndex, setActiveIndex] = useState(getActiveSlide);
  useEffect(() => subscribeActiveSlide(setActiveIndex), []);
  // Bumped when the exercise page rebuilds the usual set counts, so the "/3" follows.
  const [countsVersion, setCountsVersion] = useState(0);
  useEffect(() => subscribeSetCounts(() => setCountsVersion((v) => v + 1)), []);
  const { getDisplayUnit, settings } = useSettings();
  const unit = getDisplayUnit();
  const { getUnit, version: unitsVersion } = useExerciseUnits(unit);
  const speedUnit = speedUnitSetting(settings.speedUnit);
  const [rest, setRest] = useState(getRest);

  useEffect(() => subscribeRest(setRest), []);

  // When the rest runs out, drop it so the activity goes back to the workout clock.
  useEffect(() => {
    if (!rest) return;
    const timer = setTimeout(clearRest, Math.max(0, rest.endsAt - Date.now()) + 250);
    return () => clearTimeout(timer);
  }, [rest]);

  const workoutId = workout?.id ?? null;
  useEffect(() => {
    const live = upliftingLive();
    if (!live?.isLiveActivitySupported()) return;
    if (!workout) {
      clearRest();
      live.endActivities(null).catch(() => {});
      return;
    }
    // Read fresh each time: this hook mounts at launch, before the exercise page rebuilds
    // the counts from history (warmups out). A count cached at launch read "Set 2/4".
    const previous = getPreviousSets();
    const counts = getSetCounts();
    const state = liveStateFor(workout, activeIndex, {
      targetSetCount: (exerciseId, profileId) =>
        targetSetCount(counts, previous, exerciseId, profileId),
      suggestion: (...args) => getPreviousSetSuggestion(previous, ...args),
      getWarmupCount: (...args) => lastWarmupCount(previous, ...args),
      unit,
      unitFor: (e) => getUnit(e.exerciseId, e.profileId),
      speedUnit,
      rest,
      now: Date.now(),
      title: workout.dayTypeName ?? inferredTitle(workout) ?? undefined,
      supersets: supersetGroups(workout),
      // The same warmup call the workout screen makes, so the Lock Screen counts alike.
      rowKinds: (e) => warmupKinds(e, previousFor(previous, e.exerciseId, e.profileId)),
    });
    live.startOrUpdateActivity(workout.id, Date.parse(workout.startTime), state).catch(() => {});
  }, [
    workout,
    workoutId,
    activeIndex,
    rest,
    unit,
    speedUnit,
    countsVersion,
    unitsVersion,
    getUnit,
  ]);
}
