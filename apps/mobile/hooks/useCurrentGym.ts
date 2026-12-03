import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  getCurrentGymId,
  getGyms,
  subscribeCurrentGym,
  setCurrentGymId as setCurrentGymIdStorage,
} from "../services/storage";
import { useAuth } from "./useAuth";
import { useServerSettings, useUpdateSettings } from "./useServerSettings";

export function useCurrentGym() {
  const { isAuthenticated } = useAuth();
  const currentGymId = useSyncExternalStore(subscribeCurrentGym, getCurrentGymId);
  const [, refresh] = useState(0);
  const currentGym = getGyms().find((gym) => gym.id === currentGymId) ?? null;
  const { data: serverSettings } = useServerSettings(isAuthenticated);
  const updateSettingsMutation = useUpdateSettings();

  useEffect(() => {
    if (serverSettings) setCurrentGymIdStorage(serverSettings.currentGymId ?? null, "server");
  }, [serverSettings]);

  const setCurrentGymId = useCallback(
    async (gymId: string | null): Promise<void> => {
      setCurrentGymIdStorage(gymId, "manual");
      if (isAuthenticated) updateSettingsMutation.mutate({ currentGymId: gymId });
    },
    [isAuthenticated, updateSettingsMutation],
  );

  const refreshCurrentGym = useCallback(() => {
    const id = getCurrentGymId();
    if (id && !getGyms().some((gym) => gym.id === id)) setCurrentGymIdStorage(null);
    refresh((value) => value + 1);
  }, []);

  return { currentGymId, currentGym, setCurrentGymId, refreshCurrentGym, isLoading: false };
}
