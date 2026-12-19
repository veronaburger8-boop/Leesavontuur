"use server";

import { redirect } from "next/navigation";
import type { KlankSessionResult } from "@/components/klank/engine";
import { getSession, requireParent } from "@/lib/auth";
import { klankSessions, maxKlankLevel, pctsAt } from "@/lib/klank/children";
import { klankHref, klankUrl } from "@/lib/klank/load";
import { stopCardPayments } from "@/lib/card-provider";
import { moveToBundle, startCardCheckout } from "@/lib/checkout";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f-]{36}$/;
const lang = (v: unknown) => (v === "en" ? "en" : v === "af" ? "af" : null);
const int = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null);

/**
 * Saves a finished session for the parent report. Allowed in child mode (the
 * child is playing). The database checks that the child is the caller's own and
 * works out the totals itself.
 */
export async function saveKlankSession(learnerId: string, result: KlankSessionResult): Promise<boolean> {
  const session = await getSession();
  if (!session || !UUID.test(learnerId)) return false;
  const language = lang(result?.lang);
  const level = int(result?.level, 1, 9);
  if (!language || !level || !Array.isArray(result.games) || result.games.length < 1 || result.games.length > 10) return false;
  const games = [];
  for (const g of result.games) {
    const rounds = int(g?.rounds, 0, 100);
    const first = int(g?.first, 0, 100);
    const secs = int(g?.secs, 0, 7200);
    if (typeof g?.id !== "string" || rounds === null || first === null || first > rounds || secs === null || !Array.isArray(g.miss)) return false;
    games.push({ id: g.id, rounds, first, secs, miss: g.miss.filter((m) => typeof m === "string").slice(0, 20).map((m) => m.slice(0, 40)) });
  }
  const { error } = await session.supabase.rpc("record_klank_session", { p_learner_id: learnerId, p_language: language, p_level: level, p_games: games });
  return !error;
}

/** Words a child built in Beat the Clock that are not on the word list. Only the words are kept, nothing about the child. */
export async function recordKlankUnknown(language: unknown, level: unknown, words: unknown): Promise<void> {
  const session = await getSession();
  const l = lang(language);
  const lv = int(level, 1, 9);
  if (!session || !l || !lv || !Array.isArray(words)) return;
  const list = words.filter((w): w is string => typeof w === "string" && w.length <= 20).slice(0, 20);
  if (list.length) await session.supabase.rpc("record_klank_unknown", { p_language: l, p_level: lv, p_words: list });
}

async function parentPage() {
  const href = await klankHref("/ouers");
  const session = await requireParent(href);
  return { ...session, href };
}

/** The parent sets a child's level in one language. */
export async function setKlankLevel(formData: FormData) {
  const { supabase, href } = await parentPage();
  const learnerId = String(formData.get("learner") ?? "");
  const language = lang(formData.get("language"));
  const level = Number(formData.get("level"));
  const max = await maxKlankLevel(supabase);
  if (!UUID.test(learnerId) || !language || !Number.isInteger(level) || level < 1 || level > max) redirect(`${href}?error=1`);
  const { error } = await supabase
    .from("klank_child_levels")
    .upsert({ learner_id: learnerId, language, level, suggestion_snoozed_at: 0 }, { onConflict: "learner_id,language" });
  redirect(error ? `${href}?error=1` : `${href}?saved=1`);
}

/** The parent answers the level-up suggestion: move up, or not yet (asked again after three new sessions). */
export async function answerLevelUp(formData: FormData) {
  const { supabase, href } = await parentPage();
  const learnerId = String(formData.get("learner") ?? "");
  const language = lang(formData.get("language"));
  const level = Number(formData.get("level"));
  if (!UUID.test(learnerId) || !language || !Number.isInteger(level)) redirect(`${href}?error=1`);
  const row =
    formData.get("answer") === "yes"
      ? { learner_id: learnerId, language, level: Math.min(level + 1, await maxKlankLevel(supabase)), suggestion_snoozed_at: 0 }
      : { learner_id: learnerId, language, level, suggestion_snoozed_at: pctsAt(await klankSessions(supabase, learnerId), language!, level).length };
  const { error } = await supabase.from("klank_child_levels").upsert(row, { onConflict: "learner_id,language" });
  redirect(error ? `${href}?error=1` : `${href}?saved=1`);
}

/** Adds a child (first name only), for families who start with Klankavontuur. At most two children per family. */
export async function addKlankChild(formData: FormData) {
  const { supabase, href } = await parentPage();
  const name = String(formData.get("name") ?? "").trim();
  if (formData.get("consent") !== "yes") redirect(`${href}?error=consent#add`);
  if (name.length < 1 || name.length > 40) redirect(`${href}?error=name#add`);
  const { error } = await supabase.rpc("create_learner", { p_name: name, p_grade: null, p_level_af: 1, p_level_en: 1 });
  redirect(error ? `${href}?error=${/learner_limit/.test(error.message) ? "limit" : "1"}#add` : `${href}?added=1`);
}

/** Starts paying for Klankavontuur (R99) or both products (R169), through Paystack. */
export async function beginKlankCheckout(formData: FormData) {
  const { user, href } = await parentPage();
  const product = formData.get("product") === "bundle" ? "bundle" : "klank";
  const result = await startCardCheckout(user, product, `${await klankUrl("/ouers")}?paid=1`);
  if ("url" in result) redirect(result.url);
  redirect(result.error === "paid" ? href : `${href}?error=${result.error === "card_off" ? "card" : "1"}#pay`);
}

/** A family paying R99 for Leesavontuur adds Klankavontuur (or the other way round): open now, R169 from the next payment date. */
export async function moveToBothProducts() {
  const { user, href } = await parentPage();
  const start = await moveToBundle(user.id);
  redirect(start ? `${href}?bundle=${encodeURIComponent(start.slice(0, 10))}#pay` : `${href}?error=1#pay`);
}

/** Cancels the card subscription (no more charges); access lasts until the end of the paid month. */
export async function cancelKlankSubscription(formData: FormData) {
  const { user, href } = await parentPage();
  if (formData.get("confirm") !== "yes") redirect(`${href}#pay`);
  if (!(await stopCardPayments(user.id))) redirect(`${href}?error=cancel#pay`);
  await createAdminClient()
    .from("subscriptions")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("parent_id", user.id);
  redirect(`${href}?cancelled=1#pay`);
}
