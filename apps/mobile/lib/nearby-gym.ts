export interface Coordinates {
  latitude: number;
  longitude: number;
}
interface LocatedGym {
  id: string;
  latitude?: number | null;
  longitude?: number | null;
}
export const GYM_PROXIMITY_THRESHOLD_METERS = 250;

export function haversineDistance(a: Coordinates, b: Coordinates): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinDLon * sinDLon;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function selectNearbyGym(
  gyms: LocatedGym[],
  position: Coordinates,
  currentGymId: string | null,
  manuallySelected: boolean,
): string | null {
  if (manuallySelected) return currentGymId;
  let nearest: { id: string; distance: number } | null = null;
  for (const gym of gyms) {
    if (
      gym.latitude == null ||
      gym.longitude == null ||
      !Number.isFinite(gym.latitude) ||
      !Number.isFinite(gym.longitude) ||
      Math.abs(gym.latitude) > 90 ||
      Math.abs(gym.longitude) > 180
    )
      continue;
    const distance = haversineDistance(position, {
      latitude: gym.latitude,
      longitude: gym.longitude,
    });
    if (
      distance <= GYM_PROXIMITY_THRESHOLD_METERS &&
      (!nearest ||
        distance < nearest.distance ||
        (distance === nearest.distance && gym.id === currentGymId))
    ) {
      nearest = { id: gym.id, distance };
    }
  }
  return nearest?.id ?? currentGymId;
}
