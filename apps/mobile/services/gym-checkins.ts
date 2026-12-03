import { haversineDistance } from "../lib/nearby-gym";
import { api } from "../lib/api";
import {
  flushCheckins,
  outcomeForStatus,
  recordCheckin,
  type CheckinDeps,
  type GymCheckin,
} from "../lib/gym-checkins";
import { getFixForCheckin } from "./geolocation";
import {
  generateId,
  getGymCheckinQueue,
  getGymCheckinUser,
  setGymCheckinQueue,
  getCurrentGymId,
  getGymSelectionSession,
  getGyms,
  updateGym,
} from "./storage";

const deps: CheckinDeps = {
  load: getGymCheckinQueue,
  save: setGymCheckinQueue,
  enrolledUser: getGymCheckinUser,
  locate: getFixForCheckin,
  send: async (checkin) => {
    const { error } = await api.api.v1.gate.checkins.post(checkin);
    return outcomeForStatus(error ? error.status : null);
  },
  now: Date.now,
  launch: generateId(),
};

/** Records where the phone is now for this workout's Start or Finish (enrolled account only). Never throws. */
export function recordGymCheckin(
  clientWorkoutId: string,
  kind: GymCheckin["kind"],
  at: string,
): Promise<void> {
  const gymId = getCurrentGymId();
  const session = getGymSelectionSession();
  return recordCheckin(
    {
      ...deps,
      locate: async () => {
        const fix = await getFixForCheckin();
        if (!fix || session !== getGymSelectionSession() || gymId !== getCurrentGymId()) return fix;
        const gym = getGyms().find((gym) => gym.id === gymId);
        if (!gym) return fix;
        // A check-in at the wrong gym must not relocate an established gym.
        if (
          gym.latitude != null &&
          gym.longitude != null &&
          haversineDistance({ latitude: gym.latitude, longitude: gym.longitude }, fix) > 1000
        )
          return fix;
        const location = { latitude: fix.latitude, longitude: fix.longitude };
        updateGym(gym.id, gym.name, location);
        // Learning a location must not delay the check-in used by the gym gate.
        api.api.v1
          .gyms({ gymId: gym.id })
          .put({ name: gym.name, ...location })
          .catch(() => {});
        return fix;
      },
    },
    clientWorkoutId,
    kind,
    at,
  ).catch(() => {});
}

/** Retries queued check-ins (called from the activity heartbeat). Never throws. */
export function flushGymCheckins(): void {
  flushCheckins(deps).catch(() => {});
}
