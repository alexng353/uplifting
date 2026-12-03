import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let denied = false;
let calls = 0;
let routeId: string | undefined;
mock.module("../lib/api", () => ({
  api: {
    api: {
      v1: {
        friends: {
          "workout-details": ({ workoutId }: { workoutId: string }) => {
            routeId = workoutId;
            return {
              get: async () => {
                calls++;
                if (denied) throw new Error("404");
                return { data: { name: "Shared workout", exercises: [] } };
              },
            };
          },
        },
      },
    },
  },
  unwrap: (result: { data: unknown }) => result.data,
}));
let focus: (() => void | (() => void)) | undefined;
mock.module("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    focus = callback;
  },
}));
const { useFriendWorkoutDetails } = await import("./useFriendWorkoutDetails");
let query: ReturnType<typeof useFriendWorkoutDetails>;
function Probe() {
  query = useFriendWorkoutDetails("workout-id");
  return null;
}
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
});
test("fetches only when focused and rechecks access when returning", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(() => {
    renderer = create(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  expect(calls).toBe(0);
  expect(query.isFetching).toBe(true);
  let blur: void | (() => void);
  await act(async () => {
    blur = focus?.();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(routeId).toBe("workout-id");
  expect(calls).toBe(1);
  expect(query.data?.name).toBe("Shared workout");
  await act(() => blur?.());
  expect(query.isFetching).toBe(true);
  denied = true;
  await act(async () => {
    focus?.();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(calls).toBe(2);
  expect(query.isError).toBe(true);
  client.clear();
});
