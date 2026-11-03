export type CompletionDate = { completed_at: string | Date };

export function calculateStats(completions: CompletionDate[], now = new Date()) {
  const active = new Set(completions.map(({ completed_at }) => new Date(completed_at).toISOString().slice(0, 10)));
  const today = now.toISOString().slice(0, 10);
  let cursor = new Date(today);
  if (!active.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let currentStreak = 0;
  while (active.has(cursor.toISOString().slice(0, 10))) { currentStreak++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
  const dates = [...active].sort();
  let longestStreak = 0, run = 0, previous: Date | undefined;
  for (const date of dates) {
    const current = new Date(date);
    run = previous && (current.getTime() - previous.getTime()) === 86_400_000 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    previous = current;
  }
  const weekStart = new Date(today); weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const weekly = completions.filter(({ completed_at }) => new Date(completed_at) >= weekStart && new Date(completed_at) <= now).length;
  return { total: completions.length, activeDays: active.size, currentStreak, longestStreak, weekly };
}
