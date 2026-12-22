import { weightInKg } from "../lib/units";
import { useCallback, useEffect, useState } from "react";
import { Platform, NativeModules } from "react-native";
import {
  convertWeight,
  DEFAULT_SETTINGS,
  getSettings,
  type StoredSettings,
  setSettings as saveSettings,
} from "../services/storage";
import { useAuth } from "./useAuth";
import { useServerSettings, useUpdateSettings } from "./useServerSettings";

export function useSettings() {
  const { isAuthenticated } = useAuth();
  const [settings, setSettingsState] = useState<StoredSettings>(() => getSettings());
  const [isLoading] = useState(false);

  const { data: serverSettings } = useServerSettings(isAuthenticated);
  const updateSettingsMutation = useUpdateSettings();

  // Sync with server when authenticated
  useEffect(() => {
    if (!serverSettings) return;
    setSettingsState((prev) => {
      const unit = serverSettings.displayUnit ?? prev.displayUnit ?? "kg";
      const bodyMeasurements = serverSettings.bodyMeasurements ?? undefined;
      const newSettings: StoredSettings = {
        displayUnit:
          (serverSettings.displayUnit as "kg" | "lbs" | null) ??
          prev.displayUnit ??
          DEFAULT_SETTINGS.displayUnit,
        maxWorkoutDurationMinutes:
          serverSettings.maxWorkoutDurationMinutes ??
          prev.maxWorkoutDurationMinutes ??
          DEFAULT_SETTINGS.maxWorkoutDurationMinutes,
        defaultRestTimerSeconds:
          serverSettings.defaultRestTimerSeconds ??
          prev.defaultRestTimerSeconds ??
          DEFAULT_SETTINGS.defaultRestTimerSeconds,
        defaultPrivacy:
          serverSettings.defaultPrivacy ?? prev.defaultPrivacy ?? DEFAULT_SETTINGS.defaultPrivacy,
        shareGymLocation:
          serverSettings.shareGymLocation ??
          prev.shareGymLocation ??
          DEFAULT_SETTINGS.shareGymLocation,
        shareOnlineStatus:
          serverSettings.shareOnlineStatus ??
          prev.shareOnlineStatus ??
          DEFAULT_SETTINGS.shareOnlineStatus,
        shareWorkoutStatus:
          serverSettings.shareWorkoutStatus ??
          prev.shareWorkoutStatus ??
          DEFAULT_SETTINGS.shareWorkoutStatus,
        shareWorkoutHistory:
          serverSettings.shareWorkoutHistory ??
          prev.shareWorkoutHistory ??
          DEFAULT_SETTINGS.shareWorkoutHistory,
        colorScheme:
          (serverSettings.colorScheme as "light" | "dark" | "system") ?? prev.colorScheme,
        currentGymId: serverSettings.currentGymId ?? prev.currentGymId ?? null,
        speedUnit: prev.speedUnit ?? DEFAULT_SETTINGS.speedUnit,
        autoAddSet: prev.autoAddSet,
        autoRemoveEmptySet: prev.autoRemoveEmptySet,
        bodyMeasurements,
        bodyweight: bodyMeasurements
          ? bodyMeasurements.weightKg == null
            ? null
            : convertWeight(bodyMeasurements.weightKg, "kg", unit)
          : prev.bodyweight,
        syncWatch: getSettings().syncWatch,
        repRanges: prev.repRanges,
        // Device-only; read storage, since the first Start can turn it on outside this hook.
        appleHealth: getSettings().appleHealth ?? DEFAULT_SETTINGS.appleHealth,
      };
      saveSettings(newSettings);
      return newSettings;
    });
  }, [serverSettings]);

  const updateSettings = useCallback(
    async (updates: Partial<StoredSettings>) => {
      // Merge onto the stored settings: a handler may await (e.g. a permission sheet)
      // while a server sync lands, and a render-time snapshot would undo it.
      const newSettings = { ...getSettings(), ...updates };
      if ("displayUnit" in updates && newSettings.bodyweight != null) {
        const old = getSettings();
        const kg =
          old.bodyMeasurements?.weightKg ??
          weightInKg(newSettings.bodyweight, old.displayUnit ?? "kg");
        newSettings.bodyweight = convertWeight(kg, "kg", newSettings.displayUnit ?? "kg");
      }
      setSettingsState(newSettings);
      saveSettings(newSettings);

      if (isAuthenticated && !("syncWatch" in updates)) {
        // Only the gym picker writes current_gym_id. A settings snapshot may
        // still contain yesterday's manual selection.
        updateSettingsMutation.mutate({ ...newSettings, currentGymId: undefined });
      }
    },
    [settings, isAuthenticated, updateSettingsMutation],
  );

  // Get display unit (auto-detect from locale if not set)
  const getDisplayUnit = useCallback((): "kg" | "lbs" => {
    if (settings.displayUnit) return settings.displayUnit;
    // Auto-detect: US uses lbs, rest of world uses kg
    try {
      const locale =
        Platform.OS === "ios"
          ? (NativeModules.SettingsManager?.settings?.AppleLocale ??
            NativeModules.SettingsManager?.settings?.AppleLanguages?.[0] ??
            "en")
          : (NativeModules.I18nManager?.localeIdentifier ?? "en");
      return locale.startsWith("en_US") || locale.startsWith("en-US") ? "lbs" : "kg";
    } catch {
      return "kg";
    }
  }, [settings.displayUnit]);

  // Format weight for display
  const formatWeight = useCallback(
    (weight: number, unit: string): string => {
      const displayUnit = getDisplayUnit();
      const converted = convertWeight(weight, unit, displayUnit);
      return `${converted} ${displayUnit}`;
    },
    [getDisplayUnit],
  );

  return {
    settings,
    isLoading,
    updateSettings,
    getDisplayUnit,
    formatWeight,
  };
}
