import * as Location from "expo-location";
import type { Fix } from "../lib/gym-checkins";
import type { Coordinates } from "../lib/nearby-gym";
import { detectNearbyGym } from "./gym-selection";

export function detectAndSetNearbyGym() {
  return detectNearbyGym(() => locate(false));
}

/**
 * Request permission and get position. Use for explicit user actions
 * (e.g. setting up a gym) where prompting is expected.
 */
export async function requestAndGetPosition(): Promise<Coordinates | null> {
  try {
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status !== Location.PermissionStatus.GRANTED) {
      const response = await Location.requestForegroundPermissionsAsync();
      if (response.status !== Location.PermissionStatus.GRANTED) {
        return null;
      }
    }
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  } catch {
    return null;
  }
}

/**
 * One fix with its accuracy for a gym check-in, asking for When-In-Use access
 * if it hasn't been decided yet. Only called for the account the server
 * enrolled, at Start and Finish while the app is open. Waits at most
 * FIX_TIMEOUT_MS, then takes a recent last-known position, else null.
 */
export function getFixForCheckin(): Promise<Fix | null> {
  return locate(true);
}

async function locate(prompt: boolean): Promise<Fix | null> {
  try {
    let { status } = await Location.getForegroundPermissionsAsync();
    if (prompt && status === Location.PermissionStatus.UNDETERMINED) {
      status = (await Location.requestForegroundPermissionsAsync()).status;
    }
    if (status !== Location.PermissionStatus.GRANTED) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const position = await Promise.race([
      // iOS rejects when no fix is available; fall through to the last-known one.
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), FIX_TIMEOUT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
    const fix =
      position ?? (await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS }));
    if (!fix) return null;
    const { latitude, longitude, accuracy } = fix.coords;
    // CoreLocation reports a negative accuracy for an invalid fix.
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (accuracy ?? 0) < 0)
      return null;
    return { latitude, longitude, accuracy: accuracy ?? null };
  } catch {
    return null;
  }
}

const FIX_TIMEOUT_MS = 15_000;
/** Short, so a fix from the drive over or the walk out can't stand in for the tap. */
const LAST_KNOWN_MAX_AGE_MS = 30_000;
