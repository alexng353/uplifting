import { afterEach, describe, expect, mock, test } from "bun:test";
import { act, useState, type ReactNode } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import type { StoredSet, StoredWorkoutExercise } from "../../services/storage";
import type { SetSuggestion } from "../../lib/previous-sets";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

mock.module("react-native", () => ({
  View: "View",
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Switch: "Switch",
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? children : null,
  FlatList: "FlatList",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "ios" },
  Alert: { alert: () => {} },
}));
mock.module("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
// ExerciseSlide imports services/storage (replaceSetCounts), which loads these natives.
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { setItem: async () => {}, removeItem: async () => {}, getItem: async () => null },
}));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
mock.module("react-native-keyboard-controller", () => ({ KeyboardAwareScrollView: "ScrollView" }));
mock.module("../../hooks/useThemeColors", () => ({ useThemeColors: () => ({}) }));
let settings: Record<string, unknown> = {};
let mode = "editing";
let canonicalWrites = false;
const HISTORY: SetSuggestion = { reps: 6, weight: 220, weightUnit: "kg" };
const LEFT_HISTORY: SetSuggestion = { reps: 5, weight: 100, weightUnit: "kg" };
let suggestionFor = (_setNumber: number, side?: "L" | "R", _warmup?: boolean): SetSuggestion =>
  side === "L" ? LEFT_HISTORY : HISTORY;
let warmupCount = 0;
let target: number | null = null;
let previous: StoredSet[] = [];
mock.module("../../hooks/useSettings", () => ({
  useSettings: () => ({ settings, getDisplayUnit: () => settings.displayUnit ?? "kg" }),
}));
mock.module("../../hooks/usePreviousSets", () => ({
  usePreviousSets: () => ({
    getSuggestion: (
      _exerciseId: string,
      _profileId: string,
      setNumber: number,
      side?: "L" | "R",
      opts: { warmup?: boolean } = {},
    ) => suggestionFor(setNumber, side, opts.warmup),
    getWarmupCount: () => warmupCount,
    getTargetSetCount: () => target,
    getPrevious: () => previous,
  }),
}));
let profiles: Array<{ id: string; name: string; note?: string | null }> = [];
mock.module("../../hooks/useExerciseProfiles", () => ({
  useExerciseProfiles: () => ({ data: profiles }),
  useCreateExerciseProfile: () => ({}),
  useRenameExerciseProfile: () => ({}),
}));
mock.module("../../hooks/useSideDefault", () => ({
  useSideDefault: (_id: string, fallback: string) => [fallback, () => {}],
}));
const saveNote = mock((_values: unknown, callbacks: { onSuccess: () => void }) =>
  callbacks.onSuccess(),
);
const baseNotes = new Map<string, string>();
mock.module("../../hooks/useExerciseNotes", () => ({
  useExerciseNotes: () => ({ data: baseNotes }),
  useSetExerciseNote: () => ({ mutate: saveNote }),
}));
mock.module("../../hooks/useGymProfileSuggestion", () => ({
  useGymProfileSuggestion: () => ({
    getSuggestedProfile: () => "black",
    currentGymId: "golds",
    recordProfileUsage: () => {},
  }),
}));
mock.module("./RestTimer", () => ({ default: () => null }));
mock.module("../../hooks/useExerciseHistory", () => ({ useExerciseHistory: () => ({}) }));
mock.module("../../hooks/useWorkout", () => ({
  useOptionalWorkout: () => null,
  supersetGroups: () => [],
}));

let exercise: StoredWorkoutExercise;
let setExerciseState: (exercise: StoredWorkoutExercise) => void;
// Like the real store's synchronous cache: auto-add runs before React rerenders.
function updateExercise(next: StoredWorkoutExercise) {
  exercise = next;
  setExerciseState(next);
}
const trimTrailingEmptySets = mock(() => {});
const moveWarmupsFirst = mock(() => {});
const rowModeCalls: [number, string][] = [];

mock.module("../../hooks/useWorkoutActions", () => ({
  useWorkoutActions: () => ({
    mode,
    updateSet: (_exerciseId: string, setId: string, updates: Partial<StoredSet>) =>
      updateExercise({
        ...exercise,
        sets: exercise.sets.map((set) =>
          set.id === setId
            ? canonicalWrites
              ? canonicalWeightUpdate(set, updates)
              : { ...set, ...updates }
            : set,
        ),
      }),
    addSet: (_exerciseId: string, weightUnit: string, reps?: number, weight?: number) =>
      updateExercise({
        ...exercise,
        sets: [
          ...exercise.sets,
          makeSet(String(exercise.sets.length + 1), { weightUnit, reps, weight }),
        ],
      }),
    addUnilateralPair: (
      _exerciseId: string,
      weightUnit: string,
      _reps?: number,
      _weight?: number,
      layout?: "combined",
    ) =>
      updateExercise({
        ...exercise,
        sets: [
          ...exercise.sets,
          makeSet(`R${exercise.sets.length}`, { weightUnit, side: "R", layout }),
          makeSet(`L${exercise.sets.length}`, { weightUnit, side: "L", layout }),
        ],
      }),
    trimTrailingEmptySets,
    moveWarmupsFirst,
    setRowMode: (_exerciseId: string, row: number, mode: string) => rowModeCalls.push([row, mode]),
    changeExerciseProfile: (
      _exerciseId: string,
      profileId: string | undefined,
      exerciseName: string,
    ) => updateExercise({ ...exercise, profileId, exerciseName }),
  }),
}));

const { canonicalWeightUpdate } = await import("../../lib/workout-mutations");
const { default: ExerciseSlide } = await import("./ExerciseSlide");
const { TextInput } = await import("react-native");

function makeSet(id: string, values: Partial<StoredSet> = {}): StoredSet {
  return { id, weightUnit: "kg", createdAt: "2026-09-06T12:00:00Z", ...values };
}

let renderer: ReactTestRenderer;

async function renderSets(sets: StoredSet[], isUnilateral = false, exerciseType?: string) {
  function Harness() {
    const [state, setState] = useState<StoredWorkoutExercise>({
      exerciseId: "exercise",
      exerciseName: "Squat",
      sets,
      isUnilateral,
      exerciseType,
    });
    exercise = state;
    setExerciseState = setState;
    return <ExerciseSlide exercise={state} />;
  }
  await act(() => {
    renderer = create(<Harness />);
  });
}

function input(row: number, field: "reps" | "weight") {
  return renderer.root.findAllByType(TextInput)[row * 2 + (field === "weight" ? 1 : 0)];
}

async function enter(row: number, field: "reps" | "weight", text: string) {
  await act(() => input(row, field).props.onChangeText(text));
}

afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
  trimTrailingEmptySets.mockClear();
  settings = {};
  canonicalWrites = false;
  mode = "editing";
  target = null;
  previous = [];
  warmupCount = 0;
  suggestionFor = (_setNumber, side) => (side === "L" ? LEFT_HISTORY : HISTORY);
  profiles = [];
  baseNotes.clear();
  saveNote.mockClear();
  const { setExerciseUnit } = await import("../../services/storage");
  setExerciseUnit("exercise", "kg-profile", null);
});

describe("exercise unit override", () => {
  test("default shows the resolved automatic unit", async () => {
    await renderSets([makeSet("work")]);
    await act(() => renderer.root.findByProps({ testID: "exercise-menu" }).props.onPress());
    expect(renderer.root.findByProps({ children: "Default (kg)" }).props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
    });
  });
  test("pound entry survives canonical storage without losing fractional plates", async () => {
    settings = { displayUnit: "lbs" };
    canonicalWrites = true;
    await renderSets([makeSet("work")]);
    await enter(0, "weight", "12.25");
    expect(exercise.sets[0].weightUnit).toBe("kg");
    expect(exercise.sets[0].weight).toBeCloseTo(12.25 * 0.45359237, 6);
    await act(() => input(0, "weight").props.onBlur());
    expect(input(0, "weight").props.value).toBe("12.25");
  });
  test("kg barbell increment changes the entered load by a plate-sized step", async () => {
    await renderSets([makeSet("work", { reps: 6, weight: 90 })], false, "barbell");
    const step = renderer.root.findAll(
      (n) => typeof n.type === "string" && n.props.testID === "weight-step-work",
    )[0];
    await act(() => step.props.onPress());
    expect(exercise.sets[0]).toMatchObject({ weight: 95, weightUnit: "kg" });
  });
  test("menu switches legacy pounds to kg without rewriting logged weights", async () => {
    settings = { displayUnit: "lbs" };
    canonicalWrites = true;
    suggestionFor = () => ({ reps: 6, weight: 198, weightUnit: "lbs" });
    profiles = [{ id: "kg-profile", name: "Broadway KG" }];
    await renderSets(
      [
        makeSet("logged", { reps: 6, weight: 176, weightUnit: "lbs" }),
        makeSet("empty", { weightUnit: "lbs" }),
      ],
      false,
      "barbell",
    );
    await act(() => setExerciseState({ ...exercise, profileId: "kg-profile" }));
    const menu = renderer.root.findAll(
      (n) => typeof n.type === "string" && n.props.testID === "exercise-menu",
    )[0];
    expect(input(0, "weight").props.value).toBe("176");
    expect(menu).toBeDefined();
    await act(() => menu.props.onPress());
    const kg = renderer.root.findAll(
      (n) => typeof n.type === "string" && n.props.testID === "weight-unit-kg",
    )[0];
    expect(kg).toBeDefined();
    await act(() => kg.props.onPress());
    expect(renderer.root.findByProps({ children: "Default (lbs)" })).toBeDefined();
    expect(exercise.sets[0]).toMatchObject({ weight: 176, weightUnit: "lbs" });
    expect(input(0, "weight").props.value).toBe("79.83");
    expect(input(1, "weight").props.placeholder).toBe("89.8");
    await enter(1, "weight", "90");
    expect(exercise.sets[1]).toMatchObject({ weight: 90, weightUnit: "kg" });
    await act(() => setExerciseState({ ...exercise, profileId: "other-profile" }));
    expect(input(0, "weight").props.value).toBe("176");
    await act(() => setExerciseState({ ...exercise, profileId: "kg-profile" }));
    expect(input(1, "weight").props.value).toBe("90");
  });
});

describe("profile names", () => {
  async function renderProfiled(exerciseName: string) {
    function Harness() {
      const [state, setState] = useState<StoredWorkoutExercise>({
        exerciseId: "press",
        exerciseName,
        profileId: "black",
        sets: [makeSet("1")],
      });
      exercise = state;
      setExerciseState = setState;
      return <ExerciseSlide exercise={state} />;
    }
    await act(() => {
      renderer = create(<Harness />);
    });
  }
  const texts = () =>
    renderer.root.findAllByType("Text" as never).map((t) => [t.props.children].flat().join(""));

  test("switching profiles selects independent cues and save targets, including no profile", async () => {
    baseNotes.set("press", "Base cue");
    profiles = [
      { id: "black", name: "Fraser", note: "Seat 4" },
      { id: "blue", name: "Broadway", note: null },
    ];
    await renderProfiled("Press (Fraser)");
    for (const [profileId, cue] of [
      ["black", "Seat 4"],
      ["blue", ""],
      [undefined, "Base cue"],
    ] as const) {
      await act(() => setExerciseState({ ...exercise, profileId, exerciseName: "Press" }));
      expect(texts()).toContain(cue || "Add a note");
      const open = renderer.root.findByProps({
        name: cue ? "document-text" : "document-text-outline",
      }).parent!;
      await act(() => open.props.onPress());
      const field = renderer.root.findByProps({ maxLength: 1000 });
      expect(field.props.value).toBe(cue);
      await act(() => field.props.onChangeText("New cue"));
      await act(() => renderer.root.findByProps({ children: "Save" }).parent!.props.onPress());
      expect(saveNote.mock.calls.at(-1)?.[0]).toEqual({
        exerciseId: "press",
        profileId,
        note: "New cue",
      });
    }
  });

  test("heals a title that saved the picker hint, and the stored name with it", async () => {
    profiles = [{ id: "black", name: "Black machine broadway" }];
    await renderProfiled("Machine Shoulder Press (Black machine broadway (last used here))");
    expect(texts()).toContain("Machine Shoulder Press (Black machine broadway)");
    expect(texts().some((t) => t.includes("last used here"))).toBe(false);
    expect(exercise.exerciseName).toBe("Machine Shoulder Press (Black machine broadway)");
  });

  test("the picker shows the hint as a note and selects the clean name", async () => {
    profiles = [{ id: "black", name: "Black machine broadway" }];
    await renderProfiled("Machine Shoulder Press (Black machine broadway)");
    const menu = renderer.root.findByProps({ name: "ellipsis-horizontal-circle" }).parent!;
    await act(() => menu.props.onPress());
    expect(texts()).toContain("Profile for Machine Shoulder Press");
    const list = renderer.root.findByType("FlatList" as never);
    let row!: ReactTestRenderer;
    await act(() => {
      row = create(list.props.renderItem({ item: list.props.data[1] }));
    });
    const rowTexts = row.root
      .findAllByType("Text" as never)
      .map((t) => [t.props.children].flat().join(""));
    expect(rowTexts).toEqual(["Black machine broadway", "Last used at this gym"]);
    await act(() => row.root.findAllByType("Pressable" as never)[0].props.onPress());
    expect(exercise.exerciseName).toBe("Machine Shoulder Press (Black machine broadway)");
  });

  test("a renamed profile renames the title", async () => {
    profiles = [{ id: "black", name: "Hammer Strength" }];
    await renderProfiled("Machine Shoulder Press (Black machine broadway)");
    expect(exercise.exerciseName).toBe("Machine Shoulder Press (Hammer Strength)");
  });
});

function acceptButton(row: number) {
  return renderer.root.findAll(
    (node) => node.props.testID === "accept-suggestion" && typeof node.type === "string",
  )[row];
}

describe("accept suggestion", () => {
  test("unilateral is one reps/weight row and one tap fills both sides the same", async () => {
    mode = "live";
    settings = { autoAddSet: true };
    await renderSets(
      [
        makeSet("R", { side: "R", layout: "combined" }),
        makeSet("L", { side: "L", layout: "combined" }),
      ],
      true,
      "Barbell",
    );
    const inputs = renderer.root.findAllByType(TextInput);
    expect(inputs.map((i) => i.props.placeholder)).toEqual(["6", "220"]);
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets.find((s) => s.id === "R")).toMatchObject({ reps: 6, weight: 220 });
    expect(exercise.sets.find((s) => s.id === "L")).toMatchObject({ reps: 6, weight: 220 });
    // Typing also writes both sides.
    await act(() => renderer.root.findAllByType(TextInput)[1].props.onChangeText("225"));
    expect(exercise.sets.filter((s) => s.id === "R" || s.id === "L").map((s) => s.weight)).toEqual([
      225, 225,
    ]);
  });

  test("tapping a set number cycles that row bilateral, unilateral, split", async () => {
    rowModeCalls.length = 0;
    await renderSets(
      [
        makeSet("b", { reps: 8, weight: 60 }),
        makeSet("R", { side: "R", layout: "combined", reps: 8, weight: 20 }),
        makeSet("L", { side: "L", layout: "combined", reps: 8, weight: 20 }),
        makeSet("R2", { side: "R", reps: 8 }),
        makeSet("L2", { side: "L" }),
      ],
      true,
    );
    const cells = renderer.root.findAll(
      (n) => n.props.testID === "set-mode" && typeof n.type === "string",
    );
    expect(cells.map((c) => c.props.accessibilityLabel)).toEqual([
      "Set 1, Bilateral. Tap for Unilateral",
      "Set 2, Unilateral. Tap for Split",
      "Set 3, Split. Tap for Bilateral",
    ]);
    for (const cell of cells) await act(() => cell.props.onPress());
    expect(rowModeCalls).toEqual([
      [0, "unilateral"],
      [1, "split"],
      [2, "bilateral"],
    ]);
  });

  describe("ghost sets", () => {
    const host = (id: string) =>
      renderer.root.findAll((n) => n.props.testID === id && typeof n.type === "string");
    const set = (id: string) => exercise.sets.find((s) => s.id === id)!;
    const pick = (s: StoredSet) => [s.reps, s.weight];
    // The right-hand check on the first ghost row fills it; the set number does not.
    const fillGhost = () =>
      host("ghost-row")[0].findAll(
        (n) => n.props.testID === "accept-suggestion" && typeof n.type === "string",
      )[0];

    test("ghost number cycles the mode and long-press marks a warmup; only the check fills", async () => {
      rowModeCalls.length = 0;
      await renderSets([makeSet("a", { reps: 5, weight: 100 }), makeSet("g")]);
      expect(host("ghost-row")).toHaveLength(1);
      expect(host("make-real")).toHaveLength(0);
      const numbers = host("set-mode");
      expect(numbers).toHaveLength(2);
      await act(() => numbers[1].props.onPress());
      expect(rowModeCalls).toEqual([[1, "unilateral"]]);
      expect(pick(set("g"))).toEqual([undefined, undefined]);
      // Below a logged working set a ghost can't be marked warmup.
      expect(numbers[1].props.onLongPress).toBeUndefined();
      await act(() => renderer.unmount());

      // The first row can: long-press marks it, still empty.
      await renderSets([makeSet("g")]);
      await act(() => host("set-mode")[0].props.onLongPress());
      expect(set("g").warmup).toBe(true);
      expect(pick(set("g"))).toEqual([undefined, undefined]);
      await act(() => renderer.unmount());

      await renderSets([makeSet("a", { reps: 5, weight: 100 }), makeSet("g")]);
      await act(() => fillGhost().props.onPress());
      expect(pick(set("g"))).toEqual([6, 220]);
      expect(host("ghost-row")).toHaveLength(0);
    });

    test("a unilateral ghost fills both sides the same; a split ghost fills each side", async () => {
      await renderSets(
        [
          makeSet("uR", { side: "R", layout: "combined" }),
          makeSet("uL", { side: "L", layout: "combined" }),
        ],
        true,
      );
      await act(() => fillGhost().props.onPress());
      expect([pick(set("uR")), pick(set("uL"))]).toEqual([
        [6, 220],
        [6, 220],
      ]);
      await act(() => renderer.unmount());

      await renderSets([makeSet("sR", { side: "R" }), makeSet("sL", { side: "L" })], true);
      // A split row has a check per side.
      const checks = host("ghost-row").map(
        (r) =>
          r.findAll((n) => n.props.testID === "accept-suggestion" && typeof n.type === "string")[0],
      );
      for (const c of checks) await act(() => c.props.onPress());
      expect([pick(set("sR")), pick(set("sL"))]).toEqual([
        [6, 220],
        [5, 100],
      ]);
    });

    test("without history a ghost copies the last filled set", async () => {
      suggestionFor = () => ({ reps: null, weight: null, weightUnit: null });
      await renderSets([makeSet("a", { reps: 7, weight: 80 }), makeSet("g")]);
      await act(() => fillGhost().props.onPress());
      expect(pick(set("g"))).toEqual([7, 80]);
    });

    test("a copied set converts units; with nothing to copy, the tap writes nothing", async () => {
      suggestionFor = () => ({ reps: null, weight: null, weightUnit: null });
      await renderSets([
        makeSet("a", { reps: 5, weight: 100, weightUnit: "kg" }),
        makeSet("g", { weightUnit: "lbs" }),
      ]);
      await act(() => fillGhost().props.onPress());
      expect(set("g").reps).toBe(5);
      expect(set("g").weight).toBeCloseTo(220.5, 0);
      await act(() => renderer.unmount());

      await renderSets([makeSet("only")]);
      // Nothing to fill from: it focuses reps instead of inventing numbers.
      await act(() => fillGhost().props.onPress());
      expect(pick(set("only"))).toEqual([undefined, undefined]);
    });

    test("a unilateral ghost with only left-side history fills both sides from it", async () => {
      suggestionFor = (_n, side) =>
        side === "L" ? LEFT_HISTORY : { reps: null, weight: null, weightUnit: null };
      await renderSets(
        [
          makeSet("uR", { side: "R", layout: "combined" }),
          makeSet("uL", { side: "L", layout: "combined" }),
        ],
        true,
      );
      await act(() => fillGhost().props.onPress());
      expect([pick(set("uR")), pick(set("uL"))]).toEqual([
        [5, 100],
        [5, 100],
      ]);
    });

    test.each([
      ["bilateral", [makeSet("g")], "g", ["g"]],
      [
        "unilateral",
        [
          makeSet("R", { side: "R", layout: "combined" }),
          makeSet("L", { side: "L", layout: "combined" }),
        ],
        "R",
        ["R", "L"],
      ],
      ["split", [makeSet("R", { side: "R" }), makeSet("L", { side: "L" })], "R", ["R"]],
    ] as const)(
      "typing into a %s ghost's weight makes it real with exactly what was typed",
      async (_mode, sets, _first, written) => {
        await renderSets([...sets], true);
        const field = input(0, "weight");
        // The suggestion is only a placeholder: the field starts empty, so the first
        // keystroke lands in it rather than appending to the grey number.
        expect(field.props.value).toBe("");
        expect(field.props.placeholder).toBe("220");
        await act(() => field.props.onFocus?.({}));
        await enter(0, "weight", "1");
        await enter(0, "weight", "15");
        await enter(0, "weight", "150");
        expect(input(0, "weight").props.value).toBe("150");
        for (const id of written) expect(set(id).weight).toBe(150);
        expect(host("ghost-row").length).toBeLessThan(sets.length);
      },
    );
  });

  describe("typing a multi-digit value into a ghost keeps the field", () => {
    const rowOf = (field: { parent: any }) => {
      let n = field.parent;
      while (n && !(typeof n.type === "string" && /^(ghost|set)-row$/.test(n.props.testID ?? "")))
        n = n.parent;
      return n;
    };
    test.each([
      ["bilateral", [makeSet("B")]],
      [
        "unilateral",
        [
          makeSet("R", { side: "R", layout: "combined" }),
          makeSet("L", { side: "L", layout: "combined" }),
        ],
      ],
      ["split", [makeSet("R", { side: "R" }), makeSet("L", { side: "L" })]],
    ] as const)("%s: 25 reps and 135 weight, key by key", async (_mode, sets) => {
      await renderSets([...sets], true);
      const reps = input(0, "reps");
      const ghostRow = rowOf(reps);
      expect(ghostRow.props.testID).toBe("ghost-row");
      await act(() => reps.props.onFocus?.({}));
      for (const text of ["2", "25"]) await enter(0, "reps", text);
      for (const text of ["1", "13", "135"]) await enter(0, "weight", text);
      expect(input(0, "reps").props.value).toBe("25");
      expect(input(0, "weight").props.value).toBe("135");
      expect(exercise.sets[0]).toMatchObject({ reps: 25, weight: 135 });
      // Same host field, and its row never becomes flattenable: on device a flattened
      // parent re-parents the native input and the keyboard closes after one digit.
      expect(input(0, "reps")).toBe(reps);
      const realRow = rowOf(input(0, "reps"));
      expect(realRow.props.testID).toBe("set-row");
      for (const row of [ghostRow, realRow]) {
        expect(row.props.collapsable).toBe(false);
        expect(row.props.style?.opacity).toBeDefined();
      }
      expect(Object.keys(input(0, "reps").props.style)).toEqual(Object.keys(reps.props.style));
    });
  });

  test("a mixed exercise shows a bilateral row then a one-row L/R set", async () => {
    await renderSets(
      [
        makeSet("b"),
        makeSet("R", { side: "R", layout: "combined" }),
        makeSet("L", { side: "L", layout: "combined" }),
      ],
      true,
    );
    // 2 inputs per row: unilateral is a single reps/weight row; one check each.
    expect(renderer.root.findAllByType(TextInput)).toHaveLength(4);
    expect(
      renderer.root.findAll(
        (n) => n.props.testID === "accept-suggestion" && typeof n.type === "string",
      ),
    ).toHaveLength(2);
  });

  test("rings the usual last set, green once it is filled", async () => {
    target = 2;
    await renderSets([makeSet("1"), makeSet("2"), makeSet("3")]);
    const rings = () =>
      renderer.root.findAll((n) => n.props.testID === "target-set" && typeof n.type === "string");
    expect(rings()).toHaveLength(1);
    expect(rings()[0].props.accessibilityLabel).toBe("Set 2, your usual last set");
    await act(() => acceptButton(1).props.onPress());
    expect(rings()[0].props.accessibilityLabel).toBe("Set 2, your usual last set, done");
  });

  test("shows no ring without history", async () => {
    await renderSets([makeSet("1")]);
    expect(renderer.root.findAll((n) => n.props.testID === "target-set")).toHaveLength(0);
  });

  test("rings only the right row of a unilateral target pair", async () => {
    target = 1;
    await renderSets([makeSet("R", { side: "R" }), makeSet("L", { side: "L" })], true);
    expect(
      renderer.root.findAll((n) => n.props.testID === "target-set" && typeof n.type === "string"),
    ).toHaveLength(1);
  });

  test("a unilateral target turns green only when both sides are in", async () => {
    target = 1;
    await renderSets([makeSet("R", { side: "R" }), makeSet("L", { side: "L" })], true);
    const ring = () =>
      renderer.root.findAll(
        (n) => n.props.testID === "target-set" && typeof n.type === "string",
      )[0];
    await act(() => acceptButton(0).props.onPress());
    expect(ring().props.accessibilityLabel).toBe("Set 1, your usual last set");
    await act(() => acceptButton(1).props.onPress());
    expect(ring().props.accessibilityLabel).toBe("Set 1, your usual last set, done");
  });

  test("a reps-only bodyweight target counts as done", async () => {
    target = 1;
    await renderSets([makeSet("1", { reps: 12 })], false, "Bodyweight");
    expect(
      renderer.root.findAll((n) => n.props.testID === "target-set" && typeof n.type === "string")[0]
        .props.accessibilityLabel,
    ).toBe("Set 1, your usual last set, done");
  });

  test("fills the suggested reps and weight into an empty set", async () => {
    await renderSets([makeSet("1")]);
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets[0]).toMatchObject({ reps: 6, weight: 220 });
    expect(input(0, "reps").props.value).toBe("6");
    expect(input(0, "weight").props.value).toBe("220");
    expect(acceptButton(0).props.disabled).toBe(true);
  });

  test("keeps typed reps and fills only the empty weight", async () => {
    await renderSets([makeSet("1", { reps: 8 })]);
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets[0]).toMatchObject({ reps: 8, weight: 220 });
  });

  test("keeps a typed weight and fills only the empty reps", async () => {
    await renderSets([makeSet("1", { weight: 180 })]);
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets[0]).toMatchObject({ reps: 6, weight: 180 });
  });

  test("accepts each unilateral side with its own history", async () => {
    await renderSets([makeSet("R", { side: "R" }), makeSet("L", { side: "L" })], true);
    await act(() => acceptButton(1).props.onPress());
    expect(exercise.sets[0].reps).toBeUndefined();
    expect(exercise.sets[1]).toMatchObject({ reps: 5, weight: 100 });
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets[0]).toMatchObject({ reps: 6, weight: 220 });
  });

  test("converts history logged in another unit into the set's unit", async () => {
    suggestionFor = () => ({ reps: 5, weight: 220, weightUnit: "lbs" });
    await renderSets([makeSet("1")]);
    expect(input(0, "weight").props.placeholder).toBe("99.8");
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets[0]).toMatchObject({ reps: 5, weight: 99.8, weightUnit: "kg" });
  });

  test("accepts reps-only bodyweight history as no added weight", async () => {
    suggestionFor = () => ({ reps: 12, weight: null, weightUnit: "kg" });
    await renderSets([makeSet("1")], false, "Bodyweight");
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets[0]).toMatchObject({ reps: 12, weight: 0 });
  });

  test("cannot accept made-up defaults when there is no history", async () => {
    suggestionFor = () => ({ reps: null, weight: null, weightUnit: null });
    await renderSets([makeSet("1")]);
    expect(input(0, "reps").props.placeholder).toBe("10");
    expect(acceptButton(0).props.disabled).toBe(true);
  });

  test("shows the accepted value over a cleared draft in the focused field", async () => {
    await renderSets([makeSet("1")]);
    await enter(0, "reps", "8");
    await enter(0, "reps", "");
    await act(() => acceptButton(0).props.onPress());
    expect(input(0, "reps").props.value).toBe("6");
  });

  test("adds the next unilateral pair during a live workout when auto-add is on", async () => {
    mode = "live";
    settings = { autoAddSet: true };
    await renderSets([makeSet("R", { side: "R" }), makeSet("L", { side: "L" })], true);
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets).toHaveLength(4);
    expect(exercise.sets[0]).toMatchObject({ reps: 6, weight: 220 });
  });

  test("adds the next set during a live workout when auto-add is on", async () => {
    mode = "live";
    settings = { autoAddSet: true };
    await renderSets([makeSet("1")]);
    await act(() => acceptButton(0).props.onPress());
    expect(exercise.sets).toHaveLength(2);
    expect(exercise.sets[0]).toMatchObject({ reps: 6, weight: 220 });
    expect(acceptButton(1).props.disabled).toBe(false);
  });
});

describe("Dec 10 pending warmup labels", () => {
  test("an explicit working flag overrides a pending warmup suggestion", async () => {
    warmupCount = 1;
    previous = [
      makeSet("pw", { reps: 6, weight: 25, warmup: true }),
      makeSet("p1", { reps: 6, weight: 45 }),
    ];
    await renderSets([makeSet("first", { warmup: false }), makeSet("second")]);
    expect(
      renderer.root.findAll((n) => n.props.testID === "warmup-set" && typeof n.type === "string"),
    ).toHaveLength(0);
  });

  test("a suggested warmup has its own label before acceptance and keeps the ring stable", async () => {
    const { getPreviousSetSuggestion } = await import("../../lib/previous-sets");
    previous = [
      makeSet("pw", { reps: 6, weight: 25, warmup: true }),
      makeSet("p1", { reps: 7, weight: 45 }),
      makeSet("p2", { reps: 5, weight: 45 }),
    ];
    warmupCount = 1;
    target = 2;
    suggestionFor = (n, side, warmup) =>
      getPreviousSetSuggestion({ exercise_default: previous }, "exercise", undefined, n, side, {
        warmup,
      });
    await renderSets([makeSet("warm"), makeSet("work-1"), makeSet("work-2")]);
    const warmLabels = () =>
      renderer.root
        .findAll((n) => n.props.testID === "warmup-set" && typeof n.type === "string")
        .map((n) => n.props.accessibilityLabel);
    const ringIds = () =>
      renderer.root
        .findAll((n) => typeof n.type !== "string" && n.props.set?.id && n.props.isTarget === true)
        .map((n) => n.props.set.id);
    expect(warmLabels()).toEqual(["w1, warmup set. Long-press for a working set"]);
    expect(ringIds()).toEqual(["work-2"]);
    expect([0, 1, 2].map((i) => input(i, "reps").props.placeholder)).toEqual(["6", "7", "5"]);
    await act(() => acceptButton(0).props.onPress());
    expect(warmLabels()).toEqual(["w1, warmup set. Long-press for a working set"]);
    expect(ringIds()).toEqual(["work-2"]);
    expect([1, 2].map((i) => input(i, "reps").props.placeholder)).toEqual(["7", "5"]);
  });
});

describe("automatic warmup and trailing ghosts", () => {
  test("multiple reclassifications add just one next row when no ghost exists", async () => {
    mode = "live";
    previous = [makeSet("previous", { reps: 6, weight: 100 })];
    await renderSets(
      [
        makeSet("first", { reps: 6, weight: 90 }),
        makeSet("second", { reps: 6, weight: 95 }),
        makeSet("third", { weight: 150 }),
      ],
      false,
      "machine",
    );
    await enter(2, "reps", "6");
    const host = (id: string) =>
      renderer.root.findAll((n) => typeof n.type === "string" && n.props.testID === id);
    expect(host("warmup-set")).toHaveLength(2);
    expect(host("ghost-row")).toHaveLength(1);
    expect(exercise.sets).toHaveLength(4);
  });

  test.each([false, true])(
    "typing a heavier set leaves one ghost (unilateral=%s)",
    async (unilateral) => {
      mode = "live";
      settings = { autoAddSet: true };
      previous = [
        makeSet("previous", {
          reps: 6,
          weight: 100,
          ...(unilateral ? { side: "R" as const } : {}),
        }),
      ];
      const initial = unilateral
        ? [
            makeSet("R", { side: "R", layout: "combined", reps: 6, weight: 80 }),
            makeSet("L", { side: "L", layout: "combined", reps: 6, weight: 80 }),
            makeSet("Rg", { side: "R", layout: "combined" }),
            makeSet("Lg", { side: "L", layout: "combined" }),
          ]
        : [makeSet("first", { reps: 6, weight: 80 }), makeSet("ghost")];
      await renderSets(initial, unilateral, "machine");
      await enter(1, "weight", "100");
      await enter(1, "reps", "6");
      const host = (id: string) =>
        renderer.root.findAll((n) => typeof n.type === "string" && n.props.testID === id);
      expect(host("warmup-set")).toHaveLength(1);
      expect(host("set-row")).toHaveLength(2);
      expect(host("ghost-row")).toHaveLength(1);
    },
  );
});

describe("warmup sets", () => {
  const labels = () =>
    renderer.root
      .findAll((n) => n.props.testID === "warmup-set" && typeof n.type === "string")
      .map((n) => n.props.accessibilityLabel.split(",")[0]);
  const host = (id: string) =>
    renderer.root.findAll((n) => n.props.testID === id && typeof n.type === "string");

  test("sets below ~80% of last session are w1, w2; working sets number from 1 with the ring", async () => {
    previous = [makeSet("p", { reps: 6, weight: 145, weightUnit: "kg" })];
    target = 1;
    await renderSets([
      makeSet("a", { reps: 10, weight: 45 }),
      makeSet("b", { reps: 6, weight: 90 }),
      makeSet("c", { reps: 6, weight: 135 }),
      makeSet("d"),
    ]);
    expect(labels()).toEqual(["w1", "w2"]);
    expect(host("warmup-header")).toHaveLength(1);
    expect(host("working-header")).toHaveLength(1);
    // The usual-last-set ring sits on working set 1 (135), not on the first row.
    expect(host("target-set")).toHaveLength(1);
  });

  test("long-press flips a warmup to working; first-ever sessions are never auto-warmup", async () => {
    previous = [makeSet("p", { reps: 6, weight: 145 })];
    await renderSets([makeSet("a", { reps: 10, weight: 45 }), makeSet("b")]);
    const [w1] = host("warmup-set");
    await act(() => w1.props.onLongPress());
    expect(exercise.sets[0].warmup).toBe(false);
    expect(labels()).toEqual([]);
    await act(() => renderer.unmount());
    previous = [];
    await renderSets([makeSet("a", { reps: 10, weight: 45 })]);
    expect(labels()).toEqual([]);
  });

  // Preallocated rows remain available; reclassifying a warmup must not add
  // another ghost on top of them (Alex, Dec 14).
  test("ticking an automatic warmup reuses the planned empty working rows", async () => {
    mode = "live";
    settings = { autoAddSet: true, autoRemoveEmptySet: true };
    previous = [
      makeSet("pw", { reps: 6, weight: 25, side: "R", layout: "combined", warmup: true }),
      makeSet("p1", { reps: 6, weight: 45, side: "R", layout: "combined" }),
      makeSet("p2", { reps: 6, weight: 45, side: "R", layout: "combined" }),
    ];
    // Last time: one 25 warmup, so the first row suggests it (as on his phone).
    warmupCount = 1;
    suggestionFor = (_n, _side, warmup) => ({
      reps: 6,
      weight: warmup ? 25 : 45,
      weightUnit: "kg",
    });
    const pair = (n: number, values: Partial<StoredSet> = {}) => [
      makeSet(`R${n}`, { side: "R", layout: "combined", ...values }),
      makeSet(`L${n}`, { side: "L", layout: "combined", ...values }),
    ];
    await renderSets([...pair(1, { reps: 6 }), ...pair(2), ...pair(3)], true, "Machine");
    const rowCount = () => renderer.root.findAllByType(TextInput).length / 2;
    expect(rowCount()).toBe(3);
    expect(labels()).toEqual(["w1"]);

    await act(() => acceptButton(0).props.onPress());
    expect(labels()).toEqual(["w1"]);
    expect(rowCount() - labels().length).toBe(2);
    // The next tick is a real working set: no further rows.
    await act(() => acceptButton(1).props.onPress());
    expect(labels()).toEqual(["w1"]);
    expect(rowCount() - labels().length).toBe(2);
  });

  test("long-pressing a row into a warmup is his call and adds no row", async () => {
    mode = "live";
    previous = [makeSet("p", { reps: 6, weight: 145 })];
    await renderSets([makeSet("a", { reps: 6, weight: 140 }), makeSet("b")]);
    expect(labels()).toEqual([]);
    const number = renderer.root.findAll(
      (n) => typeof n.type === "string" && typeof n.props.onLongPress === "function",
    )[0];
    await act(() => number.props.onLongPress());
    expect(labels()).toEqual(["w1"]);
    expect(exercise.sets).toHaveLength(2);
  });
});

describe("set weight entry", () => {
  test.each([0, 1])("keeps a decimal point while typing in row %i", async (row) => {
    await renderSets([makeSet("1"), makeSet("2")]);
    await act(() => input(row, "weight").props.onFocus?.());
    await enter(row, "weight", "20");
    await enter(row, "weight", `${input(row, "weight").props.value}.`);
    expect(input(row, "weight").props.value).toBe("20.");
    await enter(row, "weight", `${input(row, "weight").props.value}5`);
    expect(input(row, "weight").props.value).toBe("20.5");
    expect(exercise.sets[row].weight).toBe(20.5);
  });

  test("copy fills the first empty working set from its displayed suggestion", async () => {
    canonicalWrites = true;
    suggestionFor = () => ({ reps: 8, weight: 176, weightUnit: "lbs" });
    await renderSets([makeSet("first", { weightUnit: "lbs" }), makeSet("second")]);
    const hintedWeight = input(0, "weight").props.placeholder;
    await act(() => renderer.root.findByProps({ name: "copy-outline" }).parent!.props.onPress());
    expect(exercise.sets).toHaveLength(2);
    expect(exercise.sets[0]).toMatchObject({ reps: 8, weight: 79.8, weightUnit: "kg" });
    expect(input(0, "weight").props.value).toBe(hintedWeight);
    expect(exercise.sets[1].reps).toBeUndefined();
    expect(exercise.sets[1].weight).toBeUndefined();
  });

  test("copy fills the first warmup rather than a later working set", async () => {
    warmupCount = 1;
    suggestionFor = (_number, _side, warmup) => ({
      reps: warmup ? 6 : 8,
      weight: warmup ? 20 : 80,
      weightUnit: "kg",
    });
    await renderSets([makeSet("warmup"), makeSet("work")]);
    await act(() => renderer.root.findByProps({ name: "copy-outline" }).parent!.props.onPress());
    expect(exercise.sets).toHaveLength(2);
    expect(exercise.sets[0]).toMatchObject({ reps: 6, weight: 20 });
    expect(exercise.sets[1].weight).toBeUndefined();
  });

  test("copy does not invent a first set when no suggestion exists", async () => {
    suggestionFor = () => ({ reps: null, weight: null, weightUnit: null });
    await renderSets([makeSet("first"), makeSet("second")]);
    const before = exercise.sets;
    await act(() => renderer.root.findByProps({ name: "copy-outline" }).parent!.props.onPress());
    expect(exercise.sets).toEqual(before);
  });

  test("one entered field keeps the existing copy-to-last-row behavior", async () => {
    await renderSets([makeSet("first", { reps: 9 }), makeSet("second")]);
    await act(() => renderer.root.findByProps({ name: "copy-outline" }).parent!.props.onPress());
    expect(exercise.sets).toHaveLength(2);
    expect(exercise.sets[0]).toMatchObject({ reps: 9 });
    expect(exercise.sets[0].weight).toBeUndefined();
    expect(exercise.sets[1].reps).toBe(9);
  });

  test("copy fills a trailing empty row from the last filled set", async () => {
    await renderSets([
      makeSet("1", { reps: 6, weight: 100 }),
      makeSet("2", { reps: 6, weight: 150 }),
      makeSet("3"),
    ]);
    const copyIcon = renderer.root.findByProps({ name: "copy-outline" });
    await act(() => copyIcon.parent!.props.onPress());
    expect(exercise.sets).toHaveLength(3);
    expect(exercise.sets[2]).toMatchObject({ reps: 6, weight: 150 });
  });

  test("copy keeps each side of a split set", async () => {
    await renderSets(
      [
        makeSet("R1", { side: "R", reps: 8, weight: 20 }),
        makeSet("L1", { side: "L", reps: 7, weight: 18 }),
        makeSet("R2", { side: "R" }),
        makeSet("L2", { side: "L" }),
      ],
      true,
    );
    const copyIcon = renderer.root.findByProps({ name: "copy-outline" });
    await act(() => copyIcon.parent!.props.onPress());
    expect(exercise.sets.find((s) => s.id === "R2")).toMatchObject({ reps: 8, weight: 20 });
    expect(exercise.sets.find((s) => s.id === "L2")).toMatchObject({ reps: 7, weight: 18 });
  });

  test("copy appends when the last row is filled (decimals)", async () => {
    await renderSets([makeSet("1", { reps: 10, weight: 20 })]);
    const copyIcon = renderer.root.findByProps({ name: "copy-outline" });
    await act(() => copyIcon.parent!.props.onPress());
    await act(() => input(1, "weight").props.onFocus?.());
    await enter(1, "weight", "20.");
    expect(input(1, "weight").props.value).toBe("20.");
    await enter(1, "weight", `${input(1, "weight").props.value}5`);
    expect(exercise.sets[1].weight).toBe(20.5);
    expect(exercise.sets[0].weight).toBe(20);
  });

  test("keeps leading and trailing decimal text until blur", async () => {
    await renderSets([makeSet("1")]);
    await act(() => input(0, "weight").props.onFocus?.());
    await enter(0, "weight", ".");
    expect(input(0, "weight").props.value).toBe(".");
    expect(exercise.sets[0].weight).toBeUndefined();
    await enter(0, "weight", ".50");
    expect(input(0, "weight").props.value).toBe(".50");
    expect(exercise.sets[0].weight).toBe(0.5);
    await act(() => input(0, "weight").props.onBlur());
    expect(input(0, "weight").props.value).toBe("0.5");
  });

  test("accepts the decimal separator used by comma keyboards", async () => {
    await renderSets([makeSet("1")]);
    await enter(0, "weight", "20,");
    expect(input(0, "weight").props.value).toBe("20,");
    await enter(0, "weight", "20,5");
    expect(exercise.sets[0].weight).toBe(20.5);
  });

  test("clears a value and rejects invalid numeric input", async () => {
    await renderSets([makeSet("1", { weight: 20 })]);
    for (const text of ["20..5", "NaN", "Infinity", "9".repeat(400)]) {
      await enter(0, "weight", text);
      expect(input(0, "weight").props.value).toBe("20");
      expect(exercise.sets[0].weight).toBe(20);
    }
    await enter(0, "weight", "");
    expect(input(0, "weight").props.value).toBe("");
    expect(exercise.sets[0].weight).toBeUndefined();
    await act(() => input(0, "weight").props.onBlur());
    expect(input(0, "weight").props.value).toBe("");
  });

  test("keeps drafts independent for unilateral rows", async () => {
    await renderSets([makeSet("R", { side: "R" }), makeSet("L", { side: "L" })], true);
    await enter(0, "weight", "20.");
    await enter(1, "weight", "22.5");
    expect(input(0, "weight").props.value).toBe("20.");
    expect(input(1, "weight").props.value).toBe("22.5");
    expect(exercise.sets.map((set) => set.weight)).toEqual([20, 22.5]);
  });

  test("shows external values after the field loses focus", async () => {
    await renderSets([makeSet("1", { weight: 20 })]);
    await enter(0, "weight", "20.");
    await act(() => input(0, "weight").props.onBlur());
    await act(() => updateExercise({ ...exercise, sets: [makeSet("1", { weight: 30 })] }));
    expect(input(0, "weight").props.value).toBe("30");
  });
});

describe("set rep entry", () => {
  test.each([0, 1])("accepts fractional reps and clearing in row %i", async (row) => {
    await renderSets([makeSet("1"), makeSet("2")]);
    await enter(row, "reps", "10.");
    expect(input(row, "reps").props.value).toBe("10.");
    await enter(row, "reps", `${input(row, "reps").props.value}5`);
    expect(exercise.sets[row].reps).toBe(10.5);
    await enter(row, "reps", "");
    expect(input(row, "reps").props.value).toBe("");
    expect(exercise.sets[row].reps).toBeUndefined();
  });

  test("rejects invalid reps without losing the previous value", async () => {
    await renderSets([makeSet("1")]);
    await enter(0, "reps", "10");
    expect(exercise.sets[0].reps).toBe(10);
    for (const text of ["10..5", "NaN", "Infinity"]) {
      await enter(0, "reps", text);
      expect(input(0, "reps").props.value).toBe("10");
      expect(exercise.sets[0].reps).toBe(10);
    }
  });
});

describe("progression arrows", () => {
  test("Alek's 262.5 x 5 after legacy 260 x 6 lbs shows same (not below) with canonical writes", async () => {
    settings = { displayUnit: "lbs" };
    canonicalWrites = true;
    suggestionFor = () => ({ reps: 6, weight: 260, weightUnit: "lbs" });
    await renderSets([makeSet("1", { weightUnit: "lbs" })]);
    await enter(0, "reps", "5");
    await enter(0, "weight", "262.5");
    const accept = renderer.root.findByProps({ testID: "accept-suggestion" });
    expect(accept.props.accessibilityLabel).toBe("Set 1 filled, same as last time");
  });

  test("Alek's 262.5 x 5 after canonical 260 x 6 lbs shows same (not below)", async () => {
    settings = { displayUnit: "lbs" };
    canonicalWrites = true;
    suggestionFor = () => ({ reps: 6, weight: 260 * 0.45359237, weightUnit: "kg" });
    await renderSets([makeSet("1", { weightUnit: "kg" })]);
    await enter(0, "reps", "5");
    await enter(0, "weight", "262.5");
    const accept = renderer.root.findByProps({ testID: "accept-suggestion" });
    expect(accept.props.accessibilityLabel).toBe("Set 1 filled, same as last time");
  });

  test("100 kg after legacy 220 lbs counts as same when viewing in kg", async () => {
    settings = { displayUnit: "kg" };
    canonicalWrites = true;
    suggestionFor = () => ({ reps: 5, weight: 220, weightUnit: "lbs" });
    await renderSets([makeSet("1", { weightUnit: "kg" })]);
    await enter(0, "reps", "5");
    await enter(0, "weight", "100");
    const accept = renderer.root.findByProps({ testID: "accept-suggestion" });
    expect(accept.props.accessibilityLabel).toBe("Set 1 filled, same as last time");
  });

  test("accepting a converted 70 kg suggestion in lbs mode shows same (not below)", async () => {
    settings = { displayUnit: "lbs" };
    canonicalWrites = true;
    suggestionFor = () => ({ reps: 6, weight: 70, weightUnit: "kg" });
    await renderSets([makeSet("1", { weightUnit: "kg" })]);
    const accept = renderer.root.findByProps({ testID: "accept-suggestion" });
    await act(() => accept.props.onPress());
    expect(
      renderer.root.findByProps({ testID: "accept-suggestion" }).props.accessibilityLabel,
    ).toBe("Set 1 filled, same as last time");
  });
});
