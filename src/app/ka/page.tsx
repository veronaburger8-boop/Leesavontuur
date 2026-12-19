import Link from "next/link";
import "@/components/klank/klank.css";
import { getSession, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { klankHref } from "@/lib/klank/load";
import { createAdminClient } from "@/lib/supabase/admin";
import { logOut } from "@/app/actions";

/** True once the owner has opened Klankavontuur to parents (visitors can't read the setting themselves). */
async function isKlankOpen(): Promise<boolean> {
  try {
    const { data } = await createAdminClient().from("app_settings").select("value").eq("key", "klank_open").maybeSingle();
    return Number(data?.value) === 1;
  } catch {
    return false;
  }
}

const text = {
  af: {
    tag: "Speel met klanke, letters en woorde",
    soon: "Klankavontuur kom binnekort: speletjies wat jong kinders hul klanke leer, in Afrikaans en Engels, as voorbereiding vir Leesavontuur.",
    open: "Speletjies wat jong kinders hul klanke leer, in Afrikaans en Engels: 'n goeie voorbereiding vir Leesavontuur. Elke kind se eerste sessie is gratis; daarna R99 per gesin per maand, of R169 saam met Leesavontuur.",
    signUp: "Begin gratis",
    play: "Speel",
    logIn: "Teken in",
    parents: "Vir ouers",
    signedIn: "Jy is ingeteken as",
    logOut: "Teken uit",
    lees: "Ken jou kind al die klanke? Gaan na Leesavontuur",
  },
  en: {
    tag: "Play with sounds, letters and words",
    soon: "Klankavontuur is coming soon: games that teach young children their sounds, in Afrikaans and English, to get ready for Leesavontuur.",
    open: "Games that teach young children their sounds, in Afrikaans and English: good preparation for Leesavontuur. Each child's first session is free; then R99 per family per month, or R169 together with Leesavontuur.",
    signUp: "Start free",
    play: "Play",
    logIn: "Log in",
    parents: "For parents",
    signedIn: "You are signed in as",
    logOut: "Log out",
    lees: "Does your child already know the sounds? Go to Leesavontuur",
  },
};

/** Klankavontuur's front page. Until the owner opens it, only staff can play. */
export default async function KlankHome() {
  const [session, locale, open] = await Promise.all([getSession(), getLocale(), isKlankOpen()]);
  const t = text[locale];
  const staff = session ? isStaff(session.profile) : false;
  const speel = await klankHref("/speel");
  const ouers = await klankHref("/ouers");
  return (
    <div className="klank-app">
      <header>
        <h1 className="brand">
          Klankavontuur<small>{t.tag}</small>
        </h1>
      </header>
      <main>
        <div className="panel center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/klank/images/train.webp" alt="" width={220} height={220} style={{ maxWidth: "60%", height: "auto" }} />
          <p style={{ fontSize: 20 }}>{open ? t.open : t.soon}</p>
          {session && (staff || open) ? (
            <div className="prow" style={{ justifyContent: "center" }}>
              <Link className="button primary big" href={speel}>
                {t.play}
              </Link>
              <Link className="button" href={ouers}>
                {t.parents}
              </Link>
            </div>
          ) : !session ? (
            <div className="prow" style={{ justifyContent: "center" }}>
              {open && (
                <Link className="button primary big" href={`/signup?next=${encodeURIComponent(ouers)}`}>
                  {t.signUp}
                </Link>
              )}
              <Link className="button" href={`/login?next=${encodeURIComponent(ouers)}`}>
                {t.logIn}
              </Link>
            </div>
          ) : null}
          <p style={{ marginTop: 24 }}>
            <a href="https://www.leesavontuur.co.za">{t.lees}</a>
          </p>
          {session && (
            <form action={logOut} style={{ marginTop: 16 }}>
              <p className="sub" style={{ margin: "0 0 8px" }}>
                {t.signedIn} {session.user.email}
              </p>
              <button className="small" type="submit">
                {t.logOut}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
