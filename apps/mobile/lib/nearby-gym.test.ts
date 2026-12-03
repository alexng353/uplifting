import { expect, test } from "bun:test";
import { selectNearbyGym } from "./nearby-gym";

const position = { latitude: 0, longitude: 0 };
const gyms = [
  { id: "far", latitude: 0.002, longitude: 0 },
  { id: "near", latitude: 0.001, longitude: 0 },
];
test("chooses the nearest gym within 250 metres", () => {
  expect(selectNearbyGym(gyms, position, "old", false)).toBe("near");
});
test("keeps current gym outside the radius", () => {
  expect(
    selectNearbyGym([{ id: "outside", latitude: 0.0023, longitude: 0 }], position, "old", false),
  ).toBe("old");
});
test("ties prefer current gym, otherwise stable list order", () => {
  const tied = [gyms[0], { ...gyms[0], id: "tie" }];
  expect(selectNearbyGym(tied, position, "tie", false)).toBe("tie");
  expect(selectNearbyGym(tied, position, null, false)).toBe("far");
});
test("ignores absent and invalid coordinates", () => {
  expect(
    selectNearbyGym(
      [
        { id: "missing", latitude: null, longitude: null },
        { id: "bad", latitude: NaN, longitude: 0 },
      ],
      position,
      "old",
      false,
    ),
  ).toBe("old");
});
test("manual selection wins, including no gym", () => {
  expect(selectNearbyGym(gyms, position, "manual", true)).toBe("manual");
  expect(selectNearbyGym(gyms, position, null, true)).toBeNull();
});
