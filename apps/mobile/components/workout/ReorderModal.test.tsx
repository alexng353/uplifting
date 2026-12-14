import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import type { StoredSet, StoredWorkoutExercise } from "../../services/storage";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  Modal: "Modal",
  Pressable: "Pressable",
  Text: "Text",
  View: "View",
}));
mock.module("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
mock.module("react-native-gesture-handler", () => ({
  Gesture: {
    Pan: () => {
      const chain: any = {};
      for (const key of [
        "minDistance",
        "blocksExternalGesture",
        "onStart",
        "onUpdate",
        "onFinalize",
      ])
        chain[key] = () => chain;
      return chain;
    },
  },
  GestureDetector: "GestureDetector",
  GestureHandlerRootView: "View",
  ScrollView: "ScrollView",
}));
mock.module("react-native-reanimated", () => ({
  default: { View: "View" },
  runOnJS: (f: unknown) => f,
  useAnimatedStyle: (f: () => unknown) => f(),
  useSharedValue: (value: unknown) => ({ value }),
  withSpring: (value: unknown) => value,
}));
mock.module("../../hooks/useThemeColors", () => ({ useThemeColors: () => ({}) }));
mock.module("../../lib/haptics", () => ({ lightTap() {}, pickUpTap() {}, selectionTick() {} }));
let exercise: StoredWorkoutExercise;
mock.module("../../hooks/useWorkoutActions", () => ({
  useWorkoutActions: () => ({ workout: { exercises: [exercise] }, reorderExercises() {} }),
}));
const { default: ReorderModal } = await import("./ReorderModal");
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
});
const set = (id: string, values: Partial<StoredSet> = {}): StoredSet => ({
  id,
  weightUnit: "kg",
  createdAt: "2026-12-14T19:00:00Z",
  ...values,
});
async function label(sets: StoredSet[]) {
  exercise = { exerciseId: "curl", exerciseName: "Curl", sets };
  await act(() => {
    renderer = create(<ReorderModal visible onClose={() => {}} />);
  });
  return renderer.root
    .findAllByType("Text" as never)
    .map((n) => [n.props.children].flat().join(""));
}
test("bilateral count excludes the trailing empty suggestion", async () => {
  expect(
    await label([
      set("1", { reps: 6, weight: 25, warmup: true }),
      set("2", { reps: 8, weight: 50 }),
      set("3", { reps: 8, weight: 50 }),
      set("ghost"),
    ]),
  ).toContain("3 sets");
});
test.each(["combined", undefined] as const)(
  "paired %s sets count once and say unilateral",
  async (layout) => {
    const sets = [1, 2, 3, 4].flatMap((n) =>
      (["R", "L"] as const).map((side) =>
        set(`${side}${n}`, { side, layout, ...(n < 4 ? { reps: 8, weight: 50 } : {}) }),
      ),
    );
    expect(await label(sets)).toContain("3 unilateral");
  },
);
test("a partially entered unilateral pair counts once", async () => {
  expect(
    await label([
      set("R", { side: "R", reps: 6 }),
      set("L", { side: "L" }),
      set("R2", { side: "R" }),
      set("L2", { side: "L" }),
    ]),
  ).toContain("1 unilateral");
});
test("an exercise with only a ghost has no logged sets", async () => {
  expect(await label([set("ghost")])).toContain("0 sets");
});

test("mixed modes keep their counts separate", async () => {
  expect(
    await label([
      set("bi", { reps: 6, weight: 0 }),
      set("R", { side: "R", weight: 25 }),
      set("L", { side: "L", weight: 25 }),
      set("ghost"),
    ]),
  ).toContain("1 set · 1 unilateral");
});
