import { useCallback, useSyncExternalStore } from "react";
import {
  getExerciseUnit,
  getExerciseUnitVersion,
  subscribeExerciseUnits,
  setExerciseUnit,
} from "../services/storage";
import type { WeightUnit } from "../lib/units";

export function useExerciseUnits(globalUnit: WeightUnit) {
  const version = useSyncExternalStore(subscribeExerciseUnits, getExerciseUnitVersion);
  const getUnit = useCallback(
    (exerciseId: string, profileId?: string | null): WeightUnit =>
      getExerciseUnit(exerciseId, profileId) ?? globalUnit,
    [globalUnit],
  );
  return {
    version,
    getUnit,
    getOverride: getExerciseUnit,
    setUnit: setExerciseUnit,
  };
}
