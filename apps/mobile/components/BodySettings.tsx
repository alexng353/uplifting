import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { bodyMassKg, type BodyMeasurements } from "../lib/lifting-energy";
import { convertWeight, weightInKg } from "../lib/units";
import type { StoredSettings } from "../services/storage";

const fields = [
  ["weightKg", "Bodyweight", 600],
  ["bodyFatPct", "Body fat (%)", 80],
  ["heightCm", "Height", 300],
  ["waistCm", "Waist", 400],
  ["hipCm", "Hip", 400],
  ["chestCm", "Chest", 400],
  ["calfCm", "Calf", 200],
  ["neckCm", "Neck", 200],
  ["thighCm", "Thigh", 200],
  ["bicepCm", "Arm (bicep)", 200],
] as const;

export function BodySettings({ settings }: { settings: StoredSettings }) {
  const unit = settings.displayUnit ?? "kg";
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const client = useQueryClient();
  const kg = bodyMassKg(settings);
  const lean = settings.bodyMeasurements?.leanMassKg;
  async function save() {
    const measurements: BodyMeasurements = { ...settings.bodyMeasurements };
    delete measurements.leanMassKg;
    if (kg) measurements.weightKg = kg;
    for (const [key, label, max] of fields) {
      const text = draft[key]?.trim();
      if (text == null) continue;
      if (!text) {
        delete measurements[key];
        continue;
      }
      const value = Number(text.replace(",", "."));
      const n = key === "weightKg" ? weightInKg(value, unit) : value;
      if (!(n > 0 && n <= max))
        return Alert.alert(
          "Check " + label,
          "Enter a positive measurement within range or leave it blank.",
        );
      measurements[key] = n;
    }
    setSaving(true);
    try {
      await client.cancelQueries({ queryKey: ["settings"] });
      const saved = unwrap(
        await api.api.v1.users.settings.put({ body_measurements: measurements }),
      );
      if (!saved.bodyMeasurements) throw new Error("Body settings unavailable");
      client.setQueryData(["settings"], saved);
      setDraft({});
    } catch {
      Alert.alert("Measurements weren’t saved", "Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <View className="mx-4 rounded-xl bg-zinc-50 px-4 py-2 dark:bg-zinc-800">
      {fields.map(([key, label]) => {
        const value =
          key === "weightKg"
            ? kg
              ? convertWeight(kg, "kg", unit)
              : undefined
            : settings.bodyMeasurements?.[key];
        const title =
          label + (key === "weightKg" ? " (" + unit + ")" : key.endsWith("Cm") ? " (cm)" : "");
        return (
          <View key={key} className="flex-row items-center justify-between py-2">
            <Text className="text-base dark:text-zinc-100">{title}</Text>
            <TextInput
              accessibilityLabel={title}
              editable={!saving}
              className="w-28 text-right text-zinc-600 dark:text-zinc-300"
              keyboardType="decimal-pad"
              placeholder="Not set"
              value={draft[key] ?? String(value ?? "")}
              onChangeText={(v) => setDraft((prev) => ({ ...prev, [key]: v }))}
            />
          </View>
        );
      })}
      {lean != null && (
        <Text className="dark:text-zinc-100">
          Saved lean mass · {convertWeight(lean, "kg", unit)} {unit}
        </Text>
      )}
      <Text className="my-2 text-xs text-zinc-500">
        Saved to your account. Weight powers lifting estimates. Add a measured body fat percentage
        (such as ultrasound) to use lean mass. Other measurements are optional.
      </Text>
      <Pressable disabled={saving || !Object.keys(draft).length} onPress={save} className="py-2">
        <Text className="font-semibold text-orange-500">
          {saving ? "Saving…" : "Save measurements"}
        </Text>
      </Pressable>
    </View>
  );
}
