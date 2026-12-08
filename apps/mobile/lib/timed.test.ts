import { describe, expect, test } from "bun:test";

import {
  convertSpeed,
  distanceFor,
  formatDuration,
  formatTimedSet,
  liftLabel,
  parseDuration,
  pauseTimer,
  shownSpeed,
  speedUnitSetting,
  storedSpeedUnit,
  startTimer,
  stopTimer,
  timedFromServer,
  timedToServer,
  timedUpdate,
  timerClockStart,
  timerElapsedMs,
  withTimersStopped,
} from "./timed";
import type { StoredSet } from "../services/storage";

const blank = (extra: Partial<StoredSet> = {}): StoredSet =>
  ({ id: "s1", weightUnit: "kg", createdAt: "2026-12-08T20:00:00Z", ...extra }) as StoredSet;

describe("timed sets", () => {
  test("durations format and parse", () => {
    expect(formatDuration(600)).toBe("10:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(parseDuration("10")).toBe(600);
    expect(parseDuration("10:30")).toBe(630);
    expect(parseDuration("10.30")).toBe(630);
    expect(parseDuration("10:")).toBe(600);
    expect(parseDuration("")).toBeUndefined();
    expect(parseDuration("0")).toBeUndefined();
    expect(parseDuration("5:75")).toBeUndefined();
  });

  test("Alex's walk: 10 minutes at 3.5 mph and 3.5% incline", () => {
    const u = timedUpdate(600, 3.5, "mph", 3.5);
    expect(u).toMatchObject({
      durationSeconds: 600,
      speed: 3.5,
      speedUnit: "mph",
      incline: 3.5,
      distance: 0.583,
      distanceUnit: "mi",
      reps: 1,
      weight: 0,
    });
    expect(formatTimedSet(u, "mph")).toBe("10:00 · 3.5 mph · 3.5%");
    expect(distanceFor(6, 1800)).toBe(3);
  });

  test("speed unit setting is km/h unless he picks mph", () => {
    expect(speedUnitSetting(undefined)).toBe("km/h");
    expect(speedUnitSetting(null)).toBe("km/h");
    expect(speedUnitSetting("km/h")).toBe("km/h");
    expect(speedUnitSetting("mph")).toBe("mph");
  });

  test("3.5 km/h entered reads back as 3.5 km/h, through storage and sync", () => {
    const set = blank(timedUpdate(600, 3.5, "km/h", 2));
    expect(set).toMatchObject({ speed: 3.5, speedUnit: "km/h", distanceUnit: "km" });
    expect(shownSpeed(set.speed!, set.speedUnit, "km/h")).toBe("3.5");
    expect(formatTimedSet(set, "km/h")).toBe("10:00 · 3.5 km/h · 2%");
    // What the server stores and sends back (speed comes back as a decimal string).
    const wire = timedToServer(set) as Record<string, unknown>;
    const back = timedFromServer({ ...wire, speed: String(wire.speed) });
    expect(back).toMatchObject({ speed: 3.5, speedUnit: "km/h" });
    expect(formatTimedSet(back, "km/h")).toBe("10:00 · 3.5 km/h · 2%");
  });

  test("old mph sets stay mph in storage and show converted", () => {
    const old = blank({ durationSeconds: 600, speed: 3.5, speedUnit: "mph", incline: 3.5 });
    expect(formatTimedSet(old, "km/h")).toBe("10:00 · 5.6 km/h · 3.5%");
    expect(formatTimedSet(old, "mph")).toBe("10:00 · 3.5 mph · 3.5%");
    // Sets from before the unit was stored were typed in mph.
    expect(shownSpeed(3.5, undefined, "km/h")).toBe("5.6");
    expect(convertSpeed(5.632704, "km/h", "mph")).toBeCloseTo(3.5, 6);
    expect(old.speedUnit).toBe("mph");
  });

  test("timer counts from timestamps across pause and resume, and Stop logs the time", () => {
    const t0 = 1_000_000;
    let set = blank({ speed: 3.5, speedUnit: "km/h", incline: 2 });
    set = { ...set, ...startTimer(set, t0) };
    // Backgrounded or locked: nothing ticks, the clock is still right.
    expect(timerElapsedMs(set, t0 + 45_000)).toBe(45_000);
    expect(timerClockStart(set, t0 + 45_000)).toBe(t0);
    set = { ...set, ...pauseTimer(set, t0 + 60_000) };
    expect(timerElapsedMs(set, t0 + 600_000)).toBe(60_000);
    expect(timerClockStart(set, t0 + 600_000)).toBeUndefined();
    set = { ...set, ...startTimer(set, t0 + 120_000) };
    expect(timerClockStart(set, t0 + 150_000)).toBe(t0 + 60_000);
    set = { ...set, ...stopTimer(set, t0 + 150_000) };
    expect(set).toMatchObject({
      durationSeconds: 90,
      speed: 3.5,
      speedUnit: "km/h",
      incline: 2,
      reps: 1,
      weight: 0,
      timerStartedAt: undefined,
      timerAccumMs: undefined,
    });
    expect(formatTimedSet(set, "km/h")).toBe("1:30 · 3.5 km/h · 2%");
  });

  test("stopping a timer that never ran logs nothing", () => {
    const set = blank();
    const started = { ...set, ...startTimer(set, 5000) };
    const stopped = { ...started, ...stopTimer(started, 5200) };
    expect(stopped.durationSeconds).toBeUndefined();
    expect(stopped.timerStartedAt).toBeUndefined();
    expect(stopped.timerAccumMs).toBeUndefined();
  });

  test("an old speed with no unit keeps reading as mph when the time is written", () => {
    // Stop on a set whose speed predates stored units must not relabel 3.5 as km/h.
    const old = blank({ speed: 3.5, timerAccumMs: 60_000 });
    expect(stopTimer(old, 0)).toMatchObject({ durationSeconds: 60, speed: 3.5, speedUnit: "mph" });
    expect(storedSpeedUnit(undefined)).toBe("mph");
    expect(storedSpeedUnit("km/h")).toBe("km/h");
  });

  test("Finish logs a timer he forgot to stop", () => {
    const running = blank({ speed: 3.5, speedUnit: "km/h", timerStartedAt: 1000 });
    const typed = blank({ id: "s2", ...timedUpdate(300, 4, "km/h", undefined) });
    const [e] = withTimersStopped([{ sets: [running, typed] }], 1000 + 125_000);
    expect(e.sets[0]).toMatchObject({ durationSeconds: 125, reps: 1, speedUnit: "km/h" });
    expect(e.sets[0].timerStartedAt).toBeUndefined();
    expect(e.sets[1]).toBe(typed);
  });

  test("clearing the duration un-logs the set", () => {
    expect(timedUpdate(undefined, 3.5, "mph", undefined)).toMatchObject({
      reps: undefined,
      weight: undefined,
      distance: undefined,
    });
  });

  test("bodyweight lifts read as reps", () => {
    expect(liftLabel(25, 0, "lbs")).toBe("25 reps");
    expect(liftLabel(6, 135, "lbs")).toBe("6×135 lbs");
  });
});
