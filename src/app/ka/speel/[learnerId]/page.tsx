import { notFound, redirect } from "next/navigation";
import { KlankPlayer } from "@/components/klank/player";
import { getSession, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { klankChildren, klankSessions, sessionState } from "@/lib/klank/children";
import { klankHref, loadKlankPayload } from "@/lib/klank/load";

export const metadata = { title: "Speel" };

/** One child's games, at the levels the parent chose, with sessions saved for the parent report. */
export default async function KlankChildPlay({ params }: PageProps<"/ka/speel/[learnerId]">) {
  const { learnerId } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(await klankHref(`/speel/${learnerId}`))}`);
  if (!isStaff(session.profile)) redirect(await klankHref("/"));
  const children = await klankChildren(session.supabase);
  const child = children.find((c) => c.id === learnerId);
  if (!child) notFound();
  const [payload, sessions, locale] = await Promise.all([loadKlankPayload(session.supabase), klankSessions(session.supabase, child.id), getLocale()]);
  return (
    <KlankPlayer
      payload={payload}
      lang={locale}
      child={{ id: child.id, name: child.name, levels: child.levels, ...sessionState(sessions) }}
      chooseHref={await klankHref("/speel")}
    />
  );
}
