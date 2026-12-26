import { expect, test } from "bun:test";
import {
  cardLayout,
  compactSets,
  fitFont,
  setCountLabel,
  workoutElapsed,
  workoutLine,
  workoutStats,
} from "./workout-card";

const lift = { id: "s", weight: "45", weightUnit: "lbs", reps: 8 };
test("compact detail uses singular for a single treadmill set", () => {
  const walk = workoutLine(
    "Reverse Incline Treadmill Walk",
    [{ ...lift, durationSeconds: 362, speed: "3.5", speedUnit: "km/h", incline: "3.5" }],
    "lbs",
    "km/h",
  );
  expect(setCountLabel(walk) + " · " + walk.details).toBe("1 set · 6:02 · 3.5 km/h · 3.5%");
  expect(setCountLabel(workoutLine("Curl", [lift, lift], "lbs", "km/h"))).toBe("2 sets");
});

test("paired sides count once, preserve split values and keep mixed rows in order", () => {
  const right = { ...lift, side: "R" },
    left = { ...lift, side: "L" };
  const paired = workoutLine("Curl", [right, left], "lbs", "km/h");
  expect(setCountLabel(paired)).toBe("1 set/side");
  expect(paired.details).toBe("8×45 lbs L/R");
  const mixed = workoutLine("Curl", [lift, right, { ...left, reps: 7 }], "kg", "km/h");
  expect(mixed.details).toBe("8×20.4 kg · 8×20.4 kg R, 7×20.4 kg L");
  expect(setCountLabel(mixed)).toBe("2 sets");
  const half = workoutLine("Curl", [left], "lbs", "km/h");
  expect(half.details).toBe("8×45 lbs L");
  expect(setCountLabel(half)).toBe("1 set");
  expect(
    workoutStats({
      title: "Lower",
      date: "Saturday",
      time: "3 PM",
      minutes: 59,
      volume: "12,350",
      unit: "lbs",
      rows: [paired, mixed, half],
    }),
  ).toEqual([
    ["59", "Minutes"],
    ["3", "Exercises"],
    ["4", "Sets"],
    ["12,350", "Vol (lbs)"],
  ]);
});

test("compact only consecutive repeats and describe added loads without personal weight", () => {
  expect(compactSets(["A", "A", "B", "A"])).toBe("A (×2) · B · A");
  expect(workoutLine("Dip", [{ ...lift, weight: 0 }, lift], "lbs", "mph", true).details).toBe(
    "8×BW · 8×BW + 45 lbs",
  );
});

test("8 through 12 exercises fit on a single story, clear of the footer", () => {
  for (const n of [1, 8, 9, 10, 11, 12, 18]) {
    const { height, width, rowHeight, top, footer } = cardLayout(n);
    expect(width).toBe(1080);
    if (n <= 12) expect(height).toBeLessThanOrEqual(1920);
    expect(rowHeight).toBeGreaterThanOrEqual(96);
    expect(top + n * rowHeight).toBeLessThanOrEqual(height - footer);
  }
  expect(cardLayout(12).rowHeight).toBeLessThan(cardLayout(8).rowHeight);
});
test("a long title scales to fit with a legible floor before ellipsis", () => {
  expect(fitFont(40, 300, 680)).toBe(40);
  expect(fitFont(40, 800, 680)).toBe(34);
  expect(fitFont(40, 4000, 680)).toBe(30);
});

test("elapsed workout time keeps total minutes over an hour", () => {
  expect(workoutElapsed("2026-12-26T12:53:05-07:00", "2026-12-26T14:11:50-07:00")).toBe("78:45");
});

test("short workouts use whole seconds and pad the seconds field", () => {
  expect(workoutElapsed(new Date(900), new Date(6800))).toBe("0:05");
});

test("missing, invalid or reversed workout times omit elapsed time", () => {
  const now = new Date();
  expect(workoutElapsed(null, now)).toBe("");
  expect(workoutElapsed(now)).toBe("");
  expect(workoutElapsed(now, "invalid")).toBe("");
  expect(workoutElapsed(now, new Date(0))).toBe("");
});
