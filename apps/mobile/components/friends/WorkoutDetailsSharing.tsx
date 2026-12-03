import { useState } from "react";
import { View, Text, Switch } from "react-native";
import { useServerSettings, useUpdateSettings } from "../../hooks/useServerSettings";

export default function WorkoutDetailsSharing() {
  const { data: settings } = useServerSettings();
  const { mutateAsync } = useUpdateSettings();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function change(value: boolean) {
    setSaving(true);
    setFailed(false);
    try {
      await mutateAsync({ shareWorkoutDetails: value });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <View className="px-4 py-3">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-base dark:text-zinc-100">
          Share workout details with friends
        </Text>
        <Switch
          accessibilityLabel="Share workout details with friends"
          value={settings?.shareWorkoutDetails ?? true}
          disabled={!settings || saving}
          onValueChange={change}
        />
      </View>
      {failed ? (
        <Text accessibilityRole="alert" className="mt-1 text-sm text-red-500">
          Couldn't save sharing preference. Try again.
        </Text>
      ) : null}
    </View>
  );
}
