import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { api, unwrap } from "../lib/api";

export function useFriendWorkoutDetails(workoutId: string) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const query = useQuery({
    queryKey: ["friend-workout-details", workoutId],
    queryFn: async () => unwrap(await api.api.v1.friends["workout-details"]({ workoutId }).get()),
    enabled: focused,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnMount: "always",
  });
  return { ...query, isFetching: !focused || query.isFetching };
}
