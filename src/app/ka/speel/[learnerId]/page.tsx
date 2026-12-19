import { notFound, redirect } from "next/navigation";
import { KlankPlayer } from "@/components/klank/player";
import { getSession, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { KlankLocked } from "@/components/klank/locked";
import { klankChildren, klankMayPlay, klankOpenFor, klankSessions, sessionState } from "@/lib/klank/children";
import { klankHref, loadKlankPayload } from "@/lib/klank/load";

export const metadata = { title: "Speel" };

/**
 * One child's games, at the levels the parent chose, with sessions saved for
 * the parent report. Without a subscription a child plays one free session;
 * after that the parent is asked to subscribe.
 */
export default async function KlankChildPlay({ params }: PageProps<"/ka/speel/[learnerId]">) {
  const { learnerId } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(await klankHref(`/speel/${learnerId}`))}`);
  if (!(await klankOpenFor(session.supabase, isStaff(session.profile)))) redirect(await klankHref("/"));
  const children = await klankChildren(session.supabase);
  const child = children.find((c) => c.id === learnerId);
  if (!child) notFound();
  const [may, locale] = await Promise.all([klankMayPlay(session.supabase, child.id), getLocale()]);
  if (!may.may_play) return <KlankLocked name={child.name} locale={locale} parentsHref={await klankHref("/ouers")} chooseHref={await klankHref("/speel")} />;
  const [payload, sessions] = await Promise.all([loadKlankPayload(session.supabase), klankSessions(session.supabase, child.id)]);
  return (
    <KlankPlayer
      payload={payload}
      lang={locale}
      child={{ id: child.id, name: child.name, levels: child.levels, ...sessionState(sessions) }}
      chooseHref={await klankHref("/speel")}
      trial={may.trial}
    />
  );
}
