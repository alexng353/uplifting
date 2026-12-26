import type { Coordinates } from "../lib/nearby-gym";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { z } from "zod";
import type { QueuedCheckin } from "../lib/gym-checkins";
import { recordSetCount, setCountKey, type SetCountHistory } from "../lib/target-sets";
import type { SideMode } from "../lib/set-rows";

// In-memory cache for synchronous reads, persisted to AsyncStorage
const cache = new Map<string, string>();
let hydrated = false;

// Hydrate cache from AsyncStorage on startup
export async function hydrateStorage(): Promise<void> {
  if (hydrated) return;
  const keys = await AsyncStorage.getAllKeys();
  if (keys.length > 0) {
    const entries = await AsyncStorage.multiGet(keys);
    for (const [key, value] of entries) {
      if (key && value) cache.set(key, value);
    }
  }
  hydrated = true;
}

const storage = {
  getString(key: string): string | undefined {
    return cache.get(key);
  },
  set(key: string, value: string): void {
    cache.set(key, value);
    AsyncStorage.setItem(key, value);
  },
  delete(key: string): void {
    cache.delete(key);
    AsyncStorage.removeItem(key);
  },
  clearAll(): void {
    cache.clear();
    AsyncStorage.clear();
  },
};

// Storage keys
export const STORAGE_KEYS = {
  CURRENT_WORKOUT: "current_workout",
  SETTINGS: "settings",
  EXERCISES: "exercises",
  PREVIOUS_SETS: "previous_sets",
  PROFILES: "profiles",
  LAST_SYNC: "last_sync",
  PENDING_WORKOUT: "pending_workout",
  WORKOUT_LAST_SLIDE: "workout_last_slide",
  GYMS: "gyms",
  CURRENT_GYM: "current_gym",
  MANUAL_GYM_WORKOUT: "manual_gym_workout",
  GYM_PROFILE_MAP: "gym_profile_map",
  EXERCISE_SEQUENCES: "exercise_sequences",
  TODAY_REST_DAY: "today_rest_day",
  GYM_CHECKINS: "gym_checkins",
  GYM_CHECKINS_USER: "gym_checkins_user",
  SET_COUNTS: "set_counts",
  SIDE_DEFAULTS: "side_defaults",
  EXERCISE_UNITS: "exercise_weight_units",
  DAY_TYPES: "day_types",
  HEALTH_PROMPTED: "apple_health_prompted",
  HEALTH_STATS: "apple_health_stats",
} as const;

// Workout kind type
export type WorkoutKind = "workout" | "rest";

// Types for stored data
export interface StoredWorkout {
  liftingBaseKcal?: number;
  syncWatch?: boolean;
  id: string;
  startTime: string;
  endTime?: string;
  exercises: StoredWorkoutExercise[];
  name?: string;
  privacy: string;
  gymLocation?: string;
  kind: WorkoutKind;
  /** Day type picked at Start (Upper, Lower, ...). Device-only. */
  dayTypeId?: string;
  dayTypeName?: string;
  /** Superset pairs he marked "not a superset" (lib/supersets pairKey). */
  notSupersets?: string[];
  /** Superset groups seen during the workout, kept for history and suggestions. */
  supersets?: string[][];
}

export interface StoredWorkoutLastSlide {
  workoutId: string;
  slideIndex: number;
}

export interface StoredWorkoutExercise {
  exerciseId: string;
  profileId?: string;
  exerciseName: string;
  exerciseType?: string;
  /** "timed" logs duration, speed and incline instead of reps x weight. */
  measure?: "weights" | "timed";
  sets: StoredSet[];
  isUnilateral?: boolean;
}

export interface StoredSet {
  id: string;
  reps?: number;
  weight?: number;
  weightUnit: string;
  createdAt: string;
  // On sided sets: "combined" shows this L/R pair in one row (unilateral mode). Absent
  // means separate rows (split). Device-only; the server never sees it.
  layout?: "combined";
  side?: "L" | "R";
  bodyweight?: number;
  /** Added by auto-add-set, not by him: only these empty rows may be trimmed on blur. */
  autoAdded?: boolean;
  /** When this set was logged (became done); orders sets for superset detection. */
  doneAt?: string;
  /** Long-press override: true = warmup, false = working; absent = automatic. */
  warmup?: boolean;
  // Timed sets only (lib/timed): reps is 1 and weight 0 once a duration is in.
  durationSeconds?: number;
  speed?: number;
  speedUnit?: string;
  incline?: number;
  distance?: number;
  distanceUnit?: string;
  /** Set timer (lib/timed), device-only: epoch ms of the running stretch's start. */
  timerStartedAt?: number;
  /** Time from earlier stretches (before a pause), in ms. */
  timerAccumMs?: number;
}

export interface RepRangeConfig {
  label: string;
  min: number;
  max: number;
  color: string;
}

export const DEFAULT_REP_RANGES: RepRangeConfig[] = [
  { label: "1 rep", min: 1, max: 1, color: "#ef4444" },
  { label: "2-5 reps", min: 2, max: 5, color: "#f97316" },
  { label: "6-8 reps", min: 6, max: 8, color: "#5DB4FF" },
  { label: "9-12 reps", min: 9, max: 12, color: "#22c55e" },
  { label: "12+ reps", min: 13, max: 9999, color: "#ffffff" },
];

export interface StoredSettings {
  // Device-only: Health permission belongs to this phone, so it never syncs.
  appleHealth: boolean;
  displayUnit: "kg" | "lbs" | null;
  // Device-only: treadmill speed is shown and typed in this unit (lib/timed).
  speedUnit: "km/h" | "mph";
  maxWorkoutDurationMinutes: number;
  defaultRestTimerSeconds: number;
  defaultPrivacy: string;
  shareGymLocation: boolean;
  // Sharing settings
  shareOnlineStatus: boolean;
  shareWorkoutStatus: boolean;
  shareWorkoutHistory: boolean;
  // Current gym
  currentGymId: string | null;
  // Workout behavior
  autoAddSet: boolean;
  autoRemoveEmptySet: boolean;
  syncWatch?: boolean;
  bodyMeasurements?: import("../lib/lifting-energy").BodyMeasurements;
  // Legacy display-unit value, also used by bodyweight sets.
  bodyweight: number | null;
  // Chart rep range colors
  repRanges: RepRangeConfig[] | null;
  // Appearance
  colorScheme: "light" | "dark" | "system";
}

export interface StoredPreviousSets {
  // Each entry keeps the latest bilateral sets and latest unilateral sets independently.
  [key: string]: StoredSet[]; // key = `${exerciseId}_${profileId || 'default'}`
}

export interface StoredProfile {
  note?: string | null;
  id: string;
  exerciseId: string;
  name: string;
}

export interface StoredExercise {
  id: string;
  name: string;
  exerciseType: string;
  measure?: string;
  official: boolean;
  primaryMuscles: string[];
  secondaryMuscles: string[];
}

export interface StoredGym {
  id: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
}

export interface GymProfileMapping {
  [key: string]: string; // key: `${exerciseId}_${gymId}`, value: profileId
}

// Exercise sequence from a past workout, paired with its title
export interface ExerciseSequenceEntry {
  exerciseIds: string[];
  title?: string;
}

// Stored exercise sequences from recent workouts (most recent first, max 20)
export type StoredExerciseSequences = ExerciseSequenceEntry[];

export interface TodayRestDay {
  workoutId: string; // local StoredWorkout.id
  date: string; // YYYY-MM-DD for staleness check
  startTime: string; // ISO timestamp for multi-device dedup
  syncedWorkoutId?: string; // server workout ID after sync
}

// Default settings
export const DEFAULT_SETTINGS: StoredSettings = {
  appleHealth: false,
  displayUnit: null,
  speedUnit: "km/h",
  maxWorkoutDurationMinutes: 120,
  defaultRestTimerSeconds: 90,
  defaultPrivacy: "friends",
  shareGymLocation: true,
  shareOnlineStatus: true,
  shareWorkoutStatus: true,
  shareWorkoutHistory: true,
  currentGymId: null,
  autoAddSet: true,
  autoRemoveEmptySet: true,
  bodyweight: null,
  repRanges: null,
  colorScheme: "system",
};

// --- Internal helpers ---

function getJSON<T>(key: string, schema?: z.ZodType<T>): T | null {
  const raw = storage.getString(key);
  if (raw === undefined) return null;
  try {
    const parsed = JSON.parse(raw);
    if (schema) return schema.parse(parsed);
    return parsed as T;
  } catch {
    return null;
  }
}

function setJSON<T>(key: string, value: T): void {
  storage.set(key, JSON.stringify(value));
}

function deleteKey(key: string): void {
  storage.delete(key);
}

// --- Storage operations (all synchronous) ---

export function getCurrentWorkout(): StoredWorkout | null {
  return getJSON<StoredWorkout>(STORAGE_KEYS.CURRENT_WORKOUT);
}

export function setCurrentWorkout(workout: StoredWorkout | null): void {
  if (workout === null) {
    deleteKey(STORAGE_KEYS.CURRENT_WORKOUT);
    deleteKey(STORAGE_KEYS.MANUAL_GYM_WORKOUT);
  } else {
    const today = getLocalDateString();
    if (storage.getString(STORAGE_KEYS.MANUAL_GYM_WORKOUT) === `next:${today}`) {
      storage.set(STORAGE_KEYS.MANUAL_GYM_WORKOUT, `${workout.id}:${today}`);
    }
    setJSON(STORAGE_KEYS.CURRENT_WORKOUT, workout);
  }
}

export function getWorkoutLastSlide(): StoredWorkoutLastSlide | null {
  return getJSON<StoredWorkoutLastSlide>(STORAGE_KEYS.WORKOUT_LAST_SLIDE);
}

export function setWorkoutLastSlide(workoutId: string, slideIndex: number): void {
  setJSON(STORAGE_KEYS.WORKOUT_LAST_SLIDE, { workoutId, slideIndex });
}

export function clearWorkoutLastSlide(): void {
  deleteKey(STORAGE_KEYS.WORKOUT_LAST_SLIDE);
}

export function getSettings(): StoredSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...getJSON<StoredSettings>(STORAGE_KEYS.SETTINGS),
  };
}

export function setSettings(settings: StoredSettings): void {
  setJSON(STORAGE_KEYS.SETTINGS, settings);
}

export function getExercises(): StoredExercise[] {
  return getJSON<StoredExercise[]>(STORAGE_KEYS.EXERCISES) ?? [];
}

export function setExercises(exercises: StoredExercise[]): void {
  setJSON(STORAGE_KEYS.EXERCISES, exercises);
}

export function getPreviousSets(): StoredPreviousSets {
  return getJSON<StoredPreviousSets>(STORAGE_KEYS.PREVIOUS_SETS) ?? {};
}

export function setPreviousSets(data: StoredPreviousSets): void {
  setJSON(STORAGE_KEYS.PREVIOUS_SETS, data);
}

export function updatePreviousSets(
  exerciseId: string,
  profileId: string | null,
  sets: StoredSet[],
): void {
  if (sets.length === 0) return;
  const key = `${exerciseId}_${profileId ?? "default"}`;
  const current = getPreviousSets();
  const updatedModes = new Set(sets.map((set) => set.side != null));
  current[key] = [
    ...(current[key] ?? []).filter((set) => !updatedModes.has(set.side != null)),
    ...sets,
  ];
  setPreviousSets(current);
}

export function getProfiles(): StoredProfile[] {
  return getJSON<StoredProfile[]>(STORAGE_KEYS.PROFILES) ?? [];
}

export function getSetCounts(): SetCountHistory {
  return getJSON<SetCountHistory>(STORAGE_KEYS.SET_COUNTS) ?? {};
}

const setCountListeners = new Set<() => void>();

/** Called after the usual set counts change (the Live Activity re-reads them). */
export function subscribeSetCounts(listener: () => void): () => void {
  setCountListeners.add(listener);
  return () => setCountListeners.delete(listener);
}

function saveSetCounts(counts: SetCountHistory): void {
  setJSON(STORAGE_KEYS.SET_COUNTS, counts);
  setCountListeners.forEach((l) => l());
}

/** Replaces one exercise's set-count history (rebuilt from the server's history). */
export function replaceSetCounts(
  exerciseId: string,
  profileId: string | null | undefined,
  counts: number[],
): void {
  const current = getSetCounts();
  const key = setCountKey(exerciseId, profileId);
  if (JSON.stringify(current[key]) === JSON.stringify(counts)) return;
  saveSetCounts({ ...current, [key]: counts });
}

export function recordExerciseSetCount(
  exerciseId: string,
  profileId: string | null | undefined,
  sets: StoredSet[],
): void {
  const current = getSetCounts();
  const next = recordSetCount(current, setCountKey(exerciseId, profileId), sets);
  if (next !== current) saveSetCounts(next);
}

export function getSideDefault(exerciseId: string): SideMode | undefined {
  return getJSON<Record<string, SideMode>>(STORAGE_KEYS.SIDE_DEFAULTS)?.[exerciseId];
}

export function setSideDefault(exerciseId: string, mode: SideMode): void {
  const all = getJSON<Record<string, SideMode>>(STORAGE_KEYS.SIDE_DEFAULTS) ?? {};
  setJSON(STORAGE_KEYS.SIDE_DEFAULTS, { ...all, [exerciseId]: mode });
}

/** Whether Uplifting already asked for Health access (first Start, or the Settings switch). */
export function getHealthPrompted(): boolean {
  return storage.getString(STORAGE_KEYS.HEALTH_PROMPTED) === "1";
}

export function setHealthPrompted(prompted = true): void {
  if (prompted) storage.set(STORAGE_KEYS.HEALTH_PROMPTED, "1");
  else storage.delete(STORAGE_KEYS.HEALTH_PROMPTED);
}

/** What Health measured during a workout. Device-only; the server never sees it. */
export interface HealthWorkoutStats {
  activeKcal?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  healthWorkoutId?: string;
}

export function getHealthStats(workoutId: string): HealthWorkoutStats | undefined {
  return getJSON<Record<string, HealthWorkoutStats>>(STORAGE_KEYS.HEALTH_STATS)?.[workoutId];
}

export function setHealthStats(workoutId: string, stats: HealthWorkoutStats): void {
  const all = getJSON<Record<string, HealthWorkoutStats>>(STORAGE_KEYS.HEALTH_STATS) ?? {};
  // Keep the newest 200 workouts; older stats stay in Health itself.
  const kept = Object.entries({ ...all, [workoutId]: stats }).slice(-200);
  setJSON(STORAGE_KEYS.HEALTH_STATS, Object.fromEntries(kept));
}

export function setProfiles(profiles: StoredProfile[]): void {
  setJSON(STORAGE_KEYS.PROFILES, profiles);
}

export function getLastSyncTime(): Date | null {
  const raw = storage.getString(STORAGE_KEYS.LAST_SYNC);
  return raw ? new Date(raw) : null;
}

export function setLastSyncTime(date: Date): void {
  storage.set(STORAGE_KEYS.LAST_SYNC, date.toISOString());
}

export function getPendingWorkout(): StoredWorkout | null {
  return getJSON<StoredWorkout>(STORAGE_KEYS.PENDING_WORKOUT);
}

/** Gym check-ins waiting to reach the server (lib/gym-checkins.ts). */
export function getGymCheckinQueue(): QueuedCheckin[] {
  return getJSON<QueuedCheckin[]>(STORAGE_KEYS.GYM_CHECKINS) ?? [];
}

export function setGymCheckinQueue(queue: QueuedCheckin[]): void {
  if (queue.length === 0) deleteKey(STORAGE_KEYS.GYM_CHECKINS);
  else setJSON(STORAGE_KEYS.GYM_CHECKINS, queue);
}

/** The account the server enrolled for gym check-ins (from bootstrap), or null. */
export function getGymCheckinUser(): string | null {
  return storage.getString(STORAGE_KEYS.GYM_CHECKINS_USER) ?? null;
}

export function setGymCheckinUser(userId: string | null): void {
  if (userId) storage.set(STORAGE_KEYS.GYM_CHECKINS_USER, userId);
  else storage.delete(STORAGE_KEYS.GYM_CHECKINS_USER);
}

export function setPendingWorkout(workout: StoredWorkout | null): void {
  if (workout === null) {
    deleteKey(STORAGE_KEYS.PENDING_WORKOUT);
  } else {
    setJSON(STORAGE_KEYS.PENDING_WORKOUT, workout);
  }
}

export function clearAllData(): void {
  storage.clearAll();
  gymSelectionSession = { manualRevision: 0, local: false };
  for (const listener of currentGymListeners) listener();
}

// Helper to generate unique IDs
export function generateId(): string {
  return Crypto.randomUUID();
}

export { convertWeight } from "../lib/units";

// --- Gym operations ---

export function getGyms(): StoredGym[] {
  return getJSON<StoredGym[]>(STORAGE_KEYS.GYMS) ?? [];
}

export function setGyms(gyms: StoredGym[]): void {
  setJSON(STORAGE_KEYS.GYMS, gyms);
  const current = getCurrentGymId();
  if (current && !gyms.some((gym) => gym.id === current)) {
    deleteKey(STORAGE_KEYS.MANUAL_GYM_WORKOUT);
    setCurrentGymId(null);
  }
}

export function addGym(
  name: string,
  latitude?: number | null,
  longitude?: number | null,
): StoredGym {
  const gyms = getGyms();
  const newGym: StoredGym = {
    id: generateId(),
    name,
    latitude: latitude ?? null,
    longitude: longitude ?? null,
    createdAt: new Date().toISOString(),
  };
  gyms.push(newGym);
  setGyms(gyms);
  return newGym;
}

export function updateGym(id: string, name: string, location?: Coordinates): void {
  const gyms = getGyms();
  const index = gyms.findIndex((g) => g.id === id);
  if (index !== -1) {
    gyms[index] = { ...gyms[index], name, ...location };
    setGyms(gyms);
  }
}

export function deleteGym(id: string): void {
  const gyms = getGyms();
  const filtered = gyms.filter((g) => g.id !== id);
  setGyms(filtered);
}

// --- Current gym operations ---

// Sign-out replaces the session so pending location requests cannot cross accounts.
let gymSelectionSession = { manualRevision: 0, local: false };
const currentGymListeners = new Set<() => void>();
export function getGymSelectionSession() {
  return gymSelectionSession;
}
export function gymPickedForCurrentWorkout(): boolean {
  const selection = storage.getString(STORAGE_KEYS.MANUAL_GYM_WORKOUT);
  return (
    !!selection && selection === `${getCurrentWorkout()?.id ?? "next"}:${getLocalDateString()}`
  );
}

export function subscribeCurrentGym(listener: () => void): () => void {
  currentGymListeners.add(listener);
  return () => {
    currentGymListeners.delete(listener);
  };
}

export function getCurrentGymId(): string | null {
  return storage.getString(STORAGE_KEYS.CURRENT_GYM) ?? null;
}

export function setCurrentGymId(
  gymId: string | null,
  source: "nextWorkout" | "manual" | "automatic" | "server" | "storage" = "storage",
): void {
  // The server remembers the last manual choice. It can seed a fresh device,
  // but must never overwrite a local match, including after a relaunch.
  if (
    source === "server" &&
    (gymSelectionSession.local || getCurrentGymId() != null || gymPickedForCurrentWorkout())
  )
    return;
  if (source === "manual" || source === "nextWorkout") {
    gymSelectionSession.manualRevision++;
    const workout = getCurrentWorkout();
    if (workout || source === "nextWorkout") {
      storage.set(
        STORAGE_KEYS.MANUAL_GYM_WORKOUT,
        `${workout?.id ?? "next"}:${getLocalDateString()}`,
      );
    } else {
      deleteKey(STORAGE_KEYS.MANUAL_GYM_WORKOUT);
    }
  }
  if (source !== "server") gymSelectionSession.local = true;
  if (gymId === getCurrentGymId()) return;
  if (gymId === null) {
    deleteKey(STORAGE_KEYS.CURRENT_GYM);
  } else {
    storage.set(STORAGE_KEYS.CURRENT_GYM, gymId);
  }
  for (const listener of currentGymListeners) listener();
}

// --- Gym profile mapping operations ---

export function getGymProfileMap(): GymProfileMapping {
  return getJSON<GymProfileMapping>(STORAGE_KEYS.GYM_PROFILE_MAP) ?? {};
}

export function setGymProfileMap(map: GymProfileMapping): void {
  setJSON(STORAGE_KEYS.GYM_PROFILE_MAP, map);
}

export function setGymProfileForExercise(
  exerciseId: string,
  gymId: string,
  profileId: string,
): void {
  const map = getGymProfileMap();
  const key = `${exerciseId}_${gymId}`;
  map[key] = profileId;
  setJSON(STORAGE_KEYS.GYM_PROFILE_MAP, map);
}

// --- Exercise sequence operations ---

const MAX_EXERCISE_SEQUENCES = 20;

const oldSequenceFormat = z.array(z.array(z.string()));
const newSequenceFormat = z.array(
  z.object({ exerciseIds: z.array(z.string()), title: z.string().optional() }),
);

export function getExerciseSequences(): StoredExerciseSequences {
  const raw = storage.getString(STORAGE_KEYS.EXERCISE_SEQUENCES);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    const newResult = newSequenceFormat.safeParse(parsed);
    if (newResult.success) return newResult.data;
    const oldResult = oldSequenceFormat.safeParse(parsed);
    if (oldResult.success) return oldResult.data.map((ids) => ({ exerciseIds: ids }));
    return [];
  } catch {
    return [];
  }
}

export function addExerciseSequence(sequence: string[], title?: string): void {
  if (sequence.length === 0) return;
  const sequences = getExerciseSequences();
  sequences.unshift({ exerciseIds: sequence, title });
  // Keep only the most recent N sequences
  if (sequences.length > MAX_EXERCISE_SEQUENCES) {
    sequences.length = MAX_EXERCISE_SEQUENCES;
  }
  setJSON(STORAGE_KEYS.EXERCISE_SEQUENCES, sequences);
}

export function setExerciseSequences(sequences: StoredExerciseSequences): void {
  const trimmed = sequences.slice(0, MAX_EXERCISE_SEQUENCES);
  setJSON(STORAGE_KEYS.EXERCISE_SEQUENCES, trimmed);
}

export function getLastProfileForExerciseAtGym(exerciseId: string, gymId: string): string | null {
  const map = getGymProfileMap();
  const key = `${exerciseId}_${gymId}`;
  return map[key] ?? null;
}

// --- Date helpers ---

export function getLocalDateString(date?: Date | string): string {
  const d = date ? (typeof date === "string" ? new Date(date) : date) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// --- Today rest day operations ---

export function getTodayRestDay(): TodayRestDay | null {
  return getJSON<TodayRestDay>(STORAGE_KEYS.TODAY_REST_DAY);
}

export function setTodayRestDay(data: TodayRestDay): void {
  setJSON(STORAGE_KEYS.TODAY_REST_DAY, data);
}

export function clearTodayRestDay(): void {
  deleteKey(STORAGE_KEYS.TODAY_REST_DAY);
}

// Day types (Upper, Lower, ...) with their exercise lists. Phone-local (lib/day-types).
export function getDayTypes(): import("../lib/day-types").DayType[] | null {
  return getJSON<import("../lib/day-types").DayType[]>(STORAGE_KEYS.DAY_TYPES);
}

export function setDayTypes(days: import("../lib/day-types").DayType[]): void {
  setJSON(STORAGE_KEYS.DAY_TYPES, days);
}

// Device-local preferences, like side defaults; server settings refreshes cannot overwrite them.
const unitListeners = new Set<() => void>();
let unitVersion = 0;
export const getExerciseUnitVersion = () => unitVersion;
export function subscribeExerciseUnits(listener: () => void): () => void {
  unitListeners.add(listener);
  return () => {
    unitListeners.delete(listener);
  };
}
export function getExerciseUnit(
  exerciseId: string,
  profileId?: string | null,
): "kg" | "lbs" | null {
  const values = getJSON<Record<string, "kg" | "lbs">>(STORAGE_KEYS.EXERCISE_UNITS) ?? {};
  return values[JSON.stringify([exerciseId, profileId ?? null])] ?? null;
}
export function setExerciseUnit(
  exerciseId: string,
  profileId: string | null | undefined,
  unit: "kg" | "lbs" | null,
): void {
  const values = getJSON<Record<string, "kg" | "lbs">>(STORAGE_KEYS.EXERCISE_UNITS) ?? {};
  const key = JSON.stringify([exerciseId, profileId ?? null]);
  if (unit == null) delete values[key];
  else values[key] = unit;
  setJSON(STORAGE_KEYS.EXERCISE_UNITS, values);
  unitVersion++;
  for (const listener of unitListeners) listener();
}
