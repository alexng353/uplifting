import { expect, test } from "bun:test";
import { selectNearbyGym } from "./nearby-gym";

const position = { latitude: 0, longitude: 0 };
const gyms = [
  { id: "far", latitude: 0.002, longitude: 0 },
  { id: "near", latitude: 0.001, longitude: 0 },
];
test("chooses the nearest gym within 300 metres", () => {
  expect(selectNearbyGym(gyms, position, "old")).toBe("near");
});
test("no match outside the radius", () => {
  expect(
    selectNearbyGym([{ id: "outside", latitude: 0.003, longitude: 0 }], position, "old"),
  ).toBeNull();
});
test("ties prefer current gym, otherwise stable list order", () => {
  const tied = [gyms[0], { ...gyms[0], id: "tie" }];
  expect(selectNearbyGym(tied, position, "tie")).toBe("tie");
  expect(selectNearbyGym(tied, position, null)).toBe("far");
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
    ),
  ).toBeNull();
});
