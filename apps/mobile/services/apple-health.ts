import { Platform } from "react-native";
import { healthWorkoutFor, watchStats } from "../lib/apple-health";
import type { StoredWorkout } from "./storage";

// Loaded on demand so Android, web and bun tests never touch the native module.
const loadHealthKit = () => import("@kingstinct/react-native-healthkit");

const WORKOUT_TYPE = "HKWorkoutTypeIdentifier" as const;
const ACTIVE_ENERGY = "HKQuantityTypeIdentifierActiveEnergyBurned" as const;
const HEART_RATE = "HKQuantityTypeIdentifierHeartRate" as const;

export type HealthConnection = "granted" | "denied" | "unavailable";

/**
 * Asks once for permission to save workouts (with their active energy) and to read heart
 * rate and energy back for the live session. Reading more later (e.g. walks for the gym
 * gate) only needs a type added to `toRead`; iOS then asks for just the new type.
 */
export async function connectAppleHealth(): Promise<HealthConnection> {
  if (Platform.OS !== "ios") return "unavailable";
  const healthKit = await loadHealthKit();
  if (!(await healthKit.isHealthDataAvailableAsync())) return "unavailable";
  await healthKit.requestAuthorization({
    toShare: [WORKOUT_TYPE, ACTIVE_ENERGY],
    toRead: [WORKOUT_TYPE, ACTIVE_ENERGY, HEART_RATE],
  });
  // requestAuthorization resolves even when the user declines, so read the status.
  return healthKit.authorizationStatusFor(WORKOUT_TYPE) ===
    healthKit.AuthorizationStatus.sharingAuthorized
    ? "granted"
    : "denied";
}

// Read consent is independent of workout sharing. HealthKit hides read denials.
export async function requestWatchReadAccess(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  const hk = await loadHealthKit();
  if (!(await hk.isHealthDataAvailableAsync())) return false;
  return hk.requestAuthorization({ toRead: [HEART_RATE, ACTIVE_ENERGY] });
}

export async function saveWorkoutToAppleHealth(workout: StoredWorkout): Promise<void> {
  if (Platform.OS !== "ios") return;
  const entry = healthWorkoutFor(workout);
  if (!entry) return;
  const healthKit = await loadHealthKit();
  // Permission can be revoked in the Health app at any time; skip quietly then.
  if (
    healthKit.authorizationStatusFor(WORKOUT_TYPE) !==
    healthKit.AuthorizationStatus.sharingAuthorized
  ) {
    return;
  }
  await healthKit.saveWorkoutSample(
    healthKit.WorkoutActivityType.traditionalStrengthTraining,
    [],
    entry.start,
    entry.end,
    undefined,
    entry.metadata,
  );
}

// Only Watch samples, so the phone's live session cannot double-count energy.
export async function readWatchStats(startDate: Date, endDate: Date) {
  const empty = watchStats([], []);
  if (Platform.OS !== "ios" || !(endDate > startDate)) return empty;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const query = async () => {
      const hk = await loadHealthKit();
      if (!(await hk.isHealthDataAvailableAsync())) return empty;
      const options = {
        limit: 0,
        filter: { date: { startDate, endDate, strictStartDate: true, strictEndDate: true } },
      };
      const [heart, energy] = await Promise.all([
        hk.queryQuantitySamples(HEART_RATE, { ...options, unit: "count/min" }).catch(() => []),
        hk.queryQuantitySamples(ACTIVE_ENERGY, { ...options, unit: "kcal" }).catch(() => []),
      ]);
      return watchStats(heart, energy);
    };
    return await Promise.race([
      query(),
      new Promise<typeof empty>((resolve) => {
        timer = setTimeout(() => resolve(empty), 4000);
      }),
    ]);
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
}
