import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable" }));
const { default: FeedCard } = await import("./FeedCard");
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
});
const item = {
  workout_id: "w",
  username: "friend",
  real_name: "Friend",
  workout_name: "Workout",
  duration_minutes: 20,
  total_volume: 100,
  total_sets: 2,
  gym_location: null,
  start_time: "2026-12-03",
  details_available: true,
};
test("opens shared details on press", async () => {
  const open = mock();
  await act(() => {
    renderer = create(<FeedCard item={item} unit="kg" onPress={open} />);
  });
  const button = renderer.root.findAllByType("Pressable" as never)[0];
  expect(button).toBeDefined();
  await act(() => button.props.onPress());
  expect(open).toHaveBeenCalledTimes(1);
});
test("private or legacy summary has no enabled detail action", async () => {
  for (const available of [false, undefined]) {
    await act(() => {
      renderer = create(
        <FeedCard item={{ ...item, details_available: available }} unit="kg" onPress={mock()} />,
      );
    });
    const buttons = renderer.root.findAllByType("Pressable" as never);
    expect(buttons.every((b) => b.props.disabled || !b.props.onPress)).toBe(true);
    await act(() => renderer.unmount());
  }
});
