import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  FlatList: ({ data, renderItem, ListHeaderComponent, ListEmptyComponent }: any) => (
    <>
      {ListHeaderComponent}
      {data.length ? data.map((item: any) => renderItem({ item })) : ListEmptyComponent}
    </>
  ),
  ActivityIndicator: "ActivityIndicator",
}));
let state: any;
mock.module("../../hooks/useFriendWorkoutDetails", () => ({
  useFriendWorkoutDetails: () => state,
}));
const { default: Details } = await import("./FriendWorkoutDetails");
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
});
const base = { weightUnit: "kg", weight: 20, reps: 10, createdAt: "2026-12-03" };
test("renders ordered exercises, every set, warmups and Bi/Uni/Split", async () => {
  state = {
    data: {
      name: "Leg day",
      exercises: [
        {
          id: "e",
          name: "Squat",
          sets: [
            { ...base, id: "1", warmup: true },
            { ...base, id: "2", side: "R", layout: "combined" },
            { ...base, id: "3", side: "L", layout: "combined" },
            { ...base, id: "4", side: "R", weight: 25 },
            { ...base, id: "5", side: "L", weight: 22 },
          ],
        },
        {
          id: "t",
          name: "Walk",
          sets: [
            { ...base, id: "6", durationSeconds: 600, speed: 3, speedUnit: "mph", incline: 5 },
          ],
        },
      ],
    },
  };
  await act(() => {
    renderer = create(<Details workoutId="w" />);
  });
  const output = JSON.stringify(renderer.toJSON());
  for (const label of [
    "Squat",
    "Walk",
    "Warmup",
    "Working",
    "Bi",
    "Uni",
    "Split",
    "10 × 20 kg",
    "25 kg",
    "22 kg",
    "10:00",
  ])
    expect(output).toContain(label);
  expect(output.indexOf("Squat")).toBeLessThan(output.indexOf("Walk"));
});
test("hides stale data while rechecking access or when access is denied", async () => {
  for (const flags of [{ isFetching: true }, { isError: true }]) {
    state = { ...flags, data: { name: "Secret workout", exercises: [] } };
    await act(() => {
      renderer = create(<Details workoutId="w" />);
    });
    expect(JSON.stringify(renderer.toJSON())).not.toContain("Secret workout");
    await act(() => renderer.unmount());
  }
});
