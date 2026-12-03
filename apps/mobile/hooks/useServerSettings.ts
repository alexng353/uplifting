import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import type { StoredSettings } from "../services/storage";

export function useServerSettings(enabled = true) {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      return unwrap(await api.api.v1.users.settings.get());
    },
    enabled,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (settings: Partial<StoredSettings>) => {
      const { data, error } = await api.api.v1.users.settings.put({
        display_unit: settings.displayUnit ?? undefined,
        max_workout_duration_minutes: settings.maxWorkoutDurationMinutes ?? undefined,
        default_rest_timer_seconds: settings.defaultRestTimerSeconds ?? undefined,
        default_privacy: settings.defaultPrivacy ?? undefined,
        share_gym_location: settings.shareGymLocation ?? undefined,
        share_online_status: settings.shareOnlineStatus ?? undefined,
        share_workout_status: settings.shareWorkoutStatus ?? undefined,
        share_workout_details: settings.shareWorkoutDetails,
        share_workout_history: settings.shareWorkoutHistory ?? undefined,
        current_gym_id: settings.currentGymId ?? undefined,
        color_scheme: settings.colorScheme ?? undefined,
      });
      if (error) {
        throw new Error("Failed to update settings");
      }
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["settings"], data);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}
