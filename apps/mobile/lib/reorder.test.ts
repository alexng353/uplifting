import { describe, expect, test } from "bun:test";

import { moveItem, slotFor } from "./reorder";

describe("drag reorder", () => {
  test("moves one item and keeps the rest in order", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });

  test("a dragged row lands in the slot under its centre, inside the list", () => {
    expect(slotFor(0, 72, 4)).toBe(0);
    expect(slotFor(35, 72, 4)).toBe(0);
    expect(slotFor(37, 72, 4)).toBe(1);
    expect(slotFor(-200, 72, 4)).toBe(0);
    expect(slotFor(9999, 72, 4)).toBe(3);
  });
});
