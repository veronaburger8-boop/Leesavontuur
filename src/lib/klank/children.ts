import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KlankLang } from "./clips";

export interface KlankChild {
  id: string;
  name: string;
  levels: Record<KlankLang, number>;
  snoozed: Record<KlankLang, number>;
}

export interface KlankSessionRow {
  id: number;
  language: KlankLang;
  level: number;
  finished_at: string;
  games: { id: string; rounds: number; first: number; secs: number; miss: string[] }[];
  rounds: number;
  first_try: number;
  pct: number;
  seconds: number;
  practise: string[];
}

/** The signed-in parent's children with their Klankavontuur levels (Level 1 when not set). Row level security limits this to their own. */
export async function klankChildren(supabase: SupabaseClient): Promise<KlankChild[]> {
  const { data, error } = await supabase.from("learners").select("id, name, klank_child_levels(language, level, suggestion_snoozed_at)").order("created_at");
  if (error) throw error;
  return (data ?? []).map((l) => {
    const rows = (l.klank_child_levels ?? []) as { language: KlankLang; level: number; suggestion_snoozed_at: number }[];
    const of = (lang: KlankLang) => rows.find((r) => r.language === lang);
    return {
      id: l.id as string,
      name: l.name as string,
      levels: { af: of("af")?.level ?? 1, en: of("en")?.level ?? 1 },
      snoozed: { af: of("af")?.suggestion_snoozed_at ?? 0, en: of("en")?.suggestion_snoozed_at ?? 0 },
    };
  });
}

/** A child's sessions, newest first. */
export async function klankSessions(supabase: SupabaseClient, learnerId: string, limit = 200): Promise<KlankSessionRow[]> {
  const { data, error } = await supabase
    .from("klank_sessions")
    .select("id, language, level, finished_at, games, rounds, first_try, pct, seconds, practise")
    .eq("learner_id", learnerId)
    .order("finished_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as KlankSessionRow[];
}

/** The highest published Klankavontuur level. */
export async function maxKlankLevel(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase.from("klank_levels").select("level").eq("status", "published");
  return Math.max(1, ...(data ?? []).map((r) => r.level as number));
}

/** Per "af1", "en2" …: what the games need from earlier sessions. */
export function sessionState(sessions: KlankSessionRow[]) {
  const history: Record<string, number[]> = {};
  const lastGames: Record<string, string[]> = {};
  const practise: Record<string, string[]> = {};
  const seen: Record<string, number> = {};
  // Oldest first, so the newest ends up last in the history.
  for (const s of [...sessions].reverse()) {
    const key = `${s.language}${s.level}`;
    (history[key] ??= []).push(s.pct);
    // The main games: everything between the warm-up and the fun finish.
    lastGames[key] = s.games.slice(1, -1).map((g) => g.id);
  }
  // Missed items from the three latest sessions per language and level.
  for (const s of sessions) {
    const key = `${s.language}${s.level}`;
    if ((seen[key] = (seen[key] ?? 0) + 1) > 3) continue;
    practise[key] = [...new Set([...(practise[key] ?? []), ...s.practise])].slice(0, 30);
  }
  for (const key of Object.keys(history)) history[key] = history[key].slice(-10);
  return { history, lastGames, practise };
}

/** All "right first time" percentages at one language and level, oldest first (for the level-up rule). */
export const pctsAt = (sessions: KlankSessionRow[], lang: KlankLang, level: number) =>
  sessions
    .filter((s) => s.language === lang && s.level === level)
    .map((s) => s.pct)
    .reverse();

/** May this child play now, and is it the free session? (The database decides; only for the caller's own child.) */
export async function klankMayPlay(supabase: SupabaseClient, learnerId: string): Promise<{ may_play: boolean; has_access: boolean; trial: boolean }> {
  const { data, error } = await supabase.rpc("klank_may_play", { p_learner_id: learnerId }).single<{ may_play: boolean; has_access: boolean; trial: boolean }>();
  if (error || !data) return { may_play: false, has_access: false, trial: false };
  return data;
}

/** True when this account may use Klankavontuur at all: staff always; parents once the owner has opened it. */
export async function klankOpenFor(supabase: SupabaseClient, staff: boolean): Promise<boolean> {
  if (staff) return true;
  const { data } = await supabase.rpc("my_access").single<{ klank_open: boolean }>();
  return Boolean(data?.klank_open);
}
