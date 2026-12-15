import { describe, expect, test } from "bun:test";
import { compareSet, worseResult } from "./set-result";

test("less weight is up only when the extra reps beat last time's estimated 1RM", () => {
  // 8x135 (~171) vs suggested 6x140 (168) is above, though the weight is lower.
  expect(compareSet({ reps: 8, weight: 135 }, { reps: 6, weight: 140 }, "lbs")).toBe("above");
  expect(compareSet({ reps: 4, weight: 135 }, { reps: 6, weight: 145 }, "lbs")).toBe("below");
  expect(compareSet({ reps: 6, weight: 220 }, { reps: 6, weight: 220 }, "lbs")).toBe("same");
});

test("same-unit micro-jumps count, while cross-unit rounding counts as same", () => {
  expect(compareSet({ reps: 6, weight: 221 }, { reps: 6, weight: 220 }, "lbs")).toBe("above");
  expect(
    compareSet({ reps: 5, weight: 100 }, { reps: 5, weight: 220, weightUnit: "lbs" }, "kg"),
  ).toBe("same");
  expect(
    compareSet({ reps: 5, weight: 220 }, { reps: 5, weight: 100, weightUnit: "kg" }, "lbs"),
  ).toBe("same");
  // Canonical kg storage of 262.5 lbs against a legacy 260 lbs suggestion while viewing in lbs.
  expect(
    compareSet(
      { reps: 5, weight: 262.5 * 0.45359237, weightUnit: "kg" },
      { reps: 6, weight: 260, weightUnit: "lbs" },
      "lbs",
    ),
  ).toBe("same");
  // Accepting 70 kg displayed as 154.3 lbs rounds to 69.989 kg; still counts as same.
  expect(
    compareSet(
      { reps: 6, weight: 154.3 * 0.45359237, weightUnit: "kg" },
      { reps: 6, weight: 70, weightUnit: "kg" },
      "lbs",
    ),
  ).toBe("same");
});

test("no suggestion or no reps gives no result; bodyweight compares reps", () => {
  expect(compareSet({ reps: 6, weight: 100 }, { reps: null, weight: null }, "kg")).toBeNull();
  expect(compareSet({ reps: null, weight: 100 }, { reps: 6, weight: 100 }, "kg")).toBeNull();
  expect(compareSet({ reps: 12, weight: 0 }, { reps: 10, weight: 0 }, "kg")).toBe("above");
});

test("a two-sided row shows its worse side", () => {
  expect(worseResult(["above", "below"])).toBe("below");
  expect(worseResult(["above", "same"])).toBe("same");
  expect(worseResult(["above", null])).toBe("above");
  expect(worseResult([null, null])).toBeNull();
});

describe("weight comparison across same-unit jumps and cross-unit rounding", () => {
  // 100 lbs in kg is ~45.3592 kg; cross-unit compares allow 1.5% rounding tolerance.
  const kgVs100Lbs = (weightKg: number) =>
    compareSet(
      { reps: 10, weight: weightKg, weightUnit: "kg" },
      { reps: 10, weight: 100, weightUnit: "lbs" },
      "kg",
    );

  // Was "same" under the e1RM rule; double progression calls more weight in range up.
  test("Alek: 450x6 after 440x7 is up, not down", () => {
    expect(
      compareSet({ reps: 6, weight: 450 }, { reps: 7, weight: 440, weightUnit: "lbs" }, "lbs"),
    ).toBe("above");
  });

  test("Alek: 262.5x5 after 260x6 is same (yellow), not down (red)", () => {
    expect(
      compareSet({ reps: 5, weight: 262.5 }, { reps: 6, weight: 260, weightUnit: "lbs" }, "lbs"),
    ).toBe("same");
  });

  test("heavy same-unit increments (+2.5 lbs, +5 lbs, +1.25 kg, +0.5 kg) are not swallowed", () => {
    expect(
      compareSet({ reps: 6, weight: 262.5 }, { reps: 6, weight: 260, weightUnit: "lbs" }, "lbs"),
    ).toBe("above");
    expect(
      compareSet({ reps: 6, weight: 340 }, { reps: 7, weight: 335, weightUnit: "lbs" }, "lbs"),
    ).toBe("above");
    expect(
      compareSet({ reps: 6, weight: 101.25 }, { reps: 7, weight: 100, weightUnit: "kg" }, "kg"),
    ).toBe("above");
    expect(
      compareSet({ reps: 5, weight: 80.5 }, { reps: 6, weight: 80, weightUnit: "kg" }, "kg"),
    ).toBe("same");
  });

  test("genuine over-jumps still show below", () => {
    expect(
      compareSet({ reps: 1, weight: 250 }, { reps: 8, weight: 200, weightUnit: "lbs" }, "lbs"),
    ).toBe("below");
    expect(
      compareSet({ reps: 2, weight: 250 }, { reps: 6, weight: 225, weightUnit: "lbs" }, "lbs"),
    ).toBe("below");
  });

  test("cross-unit within 1.5% either way is the same", () => {
    expect(kgVs100Lbs(44.75)).toBe("same");
    expect(kgVs100Lbs(46.0)).toBe("same");
  });

  test("cross-unit outside 1.5% is up or down", () => {
    expect(kgVs100Lbs(44.5)).toBe("below");
    expect(kgVs100Lbs(46.2)).toBe("above");
  });
});

test("Alex's chest press: 6x215 after 8x210 is up, and the range is passed through", () => {
  const last = { reps: 8, weight: 210, weightUnit: "lbs" };
  expect(compareSet({ reps: 6, weight: 215 }, last, "lbs")).toBe("above");
  expect(compareSet({ reps: 6, weight: 215 }, last, "lbs", { min: 8, max: 10 })).toBe("below");
});
