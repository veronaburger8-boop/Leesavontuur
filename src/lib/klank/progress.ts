// Klankavontuur progress rules (handover sections 3 and 7).

/** Moving up is suggested after three sessions in a row at ≥ 90% "right first time". */
export const LEVEL_UP_PCT = 90;
export const LEVEL_UP_SESSIONS = 3;

/**
 * Whether to suggest the next level to the parent: the last three sessions at
 * this level are all ≥ 90%, there is a next level, and the parent hasn't said
 * "not yet" since (snoozedAt = how many sessions there were when they did).
 * The child is never moved automatically.
 */
export function suggestLevelUp(pcts: number[], snoozedAt: number, level: number, maxLevel: number): boolean {
  if (level >= maxLevel) return false;
  if (pcts.length - snoozedAt < LEVEL_UP_SESSIONS) return false;
  return pcts.slice(-LEVEL_UP_SESSIONS).every((p) => p >= LEVEL_UP_PCT);
}

/** Stars for a game (as the prototype): 3 at ≥ 80%, 2 at ≥ 50%, else 1. */
export function starsFor(first: number, rounds: number): number {
  const pct = rounds ? Math.round((first / rounds) * 100) : 100;
  return pct >= 80 ? 3 : pct >= 50 ? 2 : 1;
}

/** "1:35" */
export const minutes = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
