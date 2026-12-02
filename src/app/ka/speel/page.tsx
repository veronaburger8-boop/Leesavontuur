import { redirect } from "next/navigation";
import { KlankPlayer } from "@/components/klank/player";
import { getSession, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { klankHref, loadKlankPayload } from "@/lib/klank/load";

export const metadata = { title: "Speel" };

/** The games. Until the launch (billing, handover step 4) only staff can play, to test them. */
export default async function KlankPlay() {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(await klankHref("/speel"))}`);
  if (!isStaff(session.profile)) redirect(await klankHref("/"));
  const [payload, locale] = await Promise.all([loadKlankPayload(session.supabase), getLocale()]);
  return <KlankPlayer payload={payload} lang={locale} />;
}
