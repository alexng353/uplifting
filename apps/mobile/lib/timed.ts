import type { StoredSet } from "../services/storage";

/**
 * Timed sets (treadmill walks and other cardio accessories). On the server a timed set
 * is a normal set with reps 1 and weight 0, so every "reps > 0" rule (finish, sync,
 * the gate's six-set count) keeps working; the duration is what was actually done.
 */

export type Measure = "weights" | "timed";

export function isTimedSet(set: Pick<StoredSet, "durationSeconds">): boolean {
  return set.durationSeconds != null && set.durationSeconds > 0;
}

/** 600 -> "10:00", 3725 -> "1:02:05". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * What the duration field accepts while typing: "10" is ten minutes, "10:30" or
 * "10.30" is ten and a half. Undefined for empty or unreadable text.
 */
export function parseDuration(text: string): number | undefined {
  const t = text.trim().replace(".", ":");
  if (t === "") return undefined;
  const m = /^(\d{1,3})(?::(\d{0,2}))?$/.exec(t);
  if (!m) return undefined;
  const minutes = Number(m[1]);
  const seconds = m[2] ? Number(m[2]) : 0;
  if (seconds > 59) return undefined;
  const total = minutes * 60 + seconds;
  return total > 0 ? total : undefined;
}

export type SpeedUnit = "km/h" | "mph";

/**
 * Treadmill speed has its own setting (Settings -> Speed Unit), km/h by default: the
 * Technogyms at Gold's read km/h. Each set keeps the unit it was typed in, so nothing
 * stored is ever rewritten; screens convert to the setting when they show it.
 */
export function speedUnitSetting(unit: string | null | undefined): SpeedUnit {
  return unit === "mph" ? "mph" : "km/h";
}

const KM_PER_MILE = 1.609344;

/**
 * The unit a stored speed is in. A set without one predates km/h and is mph. Writes that
 * carry an existing speed forward use this, never the setting, so the value keeps its unit.
 */
export function storedSpeedUnit(unit: string | null | undefined): SpeedUnit {
  return unit === "km/h" ? "km/h" : "mph";
}

/** Speed in another unit. */
export function convertSpeed(
  speed: number,
  from: string | null | undefined,
  to: SpeedUnit,
): number {
  const source = storedSpeedUnit(from);
  if (source === to) return speed;
  return to === "km/h" ? speed * KM_PER_MILE : speed / KM_PER_MILE;
}

/** The speed as shown: in the setting's unit, one decimal ("3.5", "5.0"). */
export function shownSpeed(speed: number, from: string | null | undefined, to: SpeedUnit): string {
  return convertSpeed(speed, from, to).toFixed(1);
}

/** Distance covered at a steady speed, in mi for mph and km for km/h. */
export function distanceFor(speed: number, seconds: number): number {
  return Math.round(((speed * seconds) / 3600) * 1000) / 1000;
}

const trim = (n: number) => String(Math.round(n * 100) / 100);

/** "10:00 · 3.5 km/h · 3.5%", speed in the setting's unit whatever it was logged in. */
export function formatTimedSet(
  set: Pick<StoredSet, "durationSeconds" | "speed" | "speedUnit" | "incline">,
  unit: SpeedUnit,
): string {
  const parts = [formatDuration(set.durationSeconds ?? 0)];
  if (set.speed != null) parts.push(`${shownSpeed(set.speed, set.speedUnit, unit)} ${unit}`);
  if (set.incline != null) parts.push(`${trim(set.incline)}%`);
  return parts.join(" · ");
}

/**
 * The stored values for a timed set from what was typed: reps 1 and weight 0 once
 * there is a duration (so it counts as logged), cleared again when it is removed.
 */
export function timedUpdate(
  durationSeconds: number | undefined,
  speed: number | undefined,
  speedUnit: string,
  incline: number | undefined,
): Partial<StoredSet> {
  // Clamp to what a treadmill can do (and what the columns hold): a typo like 1000 must
  // not fail the whole workout's sync.
  const clamp = (v: number | undefined, lo: number, hi: number) =>
    v == null ? v : Math.min(hi, Math.max(lo, v));
  durationSeconds = clamp(durationSeconds, 0, 86400);
  speed = clamp(speed, 0, 99.9);
  incline = clamp(incline, -30, 99.9);
  const logged = durationSeconds != null && durationSeconds > 0;
  return {
    durationSeconds,
    speed,
    speedUnit: speed != null ? speedUnit : undefined,
    incline,
    distance: logged && speed != null ? distanceFor(speed, durationSeconds ?? 0) : undefined,
    distanceUnit: logged && speed != null ? (speedUnit === "mph" ? "mi" : "km") : undefined,
    reps: logged ? 1 : undefined,
    weight: logged ? 0 : undefined,
  };
}

/*
 * The set timer (Start / Pause / Stop on a timed set). It stores when it started and
 * what earlier runs added up to, never a tick count, so it keeps time while the app is
 * in the background or the phone is locked. Device-only: nothing here is synced.
 */

type TimerFields = Pick<StoredSet, "timerStartedAt" | "timerAccumMs">;

export function timerRunning(set: TimerFields): boolean {
  return set.timerStartedAt != null;
}

/** Running or paused: the row shows the timer bar. */
export function hasTimer(set: TimerFields): boolean {
  return set.timerStartedAt != null || set.timerAccumMs != null;
}

export function timerElapsedMs(set: TimerFields, now: number): number {
  const run = set.timerStartedAt != null ? Math.max(0, now - set.timerStartedAt) : 0;
  return (set.timerAccumMs ?? 0) + run;
}

export function startTimer(set: TimerFields, now: number): Partial<StoredSet> {
  if (timerRunning(set)) return {};
  return { timerStartedAt: now, timerAccumMs: set.timerAccumMs ?? 0 };
}

export function pauseTimer(set: TimerFields, now: number): Partial<StoredSet> {
  if (!timerRunning(set)) return {};
  return { timerStartedAt: undefined, timerAccumMs: timerElapsedMs(set, now) };
}

/** Stop writes the timed time into the set (keeping speed and incline) and clears the timer. */
export function stopTimer(set: StoredSet, now: number): Partial<StoredSet> {
  // Whole seconds, as the clock shows them: Stop on 0:59 logs 0:59.
  const seconds = Math.floor(timerElapsedMs(set, now) / 1000);
  const time =
    seconds > 0 ? timedUpdate(seconds, set.speed, storedSpeedUnit(set.speedUnit), set.incline) : {};
  return { ...time, timerStartedAt: undefined, timerAccumMs: undefined };
}

/**
 * Every set timer stopped as if Stop was tapped now. Finish and its summary use this, so a
 * timer he forgot to stop is logged with its time instead of dropped as an empty row.
 */
export function withTimersStopped<E extends { sets: StoredSet[] }>(
  exercises: readonly E[],
  now: number,
): E[] {
  return exercises.map((e) =>
    e.sets.some(hasTimer)
      ? { ...e, sets: e.sets.map((s) => (hasTimer(s) ? { ...s, ...stopTimer(s, now) } : s)) }
      : e,
  );
}

/**
 * The Live Activity's count-up start: now minus what has been timed, so
 * Text(timerInterval:) shows the right time with no updates. Only while running.
 */
export function timerClockStart(set: TimerFields, now: number): number | undefined {
  return timerRunning(set) ? now - timerElapsedMs(set, now) : undefined;
}

/** A weight set's short label; bodyweight-only sets read "25 reps", not "25×0". */
export function liftLabel(reps: number, weight: number, unit: string): string {
  if (!(weight > 0)) return `${trim(reps)} reps`;
  return `${trim(reps)}×${Math.round(weight * 10) / 10} ${unit}`;
}

const num = (v: unknown): number | undefined =>
  v == null || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v);

/** Timed fields from a server set (sync/bootstrap snake_case or drizzle camelCase). */
export function timedFromServer(s: Record<string, any>): Partial<StoredSet> {
  const warm = (s.is_warmup ?? s.isWarmup) === true ? { warmup: true } : {};
  const durationSeconds = num(s.duration_seconds ?? s.durationSeconds);
  if (durationSeconds == null) return warm;
  return {
    ...warm,
    durationSeconds,
    speed: num(s.speed),
    speedUnit: (s.speed_unit ?? s.speedUnit) || undefined,
    incline: num(s.incline),
    distance: num(s.distance),
    distanceUnit: (s.distance_unit ?? s.distanceUnit) || undefined,
  };
}

/** Timed fields for a sync or edit request; nothing for a weight set. */
export function timedToServer(s: StoredSet) {
  // Warmup sets are sent flagged; the server leaves them out of volume and PRs.
  const warm = { is_warmup: s.warmup === true };
  if (!isTimedSet(s)) return warm;
  return {
    ...warm,
    duration_seconds: s.durationSeconds,
    speed: s.speed,
    speed_unit: s.speedUnit,
    incline: s.incline,
    distance: s.distance,
    distance_unit: s.distanceUnit,
  };
}
