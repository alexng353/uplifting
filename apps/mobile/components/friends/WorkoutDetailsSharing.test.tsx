import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({ View: "View", Text: "Text", Switch: "Switch" }));
let server: { shareWorkoutDetails: boolean } | undefined = { shareWorkoutDetails: true };
let fail = false;
const put = mock(async () => {
  if (fail) throw new Error("offline");
});
mock.module("../../hooks/useServerSettings", () => ({
  useServerSettings: () => ({ data: server, isLoading: !server }),
  useUpdateSettings: () => ({ mutateAsync: put }),
}));
const { default: Sharing } = await import("./WorkoutDetailsSharing");
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
  put.mockClear();
  fail = false;
});
test("defaults on and waits for server confirmation before showing off", async () => {
  server = { shareWorkoutDetails: true };
  await act(() => {
    renderer = create(<Sharing />);
  });
  let toggle = renderer.root.findByType("Switch" as never);
  expect(toggle.props.value).toBe(true);
  await act(async () => {
    await toggle.props.onValueChange(false);
  });
  expect(put).toHaveBeenCalledWith({ shareWorkoutDetails: false });
  expect(renderer.root.findByType("Switch" as never).props.value).toBe(true);
});
test("failed save keeps sharing on and shows a retry message", async () => {
  server = { shareWorkoutDetails: true };
  fail = true;
  await act(() => {
    renderer = create(<Sharing />);
  });
  await act(async () => {
    await renderer.root.findByType("Switch" as never).props.onValueChange(false);
  });
  expect(renderer.root.findByType("Switch" as never).props.value).toBe(true);
  expect(JSON.stringify(renderer.toJSON())).toContain("Try again");
});
test("does not allow changing privacy before settings load", async () => {
  server = undefined;
  await act(() => {
    renderer = create(<Sharing />);
  });
  expect(renderer.root.findByType("Switch" as never).props.disabled).toBe(true);
});
