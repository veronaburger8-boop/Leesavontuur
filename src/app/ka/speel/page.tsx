import "@/components/klank/klank.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { klankChildren, klankOpenFor } from "@/lib/klank/children";
import { klankHref } from "@/lib/klank/load";
import { klankText } from "@/lib/klank/text";

export const metadata = { title: "Speel" };

/** "Who's playing today?": the family's children, for the child to pick. Until the owner opens Klankavontuur only staff can play. */
export default async function KlankWhoPlays() {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(await klankHref("/speel"))}`);
  if (!(await klankOpenFor(session.supabase, isStaff(session.profile)))) redirect(await klankHref("/"));
  const [children, locale] = await Promise.all([klankChildren(session.supabase), getLocale()]);
  const t = klankText[locale];
  // No child yet: straight to the parent page to add one.
  if (!children.length) redirect(`${await klankHref("/ouers")}#add`);
  const hrefs = await Promise.all(children.map((c) => klankHref(`/speel/${c.id}`)));
  return (
    <div className="klank-app">
      <header>
        <h1 className="brand">Klankavontuur</h1>
        <Link className="button small" href={await klankHref("/ouers")}>
          {t.toParents}
        </Link>
      </header>
      <main>
        <div className="panel center">
          <h2 className="hero" style={{ fontFamily: "var(--display)", fontSize: 32 }}>
            {t.whoPlays}
          </h2>
          {children.length ? (
            <div className="kids">
              {children.map((c, i) => (
                <Link key={c.id} className="kid" href={hrefs[i]}>
                  <span className="ic" aria-hidden="true">
                    {i === 0 ? "🦁" : "🐘"}
                  </span>
                  {c.name}
                </Link>
              ))}
            </div>
          ) : (
            <p>{t.noChildren}</p>
          )}
        </div>
      </main>
    </div>
  );
}
