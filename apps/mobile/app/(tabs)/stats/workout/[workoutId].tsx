import { useMemo, useState } from "react";
import { speedUnitSetting } from "../../../../lib/timed";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";

import { useSettings } from "../../../../hooks/useSettings";
import { useThemeColors } from "../../../../hooks/useThemeColors";
import { api, unwrap } from "../../../../lib/api";
import { useExerciseUnits } from "../../../../hooks/useExerciseUnits";
import { convertWeight } from "../../../../services/storage";
import {
  workoutElapsed,
  workoutLine,
  setCountLabel,
  workoutStats,
  type WorkoutCard,
} from "../../../../lib/workout-card";

export default function WorkoutDetailScreen() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const [sharing, setSharing] = useState(false);
  const { getDisplayUnit, settings } = useSettings();
  const unit = getDisplayUnit();
  const { getUnit } = useExerciseUnits(unit);
  const speedUnit = speedUnitSetting(settings.speedUnit);

  // Fetch workout with sets
  const {
    data: workout,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["workout", workoutId],
    queryFn: async () => {
      return unwrap(await api.api.v1.workouts({ workoutId: workoutId! }).get());
    },
    enabled: !!workoutId,
  });

  // Fetch exercises for names
  const { data: exercises = [], isLoading: loadingNames } = useQuery({
    queryKey: ["exercises"],
    queryFn: async () => {
      return unwrap(
        await api.api.v1.exercises.get({
          query: { limit: "500" },
        }),
      );
    },
  });

  const exerciseMap = useMemo(() => {
    return new Map(exercises.map((e) => [e.id, e]));
  }, [exercises]);

  const exerciseGroups = workout?.exercises ?? [];

  const formatDate = (date: string | Date): string => {
    return new Date(date).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  const formatTime = (date: string | Date): string => {
    return new Date(date).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const getDuration = (): number => {
    const start = workout?.startTime;
    const end = workout?.endTime;
    if (!start || !end) return 0;
    return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
  };

  const getTotalVolume = (): number => {
    return exerciseGroups.reduce((total, group) => {
      const ex = exerciseMap.get(group.exercise_id);
      const isBw = ex?.exercise_type === "Bodyweight";
      return (
        total +
        group.sets.reduce((sum, s) => {
          const weight = Number.parseFloat(s.weight);
          const bw = isBw && s.bodyweight ? Number.parseFloat(s.bodyweight) : 0;
          return sum + s.reps * convertWeight(weight + bw, s.weightUnit ?? "kg", unit);
        }, 0)
      );
    }, 0);
  };

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-white dark:bg-zinc-900">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" />
          <Text className="mt-2 text-sm text-zinc-400 dark:text-zinc-500">Loading workout...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !workout) {
    return (
      <SafeAreaView className="flex-1 bg-white dark:bg-zinc-900">
        <View className="flex-row items-center px-4 pt-4 pb-2">
          <Pressable onPress={() => router.back()} className="mr-3 p-1">
            <Ionicons name="chevron-back" size={24} color="#F2894B" />
          </Pressable>
          <Text className="text-xl font-bold dark:text-zinc-100">Workout</Text>
        </View>
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-zinc-400 dark:text-zinc-500">Failed to load workout</Text>
        </View>
      </SafeAreaView>
    );
  }

  const startTime = workout.startTime;
  const endTime = workout.endTime;
  const elapsed = workoutElapsed(startTime, endTime);
  const card: WorkoutCard = {
    title: workout.name || "Workout",
    date: formatDate(startTime),
    time: formatTime(startTime) + (endTime ? " – " + formatTime(endTime) : ""),
    gym: workout.gymLocation,
    minutes: getDuration(),
    volume: Math.round(getTotalVolume()).toLocaleString(),
    unit,
    rows: exerciseGroups.map((group) =>
      workoutLine(
        exerciseMap.get(group.exercise_id)?.name ?? "Unknown Exercise",
        group.sets,
        getUnit(group.exercise_id, group.profile_id),
        speedUnit,
        exerciseMap.get(group.exercise_id)?.exercise_type.toLowerCase() === "bodyweight",
      ),
    ),
  };
  async function share() {
    if (sharing) return;
    setSharing(true);
    try {
      const { shareWorkout } = await import("../../../../services/share-workout");
      await shareWorkout(card);
    } catch {
      Alert.alert("Unable to share workout", "Please try again.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-white dark:bg-zinc-900">
      {/* Header */}
      <View className="flex-row items-center px-4 pt-4 pb-2">
        <Pressable onPress={() => router.back()} className="mr-3 p-1">
          <Ionicons name="chevron-back" size={24} color="#F2894B" />
        </Pressable>
        <Text className="flex-1 text-xl font-bold dark:text-zinc-100" numberOfLines={1}>
          {card.title}
        </Text>
        {Platform.OS === "ios" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share workout as PNG"
            disabled={sharing || loadingNames}
            onPress={share}
            className="ml-2 h-11 w-11 items-center justify-center"
          >
            {sharing ? (
              <ActivityIndicator color="#F2894B" />
            ) : (
              <Ionicons
                name="share-outline"
                size={23}
                color={loadingNames ? colors.chevron : "#F2894B"}
              />
            )}
          </Pressable>
        )}
        <Pressable
          accessibilityLabel="Edit workout"
          accessibilityRole="button"
          onPress={() => router.push(`/stats/workout/edit/${workoutId}`)}
          className="h-11 w-11 items-center justify-center"
        >
          <Ionicons name="pencil" size={20} color="#F2894B" />
        </Pressable>
      </View>

      <ScrollView className="flex-1" contentContainerClassName="pb-24">
        {/* Date & time */}
        <View className="mx-4 mb-3">
          <Text className="text-base text-zinc-600 dark:text-zinc-300">{card.date}</Text>
          <Text className="text-sm text-zinc-400 dark:text-zinc-500">
            {card.time}
            {elapsed ? ` (${elapsed})` : ""}
          </Text>
          {workout.gymLocation ? (
            <Text className="mt-0.5 text-sm text-zinc-400 dark:text-zinc-500">
              {workout.gymLocation}
            </Text>
          ) : null}
        </View>

        {workout.estimatedActiveKcal != null && (
          <Text className="mx-4 mb-2 text-base font-semibold dark:text-zinc-100">
            Lifting estimate · {workout.estimatedActiveKcal} active kcal
          </Text>
        )}
        {(workout.avgHr != null || workout.maxHr != null || workout.watchActiveKcal != null) && (
          <Text className="mx-4 mb-4 text-sm text-zinc-600 dark:text-zinc-300">
            {[
              "Apple Watch",
              workout.watchActiveKcal != null &&
                Math.round(workout.watchActiveKcal) + " active kcal",
              workout.avgHr != null && Math.round(workout.avgHr) + " bpm avg",
              workout.maxHr != null && Math.round(workout.maxHr) + " bpm peak",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        )}
        {/* Summary stats */}
        <View className="mx-4 mb-3 flex-row rounded-2xl bg-zinc-50 dark:bg-zinc-800 py-3 px-2">
          {workoutStats(card).map(([value, label]) => (
            <View key={label} className="flex-1 items-center">
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                className="text-xl font-bold text-zinc-900 dark:text-zinc-50"
              >
                {value}
              </Text>
              <Text className="text-xs text-zinc-500 dark:text-zinc-400">{label}</Text>
            </View>
          ))}
        </View>

        <View className="mx-4">
          {card.rows.map((row, i) => (
            <View
              key={exerciseGroups[i].exercise_id + "_" + exerciseGroups[i].profile_id}
              className={i === 0 ? "pb-2" : "border-t border-zinc-100 py-2 dark:border-zinc-800"}
            >
              <Text className="text-base font-medium leading-5 text-zinc-900 dark:text-zinc-50">
                {row.name}
              </Text>
              <Text className="text-sm leading-5 text-zinc-500 dark:text-zinc-400">
                {setCountLabel(row)} · {row.details}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
