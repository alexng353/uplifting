/** Moves one item to another index; the rest keep their order. Out-of-range is a no-op. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  "worklet";
  const out = items.slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved);
  return out;
}

/** The slot a dragged row lands in: its centre's row, clamped to the list. */
export function slotFor(top: number, rowHeight: number, count: number): number {
  "worklet";
  const slot = Math.round(top / rowHeight);
  return Math.min(count - 1, Math.max(0, slot));
}
