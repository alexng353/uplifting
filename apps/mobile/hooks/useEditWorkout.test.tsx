import { afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
mock.module("./useWorkout", () => ({ useWorkout: () => ({}) }));
mock.module("react-native", () => ({ Platform: { OS: "ios" } }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {} },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
let submitted: any;
const server = {
  id: "workout",
  startTime: "2026-12-11T21:00:00Z",
  endTime: "2026-12-11T22:00:00Z",
  exercises: [
    {
      exercise_id: "adduction",
      is_unilateral: false,
      sets: [
        {
          id: "work1",
          reps: 9,
          weight: "100",
          weightUnit: "lbs",
          isWarmup: false,
          createdAt: "2026-12-11T21:54:57.483Z",
        },
        {
          id: "warm",
          reps: 6,
          weight: "75",
          weightUnit: "lbs",
          isWarmup: true,
          createdAt: "2026-12-11T21:55:05.492Z",
        },
        {
          id: "work2",
          reps: 9,
          weight: "100",
          weightUnit: "lbs",
          isWarmup: false,
          createdAt: "2026-12-11T21:55:45.891Z",
        },
      ],
    },
  ],
};
mock.module("../lib/api", () => ({
  unwrap: (v: any) => v,
  api: {
    api: {
      v1: {
        workouts: () => ({
          put: async (body: any) => {
            submitted = body;
            return {};
          },
        }),
      },
    },
  },
}));
mock.module("@tanstack/react-query", () => ({
  useQueryClient: () => ({ getQueryData: () => server, invalidateQueries: () => {} }),
  useQuery: ({ queryKey }: any) =>
    queryKey[0] === "exercises"
      ? { data: [{ id: "adduction", name: "Adduction", exercise_type: "machine" }] }
      : {},
  useMutation: ({ mutationFn, onSuccess }: any) => ({
    mutateAsync: async (w: any) => {
      const result = await mutationFn(w);
      onSuccess?.();
      return result;
    },
  }),
}));
const { useEditWorkoutState } = await import("./useEditWorkout");
let state: ReturnType<typeof useEditWorkoutState>;
let renderer: ReactTestRenderer;
function Probe() {
  state = useEditWorkoutState("workout");
  return null;
}
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
  submitted = undefined;
});
test("editor restores a saved warmup before working sets without changing timestamps", async () => {
  await act(() => {
    renderer = create(<Probe />);
  });
  const sets = state.workout!.exercises[0].sets;
  expect(sets.map((s) => s.id)).toEqual(["warm", "work1", "work2"]);
  expect(sets[0]).toMatchObject({ warmup: true, createdAt: "2026-12-11T21:55:05.492Z" });
  expect(sets[1].warmup).toBe(false);
  await act(async () => {
    await state.save();
  });
  expect(submitted.exercises[0].sets.map((s: any) => [s.weight, s.is_warmup])).toEqual([
    [75, true],
    [100, false],
    [100, false],
  ]);
});
