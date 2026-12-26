import { afterEach, beforeEach, expect, mock, test, setSystemTime } from "bun:test";
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {}, clear: async () => {} },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
const { detectNearbyGym } = await import("./gym-selection");
const {
  clearAllData,
  getGymSelectionSession,
  setGyms,
  setCurrentGymId,
  getCurrentGymId,
  setCurrentWorkout,
  subscribeCurrentGym,
} = await import("./storage");
const fraser = {
  id: "fraser",
  name: "Anytime",
  latitude: 49.23,
  longitude: -123.09,
  createdAt: "",
};
const golds = { id: "golds", name: "Broadway", latitude: 49.26, longitude: -123.14, createdAt: "" };
function start(id: string) {
  setCurrentWorkout({
    id,
    kind: "workout",
    startTime: new Date().toISOString(),
    privacy: "private",
    exercises: [],
  });
}
beforeEach(() => {
  setGyms([fraser, golds]);
  setCurrentGymId(fraser.id, "server");
});
afterEach(() => {
  setSystemTime();
  clearAllData();
});
test("yesterday's manual Fraser pick yields to Gold's and a late settings response cannot undo it", async () => {
  setSystemTime(new Date(2026, 11, 21, 10));
  start("monday");
  setCurrentGymId(fraser.id, "manual");
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(fraser.id);
  setSystemTime(new Date(2026, 11, 22, 10));
  const updates: (string | null)[] = [];
  const unsubscribe = subscribeCurrentGym(() => updates.push(getCurrentGymId()));
  try {
    await detectNearbyGym(async () => golds);
    setCurrentGymId(fraser.id, "server");
    expect(getCurrentGymId()).toBe(golds.id);
    expect(updates).toEqual([golds.id]);
    setCurrentWorkout(null);
    start("tuesday");
    await detectNearbyGym(async () => fraser);
    expect(getCurrentGymId()).toBe(fraser.id);
  } finally {
    unsubscribe();
  }
});
test("manual selection wins over pending GPS and holds only for this workout", async () => {
  start("first");
  const pending = detectNearbyGym(async () => golds);
  setCurrentGymId(null, "manual");
  await pending;
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBeNull();
  setCurrentWorkout(null);
  start("next");
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(golds.id);
});
test("a manual pick outside a workout beats a pending request but allows a new arrival", async () => {
  const pending = detectNearbyGym(async () => golds);
  setCurrentGymId(fraser.id, "manual");
  await pending;
  expect(getCurrentGymId()).toBe(fraser.id);
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(golds.id);
});
test("missing permission or no nearby gym keeps the last local match", async () => {
  await detectNearbyGym(async () => golds);
  await detectNearbyGym(async () => null);
  await detectNearbyGym(async () => ({ latitude: 0, longitude: 0 }));
  expect(getCurrentGymId()).toBe(golds.id);
});
test("an older location or a fix from a previous account cannot change the selection", async () => {
  await Promise.all([detectNearbyGym(async () => golds), detectNearbyGym(async () => fraser)]);
  expect(getCurrentGymId()).toBe(fraser.id);
  const pending = detectNearbyGym(async () => golds);
  clearAllData();
  setGyms([golds]);
  await pending;
  expect(getCurrentGymId()).toBeNull();
});

test("removing a gym clears its manual hold and the next fix selects a saved gym", async () => {
  start("same-day");
  setCurrentGymId(fraser.id, "manual");
  setGyms([golds]);
  expect(getCurrentGymId()).toBeNull();
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(golds.id);
});

test("Workout picker beats focus, Start and foreground detection for one workout", async () => {
  const pending = detectNearbyGym(async () => golds);
  setCurrentGymId(fraser.id, "nextWorkout");
  await pending;
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(fraser.id);
  start("first");
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(fraser.id);
  setCurrentWorkout(null);
  start("second");
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(golds.id);
});

test("an unused None choice expires the next day", async () => {
  setSystemTime(new Date(2026, 11, 21, 10));
  setCurrentGymId(null, "nextWorkout");
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBeNull();
  setSystemTime(new Date(2026, 11, 22, 10));
  await detectNearbyGym(async () => golds);
  expect(getCurrentGymId()).toBe(golds.id);
});

test("relaunch with a persisted None choice prevents server seeding before and after Start", () => {
  setCurrentGymId(null, "nextWorkout");
  // A cold launch restores storage but starts a fresh in-memory selection session.
  getGymSelectionSession().local = false;
  setCurrentGymId(fraser.id, "server");
  expect(getCurrentGymId()).toBeNull();
  start("first");
  setCurrentGymId(fraser.id, "server");
  expect(getCurrentGymId()).toBeNull();
});
