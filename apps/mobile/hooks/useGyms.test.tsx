import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {}, clear: async () => {} },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
mock.module("./useAuth", () => ({ useAuth: () => ({ isAuthenticated: true }) }));
let fix: { latitude: number; longitude: number; accuracy: number } | null = {
  latitude: 49,
  longitude: -123,
  accuracy: 10,
};
let lookups = 0;
let locate = async () => fix;
mock.module("../services/geolocation", () => ({
  getFixForCheckin: async () => {
    lookups++;
    return locate();
  },
}));
const sent: unknown[] = [];
mock.module("./useServerGyms", () => ({
  useServerGyms: () => ({}),
  useUpdateServerGym: () => ({}),
  useDeleteServerGym: () => ({}),
  useCreateServerGym: () => ({
    mutateAsync: async (body: object) => {
      sent.push(body);
      return { id: "server-gym", createdAt: "2026-12-03T00:00:00Z", ...body };
    },
  }),
}));
const { useGyms } = await import("./useGyms");
const storage = await import("../services/storage");
let actions!: ReturnType<typeof useGyms>;
let renderer: ReactTestRenderer;
function Probe() {
  actions = useGyms();
  return null;
}
afterEach(async () => {
  await act(() => renderer?.unmount());
  storage.clearAllData();
  sent.length = 0;
  lookups = 0;
  locate = async () => fix;
});
test("registering a gym automatically captures its coordinates and preserves the server ID", async () => {
  fix = { latitude: 49, longitude: -123, accuracy: 10 };
  await act(() => {
    renderer = create(<Probe />);
  });
  await act(async () => {
    await actions.addGym("Here");
  });
  expect(lookups).toBe(1);
  expect(sent).toEqual([{ name: "Here", latitude: 49, longitude: -123 }]);
  expect(storage.getGyms()).toHaveLength(1);
  expect(storage.getGyms()[0]).toMatchObject({ id: "server-gym", latitude: 49, longitude: -123 });
  expect(actions.gyms).toEqual(storage.getGyms());
});
test("denied location still registers a gym without coordinates", async () => {
  fix = null;
  await act(() => {
    renderer = create(<Probe />);
  });
  await act(async () => {
    await actions.addGym("Here");
  });
  expect(storage.getGyms()[0]).toMatchObject({ latitude: null, longitude: null });
});
test("explicitly captured coordinates do not trigger another permission request", async () => {
  await act(() => {
    renderer = create(<Probe />);
  });
  await act(async () => {
    await actions.addGym("Here", 48, -122);
  });
  expect(lookups).toBe(0);
  expect(sent).toEqual([{ name: "Here", latitude: 48, longitude: -122 }]);
});

test("sign-out while registration is locating does not create a gym for another account", async () => {
  let resolve!: (value: typeof fix) => void;
  locate = () =>
    new Promise((r) => {
      resolve = r;
    });
  await act(() => {
    renderer = create(<Probe />);
  });
  let pending!: Promise<unknown>;
  await act(() => {
    pending = actions.addGym("Here").catch((error) => error);
  });
  storage.clearAllData();
  await act(async () => {
    resolve(fix);
    await pending;
  });
  expect(sent).toHaveLength(0);
  expect(storage.getGyms()).toHaveLength(0);
});
