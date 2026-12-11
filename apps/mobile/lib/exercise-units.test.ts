import { expect, mock, test } from "bun:test";
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {} },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
const storage = await import("../services/storage");
test("unit preference is isolated by exercise and profile and can inherit again", () => {
  expect(storage.setExerciseUnit).toBeDefined();
  storage.setExerciseUnit("rdl", "broadway", "kg");
  expect(storage.getExerciseUnit("rdl", "broadway")).toBe("kg");
  expect(storage.getExerciseUnit("rdl", "other")).toBeNull();
  expect(storage.getExerciseUnit("curl", "broadway")).toBeNull();
  storage.setExerciseUnit("rdl", "broadway", null);
  expect(storage.getExerciseUnit("rdl", "broadway")).toBeNull();
});
