import { beforeEach, expect, mock, test } from "bun:test";
import type { Fix } from "../lib/gym-checkins";
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {}, clear: async () => {} },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
let fix: Fix | null = null;
let locate = async () => fix;
let lookups = 0;
mock.module("./geolocation", () => ({
  getFixForCheckin: () => {
    lookups++;
    return locate();
  },
}));
const updates: Array<{ gymId: string; body: object }> = [];
const checkins: object[] = [];
mock.module("../lib/api", () => ({
  api: {
    api: {
      v1: {
        gyms: ({ gymId }: { gymId: string }) => ({
          put: async (body: object) => {
            updates.push({ gymId, body });
            return { error: null };
          },
        }),
        gate: {
          checkins: {
            post: async (body: object) => {
              checkins.push(body);
              return { error: null };
            },
          },
        },
      },
    },
  },
}));
const storage = await import("./storage");
const { recordGymCheckin } = await import("./gym-checkins");
beforeEach(() => {
  storage.clearAllData();
  storage.setGymCheckinUser("alex");
  storage.setGyms([{ id: "gym", name: "Here", latitude: null, longitude: null, createdAt: "" }]);
  storage.setCurrentGymId("gym");
  fix = { latitude: 49, longitude: -123, accuracy: 10 };
  locate = async () => fix;
  updates.length = 0;
  checkins.length = 0;
  lookups = 0;
});
async function checkin() {
  await recordGymCheckin("workout", "start", "2026-12-03T17:00:00Z");
}
test("first workout check-in learns and syncs the selected gym from the same foreground fix", async () => {
  await checkin();
  expect(lookups).toBe(1);
  expect(storage.getGyms()[0]).toMatchObject({ latitude: 49, longitude: -123 });
  expect(updates).toEqual([
    { gymId: "gym", body: { name: "Here", latitude: 49, longitude: -123 } },
  ]);
  expect(checkins).toHaveLength(1);
});
test("a nearby check-in refines a gym location", async () => {
  storage.updateGym("gym", "Here", { latitude: 49.005, longitude: -123 });
  await checkin();
  expect(storage.getGyms()[0].latitude).toBe(49);
});
test("a wrong-gym check-in over 1 km away never moves the saved gym", async () => {
  storage.updateGym("gym", "Here", { latitude: 49.01, longitude: -123 });
  await checkin();
  expect(storage.getGyms()[0].latitude).toBe(49.01);
  expect(updates).toHaveLength(0);
  expect(checkins).toHaveLength(1);
});
test("denied permission keeps the gym unchanged and still records the check-in", async () => {
  fix = null;
  await checkin();
  expect(storage.getGyms()[0].latitude).toBeNull();
  expect(updates).toHaveLength(0);
  expect(checkins).toHaveLength(1);
});
test("a sign-out while GPS is pending cannot teach another account's gym", async () => {
  let resolve!: (value: Fix | null) => void;
  locate = () =>
    new Promise((r) => {
      resolve = r;
    });
  const pending = recordGymCheckin("workout", "start", "2026-12-03T17:00:00Z");
  storage.clearAllData();
  storage.setGymCheckinUser("other");
  storage.setGyms([{ id: "gym", name: "Other", latitude: null, longitude: null, createdAt: "" }]);
  resolve(fix);
  await pending;
  expect(storage.getGyms()[0].latitude).toBeNull();
  expect(updates).toHaveLength(0);
});
test("changing the selected gym while GPS is pending does not teach the newly selected gym", async () => {
  let resolve!: (value: Fix | null) => void;
  locate = () =>
    new Promise((r) => {
      resolve = r;
    });
  const pending = recordGymCheckin("workout", "start", "2026-12-03T17:00:00Z");
  storage.setCurrentGymId("other", "manual");
  resolve(fix);
  await pending;
  expect(updates).toHaveLength(0);
  expect(storage.getGyms()[0].latitude).toBeNull();
});
