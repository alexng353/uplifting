import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let server = { shareWorkoutDetails: true };
const bodies: Record<string, unknown>[] = [];
mock.module("../lib/api", () => ({
  api: {
    api: {
      v1: {
        users: {
          settings: {
            get: async () => ({ data: server }),
            put: async (body: Record<string, unknown>) => {
              bodies.push(body);
              if (body.share_workout_details !== undefined)
                server = { shareWorkoutDetails: body.share_workout_details as boolean };
              return { data: server };
            },
          },
        },
      },
    },
  },
  unwrap: (response: { data: unknown }) => response.data,
}));
const { useServerSettings, useUpdateSettings } = await import("./useServerSettings");
const seen: Array<boolean | undefined> = [];
let save: ReturnType<typeof useUpdateSettings>["mutateAsync"];
function Probe({ index }: { index: number }) {
  seen[index] = useServerSettings().data?.shareWorkoutDetails;
  save = useUpdateSettings().mutateAsync;
  return null;
}
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
});
test("Friends and Settings share the confirmed preference and send only an explicit privacy change", async () => {
  const client = new QueryClient();
  await act(() => {
    renderer = create(
      <QueryClientProvider client={client}>
        <Probe index={0} />
        <Probe index={1} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(seen).toEqual([true, true]);
  await act(async () => {
    await save({ shareWorkoutDetails: false });
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(seen).toEqual([false, false]);
  expect(bodies[0].share_workout_details).toBe(false);
  await act(async () => {
    await save({ shareOnlineStatus: true });
  });
  expect(bodies[1].share_workout_details).toBeUndefined();
  expect(server.shareWorkoutDetails).toBe(false);
  client.clear();
});
