import Link from "next/link";
import { Message } from "@/components/message";
import { requireAccount, safeNext } from "@/lib/auth";
import { getLocale, translator } from "@/lib/i18n";
import { logOut } from "@/app/actions";
import { unlockWithPassword, unlockWithPin } from "./actions";
import { headers } from "next/headers";

export const metadata = { title: "Parent area", robots: { index: false, follow: false } };

/** Opens the parent area again after a child has used the device. */
export default async function UnlockPage({ searchParams }: PageProps<"/unlock">) {
  const { supabase, user } = await requireAccount("/unlock");
  const [{ next, error }, locale, { data: hasPin }] = await Promise.all([searchParams, getLocale(), supabase.rpc("has_parent_pin")]);
  const t = translator(locale);
  const klank = (await headers()).get("x-site") === "klank";
  const target = safeNext(typeof next === "string" ? next : undefined);
  return (
    <main>
      <section className="panel">
        <h1>{t("unlockTitle")} 🔒</h1>
        <p>{hasPin ? t("unlockIntro") : t("unlockIntroPassword")}</p>
        <Message kind="error">
          {error === "pin" ? t("wrongPin") : error === "locked" ? t("pinLocked") : error === "password" ? t("wrongPassword") : null}
        </Message>
        {hasPin ? (
          <form action={unlockWithPin} className="form">
            <input type="hidden" name="next" value={target} />
            <div className="field">
              <label htmlFor="pin">{t("pin")}</label>
              <input id="pin" name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" required autoFocus style={{ maxWidth: 180, fontSize: 28, letterSpacing: 8 }} />
            </div>
            <div className="row">
              <button className="primary" type="submit">
                {t("unlock")}
              </button>
              <Link className="button" href={klank ? "/speel" : "/learn"}>
                {t("backToReading")}
              </Link>
            </div>
          </form>
        ) : (
          <form action={unlockWithPassword} className="form">
            <input type="hidden" name="next" value={target} />
            <div className="field">
              <label htmlFor="password">{t("password")}</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
            </div>
            <div className="row">
              <button className="primary" type="submit">
                {t("unlock")}
              </button>
            </div>
          </form>
        )}
        <p className="muted" style={{ marginTop: 24 }}>
          {t("signedInAs")} <strong>{user.email}</strong>. {t("unlockOtherAccount")}
        </p>
        <form action={logOut}>
          <button type="submit">{t("logOut")}</button>
        </form>
      </section>
    </main>
  );
}
