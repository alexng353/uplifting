import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
  ScrollView,
} from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import { useThemeColors } from "../../hooks/useThemeColors";
import { useWorkoutActions } from "../../hooks/useWorkoutActions";
import { lightTap, pickUpTap, selectionTick } from "../../lib/haptics";
import { isRowEmpty, toRows } from "../../lib/set-rows";
import { moveItem, slotFor } from "../../lib/reorder";
import type { StoredWorkoutExercise } from "../../services/storage";

// Every row is the same height, so a row's slot is just its top / ROW_HEIGHT.
const ROW_HEIGHT = 72;
const ROW_GAP = 8;
const SPRING = { damping: 24, stiffness: 300, mass: 0.6 };

interface ReorderModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * One draggable exercise. The grab handle picks it up; while held it follows the finger
 * and the others spring out of its way. VoiceOver gets Move up / Move down actions.
 */
function DraggableRow({
  exercise,
  order,
  activeId,
  dragTop,
  onPickUp,
  onDrop,
  onMove,
  index,
  count,
  scrollRef,
}: {
  exercise: StoredWorkoutExercise;
  order: SharedValue<string[]>;
  activeId: SharedValue<string | null>;
  dragTop: SharedValue<number>;
  onPickUp: () => void;
  onDrop: (order: string[]) => void;
  onMove: (from: number, to: number) => void;
  index: number;
  count: number;
  scrollRef: React.RefObject<any>;
}) {
  const colors = useThemeColors();
  const id = exercise.exerciseId;
  const startTop = useSharedValue(0);

  // One row at a time: a second finger on another handle is ignored until the first drops.
  // The Pan blocks the list's scroll, so the row moves from the first frame.
  const pan = Gesture.Pan()
    .minDistance(0)
    .blocksExternalGesture(scrollRef)
    .onStart(() => {
      if (activeId.value != null) return;
      activeId.value = id;
      startTop.value = order.value.indexOf(id) * ROW_HEIGHT;
      dragTop.value = startTop.value;
      runOnJS(onPickUp)();
    })
    .onUpdate((e) => {
      if (activeId.value !== id) return;
      const last = (order.value.length - 1) * ROW_HEIGHT;
      dragTop.value = Math.min(last, Math.max(0, startTop.value + e.translationY));
      const from = order.value.indexOf(id);
      const to = slotFor(dragTop.value, ROW_HEIGHT, order.value.length);
      if (to !== from) {
        order.value = moveItem(order.value, from, to);
        runOnJS(selectionTick)();
      }
    })
    .onFinalize(() => {
      if (activeId.value !== id) return;
      activeId.value = null;
      runOnJS(onDrop)(order.value);
    });

  const style = useAnimatedStyle(() => {
    const active = activeId.value === id;
    const slotTop = order.value.indexOf(id) * ROW_HEIGHT;
    return {
      zIndex: active ? 10 : 0,
      transform: [
        { translateY: active ? dragTop.value : withSpring(slotTop, SPRING) },
        { scale: withSpring(active ? 1.03 : 1, SPRING) },
      ],
      shadowOpacity: withSpring(active ? 0.25 : 0, SPRING),
    };
  });

  const enteredRows = toRows(exercise.sets).filter((row) => !isRowEmpty(row));
  const bilateral = enteredRows.filter((row) => row.kind === "bilateral").length;
  const unilateral = enteredRows.length - bilateral;
  const setLabel = [
    ...(bilateral > 0 || unilateral === 0 ? [`${bilateral} set${bilateral === 1 ? "" : "s"}`] : []),
    ...(unilateral > 0 ? [`${unilateral} unilateral`] : []),
  ].join(" · ");
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: ROW_HEIGHT - ROW_GAP,
          shadowColor: "#000",
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
        },
        style,
      ]}
    >
      <View
        testID="reorder-row"
        accessible
        accessibilityLabel={`${exercise.exerciseName}, ${index + 1} of ${count}`}
        accessibilityHint="Swipe up or down to move"
        accessibilityActions={[
          ...(index > 0 ? [{ name: "moveUp", label: "Move up" }] : []),
          ...(index < count - 1 ? [{ name: "moveDown", label: "Move down" }] : []),
        ]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "moveUp") onMove(index, index - 1);
          if (e.nativeEvent.actionName === "moveDown") onMove(index, index + 1);
        }}
        className="h-full flex-row items-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 pl-3"
      >
        <View className="flex-1">
          <Text numberOfLines={1} className="text-base font-medium dark:text-zinc-100">
            {exercise.exerciseName}
          </Text>
          <Text className="text-sm text-zinc-400 dark:text-zinc-500">{setLabel}</Text>
        </View>
        <GestureDetector gesture={pan}>
          <View
            testID="reorder-handle"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="h-full items-center justify-center px-4"
          >
            <Ionicons name="reorder-three" size={26} color={colors.secondaryText} />
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}

export default function ReorderModal({ visible, onClose }: ReorderModalProps) {
  const { workout, reorderExercises } = useWorkoutActions();
  const exercises = workout?.exercises ?? [];
  const idsKey = exercises.map((e) => e.exerciseId).join("|");
  const ids = useCallback(() => (idsKey ? idsKey.split("|") : []), [idsKey]);

  const order = useSharedValue<string[]>(ids());
  const activeId = useSharedValue<string | null>(null);
  const dragTop = useSharedValue(0);
  const [dragging, setDragging] = useState(false);
  const scrollRef = useRef<any>(null);

  // The workout is the truth; follow it whenever nothing is being dragged.
  useEffect(() => {
    if (activeId.value == null) order.value = ids();
  }, [ids, order, activeId]);

  const handlePickUp = useCallback(() => {
    setDragging(true);
    pickUpTap();
  }, []);

  const handleDrop = useCallback(
    (next: string[]) => {
      setDragging(false);
      lightTap();
      // The reorder drops ids it isn't given; keep any exercise the drag didn't know about.
      const current = ids();
      const merged = [
        ...next.filter((id) => current.includes(id)),
        ...current.filter((id) => !next.includes(id)),
      ];
      if (merged.join("|") !== idsKey) reorderExercises(merged);
    },
    [ids, idsKey, reorderExercises],
  );

  const handleMove = useCallback(
    (from: number, to: number) => reorderExercises(moveItem(ids(), from, to)),
    [ids, reorderExercises],
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      // Holding a row must not pull the sheet down with it.
      allowSwipeDismissal={!dragging}
      // iOS still reports a refused swipe as a close request; ignore it mid-drag.
      onRequestClose={() => {
        if (!dragging) onClose();
      }}
    >
      {/* A Modal is its own native root, so gestures need their own root view here. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View className="flex-1 bg-white dark:bg-zinc-900">
          {/* Header */}
          <View className="flex-row items-center justify-between border-b border-zinc-200 dark:border-zinc-700 px-4 pb-3 pt-4">
            <Text className="text-lg font-bold dark:text-zinc-100">Reorder Exercises</Text>
            <Pressable
              onPress={onClose}
              className="rounded-lg bg-ember-500 px-4 py-2 active:bg-ember-600"
            >
              <Text className="font-semibold text-ember-ink">Done</Text>
            </Pressable>
          </View>

          {/* Exercise list */}
          <ScrollView ref={scrollRef} className="flex-1 px-4 pt-2" scrollEnabled={!dragging}>
            <View style={{ height: exercises.length * ROW_HEIGHT }}>
              {exercises.map((exercise, index) => (
                <DraggableRow
                  key={exercise.exerciseId}
                  exercise={exercise}
                  order={order}
                  activeId={activeId}
                  dragTop={dragTop}
                  onPickUp={handlePickUp}
                  onDrop={handleDrop}
                  onMove={handleMove}
                  index={index}
                  count={exercises.length}
                  scrollRef={scrollRef}
                />
              ))}
            </View>

            {exercises.length === 0 && (
              <Text className="py-8 text-center text-zinc-400 dark:text-zinc-500">
                No exercises to reorder
              </Text>
            )}
          </ScrollView>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
