import { File, Paths } from "expo-file-system";
import { Share } from "react-native";
import type { WorkoutCard } from "../lib/workout-card";
import { renderWorkoutCard } from "../lib/render-workout-card";

export async function shareWorkout(card: WorkoutCard) {
  const file = new File(Paths.cache, `Uplifting-${Date.now()}.png`);
  try {
    file.write(renderWorkoutCard(card));
    await Share.share({ url: file.uri });
  } finally {
    if (file.exists) file.delete();
  }
}
