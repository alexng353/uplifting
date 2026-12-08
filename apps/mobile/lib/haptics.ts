/** A light tap. Loaded lazily so bun tests can render components without Expo's runtime. */
export function lightTap(): void {
  try {
    const Haptics = require("expo-haptics");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // No haptics here (tests, web).
  }
}

/** A firmer bump: picking a row up to drag it. */
export function pickUpTap(): void {
  try {
    const Haptics = require("expo-haptics");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {
    // No haptics here (tests, web).
  }
}

/** The selection tick, as a dragged row passes another. */
export function selectionTick(): void {
  try {
    const Haptics = require("expo-haptics");
    Haptics.selectionAsync().catch(() => {});
  } catch {
    // No haptics here (tests, web).
  }
}
