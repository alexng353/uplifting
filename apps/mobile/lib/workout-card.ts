import { toRows } from "./set-rows";
import { formatTimedSet, timedFromServer, type SpeedUnit } from "./timed";
import { convertWeight } from "./units";
import type { StoredSet } from "../services/storage";

export function workoutElapsed(start?: string | Date | null, end?: string | Date | null): string {
  if (!start || !end) return "";
  const seconds = Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export interface WorkoutCard {
  title: string;
  date: string;
  time: string;
  gym?: string | null;
  minutes: number;
  volume: string;
  unit: string;
  rows: WorkoutLine[];
}

export interface WorkoutLine {
  name: string;
  count: number;
  perSide: boolean;
  details: string;
}

export function setCountLabel({ count, perSide }: Pick<WorkoutLine, "count" | "perSide">) {
  return `${count} ${count === 1 ? "set" : "sets"}${perSide ? "/side" : ""}`;
}

export function compactSets(labels: string[]) {
  const parts: string[] = [];
  for (let i = 0; i < labels.length; ) {
    let end = i + 1;
    while (end < labels.length && labels[end] === labels[i]) end++;
    parts.push(end - i > 1 ? `${labels[i]} (×${end - i})` : labels[i]);
    i = end;
  }
  return parts.join(" · ");
}

export function workoutStats(card: WorkoutCard) {
  return [
    [String(card.minutes), "Minutes"],
    [String(card.rows.length), "Exercises"],
    [String(card.rows.reduce((n, row) => n + row.count, 0)), "Sets"],
    [card.volume, `Vol (${card.unit})`],
  ] as const;
}

// Aim for a 4:5 post for short workouts and a 9:16 story for longer ones.
// Past the comfortable story density, grow the image instead of dropping rows.
export function cardLayout(count: number) {
  const top = 420,
    footer = 126;
  const height = Math.max(
    1350,
    Math.min(1920, top + footer + count * 132),
    top + footer + count * 96,
  );
  const rowHeight = Math.min(168, (height - top - footer) / Math.max(1, count));
  return { width: 1080, height, top, rowHeight, footer };
}

export function fitFont(size: number, measuredWidth: number, available: number) {
  return Math.min(
    size,
    Math.max(Math.ceil(size * 0.75), Math.floor((size * available) / Math.max(1, measuredWidth))),
  );
}

interface DetailSet {
  id: string;
  reps: number;
  weight: string | number;
  weightUnit?: string;
  weight_unit?: string;
  side?: string | null;
  durationSeconds?: number | null;
  duration_seconds?: number | null;
  speed?: string | number | null;
  speedUnit?: string | null;
  incline?: string | number | null;
}

export function workoutLine(
  name: string,
  sets: DetailSet[],
  unit: string,
  speedUnit: SpeedUnit,
  bodyweight = false,
): WorkoutLine {
  const rows = toRows(
    sets.map((s) => ({
      id: s.id,
      createdAt: "",
      reps: s.reps,
      weight: Number(s.weight),
      weightUnit: s.weight_unit ?? s.weightUnit ?? "kg",
      side: s.side === "L" || s.side === "R" ? s.side : undefined,
      ...timedFromServer(s),
    })),
  );
  function label(s: StoredSet) {
    if (s.durationSeconds != null) return formatTimedSet(s, speedUnit);
    const weight = convertWeight(s.weight ?? 0, s.weightUnit, unit);
    if (bodyweight) return weight > 0 ? `${s.reps}×BW + ${weight} ${unit}` : `${s.reps}×BW`;
    return weight === 0 ? `${s.reps} reps` : `${s.reps}×${weight} ${unit}`;
  }
  const labels = rows.map((row) => {
    if (row.kind === "bilateral") return label(row.set);
    const r = row.right && label(row.right),
      l = row.left && label(row.left);
    if (r && r === l) return r + " L/R";
    return [r && r + " R", l && l + " L"].filter(Boolean).join(", ");
  });
  return {
    name,
    details: compactSets(labels),
    count: rows.length,
    perSide: rows.length > 0 && rows.every((row) => row.kind === "sided" && row.right && row.left),
  };
}
