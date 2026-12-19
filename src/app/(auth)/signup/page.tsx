import Link from "next/link";
import { Message } from "@/components/message";
import { getLocale, translator } from "@/lib/i18n";
import { supportGroupOpen } from "@/lib/support-group";
import { signUp } from "../actions";
import { headers } from "next/headers";

export const metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const [{ error, detail, sent, next }, locale, groupOpen] = await Promise.all([searchParams, getLocale(), supportGroupOpen()]);
  const t = translator(locale);
  const klank = (await headers()).get("x-site") === "klank";
  const errorText =
    error === "privacy"
      ? t("mustAcceptPrivacy")
      : error === "password"
        ? t("passwordTooShort")
        : error === "wait"
          ? t("tooManyRequests")
        : error === "signup"
          ? `${t("signupFailed")} ${typeof detail === "string" ? detail : ""}`
          : null;
  return (
    <main>
      <section className="panel">
        <h1>{t("signUp")}</h1>
        <p className="sub">{t("homeParents")}</p>
        {/* One account for both programs: a Leesavontuur parent just logs in (signing up again sends no email). */}
        {klank && !sent && (
          <p className="message info">
            {t("klankHaveLees")} <Link href="/login">{t("logIn")}</Link>
          </p>
        )}
        <Message kind="error">{errorText}</Message>
        {sent ? (
          <Message kind="ok">{t("checkEmail")}</Message>
        ) : (
          <form action={signUp} className="form">
            {/* Where to go after confirming the email address (Klankavontuur sends parents back to its games). */}
            {typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && <input type="hidden" name="next" value={next} />}
            <div className="field">
              <label htmlFor="name">{t("yourName")}</label>
              <input id="name" name="name" type="text" autoComplete="given-name" maxLength={80} />
            </div>
            <div className="field">
              <label htmlFor="email">{t("email")}</label>
              <input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="field">
              <label htmlFor="password">{t("password")}</label>
              <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required aria-describedby="password-hint" />
              <span className="hint" id="password-hint">
                {t("passwordHint")}
              </span>
            </div>
            <label className="check">
              <input type="checkbox" name="privacy" value="yes" required />
              <span>
                {t("acceptPrivacy")}{" "}
                <Link href="/privacy" target="_blank">
                  {t("privacyPolicy")}
                </Link>
                {" · "}
                <Link href="/terms" target="_blank">
                  {t("termsOfUse")}
                </Link>
              </span>
            </label>
            {groupOpen && (
              <label className="check">
                <input type="checkbox" name="whatsapp" value="yes" />
                <span>{t("waSignup")}</span>
              </label>
            )}
            <div>
              <button className="primary" type="submit">
                {t("signUp")}
              </button>
            </div>
          </form>
        )}
        <p style={{ marginTop: 24 }}>
          {t("haveAccount")} <Link href="/login">{t("logIn")}</Link>
        </p>
      </section>
    </main>
  );
}
