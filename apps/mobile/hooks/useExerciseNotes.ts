import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { getProfiles, setProfiles, type StoredProfile } from "../services/storage";

const EXERCISE_NOTES_KEY = ["exerciseNotes"] as const;

/**
 * Base notes only. Named profiles carry their own note alongside the profile name.
 */
export function useExerciseNotes() {
  return useQuery({
    queryKey: EXERCISE_NOTES_KEY,
    queryFn: async () => {
      const data = unwrap(await api.api.v1.exercises.notes.get());
      const map = new Map<string, string>();
      for (const n of data) map.set(n.exercise_id, n.note);
      return map;
    },
    staleTime: 1000 * 60 * 5,
  });
}

export function useSetExerciseNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      exerciseId,
      profileId,
      note,
    }: {
      exerciseId: string;
      profileId?: string | null;
      note: string;
    }) => {
      if (profileId != null) {
        const profile = unwrap(
          await api.api.v1.exercises({ exerciseId }).profiles({ profileId }).note.put({ note }),
        );
        return { exerciseId, profile };
      }
      unwrap(await api.api.v1.exercises({ exerciseId }).note.put({ note }));
      return { exerciseId, note: note.trim() };
    },
    onSuccess: async ({ exerciseId, profile, note }) => {
      if (profile) {
        const key = ["exerciseProfiles", exerciseId];
        await queryClient.cancelQueries({ queryKey: key });
        const updated: StoredProfile = {
          id: profile.id,
          exerciseId,
          name: profile.name,
          note: profile.note,
        };
        const replace = (rows: StoredProfile[]) =>
          rows.some((p) => p.id === updated.id)
            ? rows.map((p) => (p.id === updated.id ? updated : p))
            : [...rows, updated];
        setProfiles(replace(getProfiles()));
        queryClient.setQueryData<StoredProfile[]>(key, (old) => replace(old ?? []));
        queryClient.invalidateQueries({ queryKey: ["exerciseProfiles"] });
        return;
      }
      await queryClient.cancelQueries({ queryKey: EXERCISE_NOTES_KEY });
      queryClient.setQueryData<Map<string, string>>(EXERCISE_NOTES_KEY, (old) => {
        const map = new Map(old);
        if (note) map.set(exerciseId, note);
        else map.delete(exerciseId);
        return map;
      });
    },
  });
}
