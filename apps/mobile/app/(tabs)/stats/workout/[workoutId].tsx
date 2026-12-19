import { useMemo } from "react";
import { formatTimedSet, speedUnitSetting, timedFromServer } from "../../../../lib/timed";
import { View, Text, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";

import { useSettings } from "../../../../hooks/useSettings";
import { useThemeColors } from "../../../../hooks/useThemeColors";
import { api, unwrap } from "../../../../lib/api";
import { useExerciseUnits } from "../../../../hooks/useExerciseUnits";
import { convertWeight } from "../../../../services/storage";
import { toRows } from "../../../../lib/set-rows";

export default function WorkoutDetailScreen() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const { formatWeight, getDisplayUnit, settings } = useSettings();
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
  const { data: exercises = [] } = useQuery({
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

  const exerciseGroups: any[] = workout?.exercises ?? [];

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

  const getTotalSets = (): number => {
    return exerciseGroups.reduce((total: number, group: any) => {
      if (group.is_unilateral) {
        return total + group.sets.filter((s: any) => s.side === "R" || !s.side).length;
      }
      return total + group.sets.length;
    }, 0);
  };

  const getTotalVolume = (): number => {
    return exerciseGroups.reduce((total: number, group: any) => {
      const ex = exerciseMap.get(group.exercise_id);
      const isBw = ex?.exercise_type === "Bodyweight";
      return (
        total +
        group.sets.reduce((sum: number, s: any) => {
          const weight = Number.parseFloat(s.weight);
          const bw = isBw && s.bodyweight ? Number.parseFloat(s.bodyweight) : 0;
          return (
            sum + s.reps * convertWeight(weight + bw, s.weight_unit ?? s.weightUnit ?? "kg", unit)
          );
        }, 0)
      );
    }, 0);
  };

  const getExerciseName = (exerciseId: string): string => {
    return exerciseMap.get(exerciseId)?.name ?? "Unknown Exercise";
  };

  const formatSetDisplay = (group: any): string => {
    const unit = getUnit(group.exercise_id, group.profile_id);
    const ex = exerciseMap.get(group.exercise_id);
    const isBw = ex?.exercise_type === "Bodyweight";

    const formatSingleSet = (s: any): string => {
      if (s.durationSeconds != null || s.duration_seconds != null)
        return formatTimedSet(timedFromServer(s), speedUnit);
      const w = Number.parseFloat(s.weight);
      const weightConverted = convertWeight(w, s.weight_unit ?? s.weightUnit ?? "kg", unit);
      if (!isBw) return `${s.reps}x${weightConverted}${unit}`;
      const bw = s.bodyweight ? Number.parseFloat(s.bodyweight) : null;
      if (bw != null) {
        const total = convertWeight(bw + w, s.weight_unit ?? s.weightUnit ?? "kg", unit);
        return w > 0
          ? `${s.reps}x${total}${unit}`
          : `${s.reps}x${convertWeight(bw, s.weight_unit ?? s.weightUnit ?? "kg", unit)}${unit}`;
      }
      return w > 0 ? `${s.reps}xBW+${weightConverted}${unit}` : `${s.reps}xBW`;
    };

    if (group.is_unilateral) {
      // Rows, so an exercise mixing bilateral and L/R sets lists all of them in order.
      const rows = toRows(group.sets);
      const parts = rows.map((row) => {
        if (row.kind === "bilateral") return formatSingleSet(row.set);
        const { right: r, left: l } = row;
        if (r && l && formatSingleSet(r) === formatSingleSet(l)) return `${formatSingleSet(r)} L/R`;
        return [r && `${formatSingleSet(r)} R`, l && `${formatSingleSet(l)} L`]
          .filter(Boolean)
          .join(", ");
      });
      const allSided = rows.every((row) => row.kind === "sided");
      return `${rows.length} ${allSided ? "sets/side" : "sets"} · ${parts.join(", ")}`;
    }

    return `${group.sets.length} sets · ${group.sets.map(formatSingleSet).join(", ")}`;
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

  return (
    <SafeAreaView className="flex-1 bg-white dark:bg-zinc-900">
      {/* Header */}
      <View className="flex-row items-center px-4 pt-4 pb-2">
        <Pressable onPress={() => router.back()} className="mr-3 p-1">
          <Ionicons name="chevron-back" size={24} color="#F2894B" />
        </Pressable>
        <Text className="flex-1 text-xl font-bold dark:text-zinc-100" numberOfLines={1}>
          {workout.name || "Workout"}
        </Text>
        <Pressable
          onPress={() => router.push(`/stats/workout/edit/${workoutId}`)}
          className="ml-2 p-1"
        >
          <Ionicons name="pencil" size={20} color="#F2894B" />
        </Pressable>
      </View>

      <ScrollView className="flex-1" contentContainerClassName="pb-24">
        {/* Date & time */}
        <View className="mx-4 mt-2 mb-4">
          <Text className="text-base text-zinc-600 dark:text-zinc-300">
            {formatDate(startTime)}
          </Text>
          <Text className="text-sm text-zinc-400 dark:text-zinc-500">
            {formatTime(startTime)}
            {endTime && ` – ${formatTime(endTime)}`}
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
        <View className="mx-4 mb-4 flex-row rounded-2xl bg-zinc-50 dark:bg-zinc-800 p-4">
          <View className="flex-1 items-center">
            <Text className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
              {getDuration()}
            </Text>
            <Text className="text-xs text-zinc-500 dark:text-zinc-400">Minutes</Text>
          </View>
          <View className="flex-1 items-center">
            <Text className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
              {exerciseGroups.length}
            </Text>
            <Text className="text-xs text-zinc-500 dark:text-zinc-400">Exercises</Text>
          </View>
          <View className="flex-1 items-center">
            <Text className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
              {getTotalSets()}
            </Text>
            <Text className="text-xs text-zinc-500 dark:text-zinc-400">Sets</Text>
          </View>
          <View className="flex-1 items-center">
            <Text className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
              {Math.round(getTotalVolume()).toLocaleString()}
            </Text>
            <Text className="text-xs text-zinc-500 dark:text-zinc-400">Vol ({unit})</Text>
          </View>
        </View>

        {/* Exercises */}
        <Text className="mx-4 mb-2 text-base font-semibold text-zinc-700 dark:text-zinc-200">
          Exercises
        </Text>
        {exerciseGroups.map((group: any) => {
          const groupKey = `${group.exercise_id}_${group.profile_id ?? "null"}`;
          return (
            <View
              key={groupKey}
              className="mx-4 mb-3 rounded-xl bg-white dark:bg-zinc-900 px-4 py-3"
              style={{
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.05,
                shadowRadius: 2,
                elevation: 1,
              }}
            >
              <Text className="text-base font-medium text-zinc-900 dark:text-zinc-50">
                {getExerciseName(group.exercise_id)}
              </Text>
              <Text className="mt-1 text-sm text-zinc-400 dark:text-zinc-500">
                {formatSetDisplay(group)}
              </Text>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
