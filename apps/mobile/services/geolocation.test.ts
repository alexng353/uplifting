import { beforeEach, expect, mock, test } from "bun:test";
let status = "undetermined";
let prompts = 0;
let positions = 0;
mock.module("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", UNDETERMINED: "undetermined", DENIED: "denied" },
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: async () => ({ status }),
  requestForegroundPermissionsAsync: async () => {
    prompts++;
    status = "granted";
    return { status };
  },
  getCurrentPositionAsync: async () => {
    positions++;
    return { coords: { latitude: 49, longitude: -123, accuracy: 10 } };
  },
}));
mock.module("./storage", () => ({
  getGyms: () => [],
  getCurrentGymId: () => null,
  getGymSelectionSession: () => ({ manual: false }),
  setCurrentGymId: () => {},
}));
const { getCurrentPosition, getFixForCheckin } = await import("./geolocation");
beforeEach(() => {
  status = "undetermined";
  prompts = 0;
  positions = 0;
});
test("cold-open lookup never prompts for location", async () => {
  expect(await getCurrentPosition()).toBeNull();
  expect(prompts).toBe(0);
  expect(positions).toBe(0);
});
test("first registration/check-in requests foreground permission and gets a fix", async () => {
  expect(await getFixForCheckin()).toEqual({ latitude: 49, longitude: -123, accuracy: 10 });
  expect(prompts).toBe(1);
  await getFixForCheckin();
  expect(prompts).toBe(1);
  expect(positions).toBe(2);
});
test("denied permission is not requested again by check-ins", async () => {
  status = "denied";
  expect(await getFixForCheckin()).toBeNull();
  expect(prompts).toBe(0);
  expect(positions).toBe(0);
});
