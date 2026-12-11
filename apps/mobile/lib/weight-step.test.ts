import { expect, test } from "bun:test";
import * as units from "./units";
test("progression uses plate-sized steps in the selected unit", () => {
  expect(units.nextWeight).toBeDefined();
  expect(units.nextWeight(90, "kg", "barbell")).toBe(95);
  expect(units.nextWeight(40, "kg", "machine")).toBe(42.5);
  expect(units.nextWeight(200, "lbs", "barbell")).toBe(205);
  expect(units.nextWeight(79.8, "kg", "barbell")).toBe(85);
});

test("canonical kg values display without conversion tails and preserve fractional plates", () => {
  expect(units.convertWeight(units.weightInKg(198, "lbs"), "kg", "kg")).toBe(89.81);
  expect(units.convertWeight(12.25, "kg", "kg")).toBe(12.25);
});
