import { expect, mock, test } from "bun:test";
import { act, cloneElement } from "react";
import { create } from "react-test-renderer";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View",
  Text: "Text",
  Modal: "Modal",
  Pressable: "Pressable",
  TextInput: "TextInput",
  Alert: { alert: () => {} },
  FlatList: ({ data, renderItem }: any) =>
    data.map((item: any) => cloneElement(renderItem({ item }), { key: item.id })),
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "ios" },
  ActivityIndicator: "ActivityIndicator",
}));
mock.module("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
mock.module("../../hooks/useThemeColors", () => ({ useThemeColors: () => ({}) }));
mock.module("../../services/geolocation", () => ({
  requestAndGetPosition: async () => ({ latitude: 49, longitude: -123 }),
}));
const { default: GymManagerModal } = await import("./GymManagerModal");
test("existing gym can save its current location without recreating it", async () => {
  const updates: unknown[][] = [];
  let renderer!: ReturnType<typeof create>;
  const gym = { id: "gym", name: "Gym", latitude: null, longitude: null, createdAt: "" };
  await act(() => {
    renderer = create(
      <GymManagerModal
        visible
        onDismiss={() => {}}
        gyms={[gym]}
        onAddGym={async () => gym}
        onUpdateGym={async (...args) => {
          updates.push(args);
        }}
        onDeleteGym={async () => {}}
      />,
    );
  });
  const pressIcon = async (name: string) => {
    await act(() =>
      renderer.root
        .findAllByType("Ionicons" as never)
        .find((node) => node.props.name === name)!
        .parent!.props.onPress(),
    );
  };
  await pressIcon("pencil");
  const buttons = renderer.root.findAllByType("Pressable" as never);
  const location = buttons.filter((button) =>
    button
      .findAllByType("Text" as never)
      .some((text) => /Use current location/i.test(String(text.props.children))),
  );
  expect(location).toHaveLength(2);
  await act(() => location[1].props.onPress());
  await pressIcon("checkmark-circle");
  expect(updates).toEqual([["gym", "Gym", { latitude: 49, longitude: -123 }]]);
  await act(() => renderer.unmount());
});
