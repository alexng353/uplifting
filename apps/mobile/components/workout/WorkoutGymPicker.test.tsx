import { expect, mock, test } from "bun:test";
import { act, useEffect, useState } from "react";
import { create } from "react-test-renderer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: ({ visible, children }: any) => (visible ? children : null),
}));
mock.module("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
mock.module("expo-router", () => ({
  useRouter: () => ({}),
  useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
}));
mock.module("../../hooks/useThemeColors", () => ({ useThemeColors: () => ({}) }));
const detect = mock(async () => "a");
mock.module("../../services/geolocation", () => ({ detectAndSetNearbyGym: detect }));
mock.module("../../hooks/useGyms", () => ({
  useGyms: () => ({
    gyms: [
      { id: "a", name: "Broadway" },
      { id: "b", name: "Fraser" },
    ],
  }),
}));
mock.module("../../hooks/useCurrentGym", () => ({
  useCurrentGym(source: string) {
    expect(source).toBe("nextWorkout");
    const [currentGymId, setCurrentGymId] = useState("a");
    return { currentGymId, setCurrentGymId };
  },
}));
const { default: WorkoutGymPicker } = await import("./WorkoutGymPicker");

test("shows the current gym, checks it in the picker and updates the row after a change", async () => {
  let renderer!: ReturnType<typeof create>;
  await act(() => {
    renderer = create(<WorkoutGymPicker />);
  });
  expect(detect).toHaveBeenCalledTimes(1);
  const row = () => renderer.root.findByProps({ accessibilityRole: "button" });
  expect(row().props.accessibilityLabel).toContain("Broadway");
  await act(() => row().props.onPress());
  const choices = renderer.root.findAllByProps({ accessibilityRole: "radio" });
  expect(choices.map((c) => c.props.accessibilityState.selected)).toEqual([true, false, false]);
  await act(() => choices[1]!.props.onPress());
  expect(row().props.accessibilityLabel).toContain("Fraser");
  expect(renderer.root.findAllByProps({ accessibilityRole: "radio" })).toHaveLength(0);
  await act(() => renderer.unmount());
});
