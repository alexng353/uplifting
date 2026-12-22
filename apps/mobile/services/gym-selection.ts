import { selectNearbyGym, type Coordinates } from "../lib/nearby-gym";
import {
  getCurrentGymId,
  getGymSelectionSession,
  getGyms,
  gymPickedForCurrentWorkout,
  setCurrentGymId,
} from "./storage";

let latestRequest = 0;

export async function detectNearbyGym(locate: () => Promise<Coordinates | null>) {
  const request = ++latestRequest;
  const session = getGymSelectionSession();
  const { manualRevision } = session;
  if (gymPickedForCurrentWorkout()) return null;
  const position = await locate();
  if (
    !position ||
    request !== latestRequest ||
    session !== getGymSelectionSession() ||
    manualRevision !== session.manualRevision ||
    gymPickedForCurrentWorkout()
  )
    return null;
  const id = selectNearbyGym(getGyms(), position, getCurrentGymId());
  if (id) setCurrentGymId(id, "automatic");
  return id;
}
