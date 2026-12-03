import { ActivityIndicator, Pressable, FlatList, Text, View } from "react-native";
import { useFriendWorkoutDetails } from "../../hooks/useFriendWorkoutDetails";
import { toRows, rowMode, rowSets } from "../../lib/set-rows";
import { formatTimedSet } from "../../lib/timed";
import type { StoredSet } from "../../services/storage";

const labels = { bilateral: "Bi", unilateral: "Uni", split: "Split" };
function result(set: StoredSet) {
  if (set.durationSeconds != null) return formatTimedSet(set);
  return `${set.reps} × ${set.weight} ${set.weightUnit}`;
}

export default function FriendWorkoutDetails({ workoutId }: { workoutId: string }) {
  const { data, isFetching, isError, refetch } = useFriendWorkoutDetails(workoutId);
  // Do not render cached details while permission is being rechecked, or after denial.
  if (isFetching) return <ActivityIndicator accessibilityLabel="Loading workout details" />;
  if (isError || !data)
    return (
      <View className="p-4">
        <Text className="text-base dark:text-zinc-100">
          Workout details are unavailable. They may now be private.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => refetch()} className="py-3">
          <Text className="text-ember-500">Try again</Text>
        </Pressable>
      </View>
    );
  return (
    <FlatList
      data={data.exercises}
      keyExtractor={exerciseKey}
      renderItem={renderExercise}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      ListHeaderComponent={
        <Text className="mb-4 text-2xl font-bold dark:text-zinc-100">{data.name || "Workout"}</Text>
      }
      ListEmptyComponent={<Text className="dark:text-zinc-100">No sets recorded.</Text>}
    />
  );
}

type Exercise = NonNullable<
  ReturnType<typeof useFriendWorkoutDetails>["data"]
>["exercises"][number];
const exerciseKey = (exercise: Exercise) => exercise.id;
function renderExercise({ item: exercise }: { item: Exercise }) {
  return (
    <View key={exercise.id} className="mb-5">
      <Text className="mb-2 text-lg font-semibold dark:text-zinc-100">{exercise.name}</Text>
      {toRows(exercise.sets).map((row) => (
        <View key={rowSets(row)[0].id} className="mb-2 rounded-xl bg-zinc-100 p-3 dark:bg-zinc-800">
          <Text className="text-sm text-zinc-500 dark:text-zinc-400">{labels[rowMode(row)]}</Text>
          {rowSets(row).map((set) => (
            <Text key={set.id} className="text-base dark:text-zinc-100">
              {`${set.warmup ? "Warmup" : "Working"}${set.side ? ` · ${set.side}` : ""} · ${result(set)}`}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}
