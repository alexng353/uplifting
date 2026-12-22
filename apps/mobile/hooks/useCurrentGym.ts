import { useEffect, useSyncExternalStore } from "react";
import {
  getCurrentGymId,
  subscribeCurrentGym,
  setCurrentGymId as saveGym,
} from "../services/storage";
import { useAuth } from "./useAuth";
import { useServerSettings, useUpdateSettings } from "./useServerSettings";

export function useCurrentGym() {
  const { isAuthenticated } = useAuth();
  const currentGymId = useSyncExternalStore(subscribeCurrentGym, getCurrentGymId);
  const { data: serverSettings } = useServerSettings(isAuthenticated);
  const updateSettings = useUpdateSettings();

  useEffect(() => {
    if (serverSettings) saveGym(serverSettings.currentGymId ?? null, "server");
  }, [serverSettings]);

  function setCurrentGymId(gymId: string | null) {
    saveGym(gymId, "manual");
    if (isAuthenticated && gymId) updateSettings.mutate({ currentGymId: gymId });
  }

  return { currentGymId, setCurrentGymId };
}
