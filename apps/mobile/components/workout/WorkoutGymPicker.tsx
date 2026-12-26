import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useCurrentGym } from "../../hooks/useCurrentGym";
import { useGyms } from "../../hooks/useGyms";
import { useThemeColors } from "../../hooks/useThemeColors";
import { detectAndSetNearbyGym } from "../../services/geolocation";

export default function WorkoutGymPicker() {
  const { gyms } = useGyms();
  const { currentGymId, setCurrentGymId } = useCurrentGym("nextWorkout");
  const colors = useThemeColors();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const gym = gyms.find((g) => g.id === currentGymId);
  useFocusEffect(
    useCallback(() => {
      detectAndSetNearbyGym().catch(() => {});
    }, []),
  );

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Current gym, ${gym?.name ?? "None"}. Change gym`}
        onPress={() => (gyms.length ? setOpen(true) : router.push("/(tabs)/settings"))}
        className="mb-5 w-full flex-row items-center gap-2 rounded-xl bg-zinc-100 px-4 py-3 dark:bg-zinc-800"
      >
        <Ionicons name="location-outline" size={20} color={colors.accentIcon} />
        <Text numberOfLines={1} className="flex-1 text-base font-medium dark:text-zinc-100">
          {gym?.name ?? (gyms.length ? "Choose gym" : "Add a gym in Settings")}
        </Text>
        {gym && <Text className="text-sm font-semibold text-ember-500">Change</Text>}
        <Ionicons name="chevron-forward" size={16} color={colors.chevron} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          className="flex-1 items-center justify-center bg-black/40"
          onPress={() => setOpen(false)}
        >
          <View className="max-h-[75%] w-80 rounded-2xl bg-white p-2 dark:bg-zinc-900">
            <Text className="py-3 text-center text-lg font-semibold dark:text-zinc-100">
              Current gym
            </Text>
            <ScrollView>
              {[...gyms, { id: null, name: "None" }].map(({ id, name }) => (
                <Pressable
                  key={id ?? "none"}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: id === currentGymId }}
                  className="flex-row items-center px-4 py-3"
                  onPress={() => {
                    setCurrentGymId(id);
                    setOpen(false);
                  }}
                >
                  <Text className="flex-1 text-base dark:text-zinc-100">{name}</Text>
                  {id === currentGymId && (
                    <Ionicons name="checkmark" size={20} color={colors.accentIcon} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
