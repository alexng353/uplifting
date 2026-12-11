import { describe, expect, test } from "bun:test";
import {
  compareProgress,
  DEFAULT_REP_RANGE,
  inferRepRange,
  type HistoryRangeSet,
  type Progress,
} from "./progression";

const r68 = DEFAULT_REP_RANGE;

// [why, done reps x weight, last reps x weight, expected]
const cases: [string, [number, number], [number, number], Progress][] = [
  // Alex, Dec 7, machine chest press: "it shows down even though I progressed".
  ["8x210 then 6x215 (more weight, back at the bottom)", [6, 215], [8, 210], "above"],
  ["6x40 then 7x40", [7, 40], [6, 40], "above"],
  ["7x40 then 8x40", [8, 40], [7, 40], "above"],
  ["8x40 then +5 at 6", [6, 45], [8, 40], "above"],
  ["more weight, more reps", [9, 215], [8, 210], "above"],
  ["more weight below the range bottom", [5, 215], [8, 210], "below"],
  ["same weight and reps", [6, 215], [6, 215], "same"],
  ["same weight, fewer reps", [5, 215], [6, 215], "below"],
  ["within 1.5% is the same weight (221 vs 220)", [6, 221], [6, 220], "same"],
  ["less weight, same reps", [8, 200], [8, 210], "below"],
  ["less weight, more reps, higher e1RM", [8, 135], [6, 140], "above"],
  ["less weight, more reps, far lower e1RM", [7, 100], [6, 200], "below"],
  ["less weight, fewer reps", [4, 135], [6, 145], "below"],
  ["bodyweight: reps decide", [12, 0], [10, 0], "above"],
];

describe("compareProgress (double progression, range 6-8)", () => {
  test.each(cases)("%s", (_why, [reps, weight], [lastReps, lastWeight], expected) => {
    expect(compareProgress({ reps, weight }, { reps: lastReps, weight: lastWeight }, r68)).toBe(
      expected,
    );
  });

  test("the range bottom decides a weight jump", () => {
    const jump = { reps: 4, weight: 225 };
    const last = { reps: 5, weight: 215 };
    expect(compareProgress(jump, last, { min: 3, max: 5 })).toBe("above");
    expect(compareProgress(jump, last, r68)).toBe("below");
  });
});

const s = (
  reps: number,
  weight: number,
  extra: Partial<HistoryRangeSet> = {},
): HistoryRangeSet => ({
  reps,
  weight,
  weight_unit: "lbs",
  ...extra,
});
const session = (...sets: HistoryRangeSet[]) => ({ sets });

describe("inferRepRange", () => {
  test("Alex's 6, 7, 8 at one weight, then +5 at 6", () => {
    const history = [
      session(s(6, 100, { is_warmup: true }), s(6, 200), s(6, 200)),
      session(s(6, 100, { is_warmup: true }), s(7, 200), s(6, 200)),
      session(s(6, 100, { is_warmup: true }), s(8, 200), s(7, 200)),
      session(s(6, 100, { is_warmup: true }), s(6, 205), s(6, 205)),
    ];
    expect(inferRepRange(history, "lbs")).toEqual({ min: 6, max: 8 });
  });

  test("another lifter's 10-12 range is read the same way", () => {
    const history = [
      session(s(10, 50), s(10, 50)),
      session(s(12, 50), s(11, 50)),
      session(s(10, 55), s(9, 55)),
    ];
    expect(inferRepRange(history, "lbs")).toEqual({ min: 10, max: 12 });
  });

  test("the most recent cycle wins", () => {
    const history = [session(s(12, 50)), session(s(8, 60)), session(s(8, 60)), session(s(5, 70))];
    expect(inferRepRange(history, "lbs")).toEqual({ min: 5, max: 8 });
  });

  test("unflagged warmups don't make a cycle", () => {
    // 10x100 is a ramp set (under 90% of the top), not his range.
    const history = [session(s(10, 100), s(8, 200)), session(s(10, 100), s(8, 200))];
    expect(inferRepRange(history, "lbs")).toEqual({ min: 6, max: 8 });
  });

  test("a per-side session counts once, and units convert", () => {
    const history = [
      session(s(8, 45, { side: "R" }), s(8, 45, { side: "L" })),
      session(
        { reps: 6, weight: 22.7, weight_unit: "kg", side: "R" },
        { reps: 6, weight: 22.7, weight_unit: "kg", side: "L" },
      ),
    ];
    expect(inferRepRange(history, "lbs")).toEqual({ min: 6, max: 8 });
  });

  test("no cycle: 6-8, the bottom lowered to his fewest recent reps", () => {
    expect(inferRepRange([])).toEqual({ min: 6, max: 8 });
    expect(inferRepRange([session(s(8, 200)), session(s(8, 200))], "lbs")).toEqual({
      min: 6,
      max: 8,
    });
    expect(inferRepRange([session(s(3, 300)), session(s(5, 300))], "lbs")).toEqual({
      min: 3,
      max: 8,
    });
  });

  test("only the last 8 sessions count; timed sets are ignored", () => {
    const old = [session(s(12, 50)), session(s(8, 60))];
    const recent = Array.from({ length: 8 }, () => session(s(8, 60)));
    expect(inferRepRange([...old, ...recent], "lbs")).toEqual({ min: 6, max: 8 });
    expect(inferRepRange([session(s(1, 0, { duration_seconds: 600 }))], "lbs")).toEqual({
      min: 6,
      max: 8,
    });
  });
});

test("personal best compares mixed-unit history in the chosen display unit", async () => {
  const progression = await import("./progression");
  expect(progression.personalBest).toBeDefined();
  expect(
    progression.personalBest(
      [
        {
          sets: [
            { reps: 6, weight: 198, weight_unit: "lbs" },
            { reps: 6, weight: 90, weight_unit: "kg" },
          ],
        },
      ],
      "kg",
    ),
  ).toEqual({ reps: 6, weight: 90 });
});
