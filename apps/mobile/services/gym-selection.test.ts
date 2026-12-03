import { beforeEach, expect, mock, test } from "bun:test";
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {}, clear: async () => {} },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
let resolvePosition: (position: unknown) => void;
let granted = true;
mock.module("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted" },
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: async () => ({ status: granted ? "granted" : "denied" }),
  getCurrentPositionAsync: () =>
    new Promise((resolve) => {
      resolvePosition = resolve;
    }),
}));
const storage = await import("./storage");
const { detectAndSetNearbyGym } = await import("./geolocation");
beforeEach(() => {
  storage.clearAllData();
  granted = true;
  storage.setGyms([{ id: "near", name: "Nearby", latitude: 0, longitude: 0, createdAt: "" }]);
});
test("auto detection notifies mounted consumers and survives stale server settings", async () => {
  let changes = 0;
  const unsubscribe = storage.subscribeCurrentGym(() => changes++);
  const pending = detectAndSetNearbyGym();
  await Promise.resolve();
  await Promise.resolve();
  resolvePosition({ coords: { latitude: 0, longitude: 0 } });
  await pending;
  expect(storage.getCurrentGymId()).toBe("near");
  expect(changes).toBe(1);
  storage.setCurrentGymId("server-old", "server");
  expect(storage.getCurrentGymId()).toBe("near");
  unsubscribe();
});
test("manual choice during a location request wins", async () => {
  const pending = detectAndSetNearbyGym();
  await Promise.resolve();
  await Promise.resolve();
  storage.setCurrentGymId("manual", "manual");
  resolvePosition({ coords: { latitude: 0, longitude: 0 } });
  await pending;
  expect(storage.getCurrentGymId()).toBe("manual");
});
test("denied permission keeps the current gym", async () => {
  granted = false;
  storage.setCurrentGymId("old");
  await detectAndSetNearbyGym();
  expect(storage.getCurrentGymId()).toBe("old");
});
test("sign-out invalidates an in-flight fix", async () => {
  const pending = detectAndSetNearbyGym();
  await Promise.resolve();
  await Promise.resolve();
  storage.clearAllData();
  storage.setGyms([
    { id: "other-account", name: "Other", latitude: 0, longitude: 0, createdAt: "" },
  ]);
  resolvePosition({ coords: { latitude: 0, longitude: 0 } });
  await pending;
  expect(storage.getCurrentGymId()).toBeNull();
});
test("editing coordinates preserves them on later rename", () => {
  storage.updateGym("near", "Renamed", { latitude: 49, longitude: -123 });
  storage.updateGym("near", "Again");
  expect(storage.getGyms()[0]).toMatchObject({ name: "Again", latitude: 49, longitude: -123 });
});

test("detecting the already selected gym still wins over a stale server value", async () => {
  storage.setCurrentGymId("near");
  const pending = detectAndSetNearbyGym();
  await Promise.resolve();
  await Promise.resolve();
  resolvePosition({ coords: { latitude: 0, longitude: 0 } });
  await pending;
  storage.setCurrentGymId("server-old", "server");
  expect(storage.getCurrentGymId()).toBe("near");
});
test("the newest location request wins over an earlier app-open request", async () => {
  const first = detectAndSetNearbyGym();
  await Promise.resolve();
  await Promise.resolve();
  const resolveFirst = resolvePosition;
  const second = detectAndSetNearbyGym();
  await Promise.resolve();
  await Promise.resolve();
  resolvePosition({ coords: { latitude: 10, longitude: 10 } });
  await second;
  resolveFirst({ coords: { latitude: 0, longitude: 0 } });
  await first;
  expect(storage.getCurrentGymId()).toBeNull();
});
