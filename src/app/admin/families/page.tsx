import { requireStaff } from "@/lib/auth";
import { cardProvider } from "@/lib/card-provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { eftReference } from "@/lib/paid-until";
import { markEftPaid, saveEftDetails, saveSupportGroup, setBilling, setCardPayments, setKlankOpen, setPaidUntil, setPilot } from "./actions";

export const metadata = { title: "Families" };

interface Sub {
  parent_id: string;
  status: string;
  pilot: boolean;
  paid_until: string | null;
  product: string | null;
}

const when = (s: string | null) =>
  s ? new Date(s).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }) : "–";

/**
 * Charging on/off, and each family's subscription. Children's names are not
 * shown here: only how many children a family has.
 */
export default async function FamiliesPage({ searchParams }: PageProps<"/admin/families">) {
  const { profile } = await requireStaff();
  const sp = await searchParams;
  if (profile.role !== "admin")
    return (
      <section className="panel">
        <h1>Families</h1>
        <p>Only the admin can see families and payments.</p>
      </section>
    );
  const admin = createAdminClient();
  const [{ data: setting }, { data: parents }, { data: users }, { data: learners }, { data: subs }, { data: events }, { data: cardSetting }, { data: eft }, { data: group }, { data: klankSetting }, { data: contacts }] = await Promise.all([
    admin.from("app_settings").select("value").eq("key", "billing_on").single(),
    admin.from("profiles").select("id, display_name, role, created_at").order("created_at", { ascending: false }),
    admin.auth.admin.listUsers({ perPage: 1000 }),
    admin.from("learners").select("parent_id"),
    admin.from("subscriptions").select("parent_id, status, pilot, paid_until, product"),
    admin.from("payment_events").select("parent_id, payment_status, amount_cents, received_at").order("received_at", { ascending: false }).limit(20),
    admin.from("app_settings").select("value").eq("key", "card_payments").maybeSingle(),
    admin.from("eft_details").select("bank, account_name, account_number, branch_code, account_type").eq("id", 1).maybeSingle(),
    admin.from("support_group").select("invite_link").eq("id", 1).maybeSingle(),
    admin.from("app_settings").select("value").eq("key", "klank_open").maybeSingle(),
    admin.from("parent_contacts").select("parent_id, phone, wants_group"),
  ]);
  const contactOf = new Map((contacts ?? []).map((c) => [c.parent_id, c]));
  const joiners = (contacts ?? []).filter((c) => c.wants_group);
  const cardOn = Number(cardSetting?.value) === 1;
  const isoDay = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" }) : "");
  const billingOn = Number(setting?.value) === 1;
  const email = new Map((users?.users ?? []).map((u) => [u.id, u.email ?? ""]));
  const children = (id: string) => (learners ?? []).filter((l) => l.parent_id === id).length;
  const subOf = new Map(((subs ?? []) as Sub[]).map((s) => [s.parent_id, s]));
  const provider = cardProvider();
  const live = provider.live;
  const families = parents ?? [];
  const paying = families.filter((p) => {
    const s = subOf.get(p.id);
    return s?.paid_until && new Date(s.paid_until) > new Date() && !s.pilot;
  }).length;

  return (
    <>
      <section className="panel">
        <h1>Families</h1>
        {sp.saved && <p className="message ok">Saved.</p>}
        {sp.error && <p className="message error">{sp.error === "confirm" ? "Tick the box to confirm." : sp.error === "link" ? "That isn't a WhatsApp group invite link. It should start with https://chat.whatsapp.com/" : "Something went wrong."}</p>}
        <p>
          {families.length} families · {paying} paying · {families.filter((p) => subOf.get(p.id)?.pilot).length} pilot families
        </p>
        <p className={`message ${live ? "ok" : "info"}`}>
          Card payments go through {provider.name}: {live ? "live (real payments)." : `practice mode (test payments): no real money is taken. Put the live key in Vercel when your ${provider.name} account is approved.`}
        </p>
        <h2>Charging</h2>
        {billingOn ? (
          <>
            <p className="message ok">Charging is ON: every child gets one free lesson; then the family needs a subscription (pilot families stay free).</p>
            <form action={setBilling}>
              <input type="hidden" name="on" value="0" />
              <button type="submit">Switch charging off (everything free)</button>
            </form>
          </>
        ) : (
          <>
            <p className="message info">Charging is OFF (the pilot): everything is free for everyone.</p>
            <p className="sub">Before switching on: mark the pilot families below, and give them at least 14 days&apos; notice (terms of use).</p>
            <form action={setBilling} className="form">
              <input type="hidden" name="on" value="1" />
              <label className="check">
                <input type="checkbox" name="confirm" value="yes" required />
                <span>I have told the pilot families at least 14 days ago, and marked the families who stay free.</span>
              </label>
              <div>
                <button className="primary" type="submit">
                  Switch charging on
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <section className="panel" id="klank">
        <h2>Klankavontuur</h2>
        {Number(klankSetting?.value) === 1 ? (
          <>
            <p className="message ok">Klankavontuur is OPEN to parents: each child gets one free session, then the family needs Klankavontuur (R99) or both (R169).</p>
            <form action={setKlankOpen}>
              <input type="hidden" name="on" value="0" />
              <button type="submit">Close Klankavontuur (staff only)</button>
            </form>
          </>
        ) : (
          <>
            <p className="message info">Klankavontuur is CLOSED: only you (staff) can play. Parents see &quot;coming soon&quot;.</p>
            <form action={setKlankOpen} className="form">
              <input type="hidden" name="on" value="1" />
              <label className="check">
                <input type="checkbox" name="confirm" value="yes" required />
                <span>I have tried the games, the free session and a payment, and want parents to start using Klankavontuur.</span>
              </label>
              <div>
                <button className="primary" type="submit">
                  Open Klankavontuur to parents
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <section className="panel" id="eft">
        <h2>How parents pay</h2>
        <h3>Bank transfer (EFT)</h3>
        <p className="sub">
          Parents see these details on their Subscription page, with their own reference. When an R99 payment arrives in your bank account, find the family by its
          reference below and click <strong>+1 month</strong>.
        </p>
        <form action={saveEftDetails} className="form" style={{ maxWidth: 560 }}>
          {(
            [
              ["bank", "Bank", eft?.bank],
              ["account_name", "Account holder", eft?.account_name],
              ["account_number", "Account number", eft?.account_number],
              ["branch_code", "Branch code", eft?.branch_code],
              ["account_type", "Account type (e.g. Cheque)", eft?.account_type],
            ] as const
          ).map(([name, label, value]) => (
            <div key={name} className="field">
              <label htmlFor={`eft-${name}`}>{label}</label>
              <input id={`eft-${name}`} name={name} type="text" defaultValue={value ?? ""} autoComplete="off" />
            </div>
          ))}
          <div>
            <button className="primary" type="submit">
              Save banking details
            </button>
          </div>
        </form>
        <h3 style={{ marginTop: 22 }}>Card ({provider.name})</h3>
        <p className={`message ${cardOn ? "ok" : "info"}`}>
          {cardOn ? `Parents can pay by card (charged monthly through ${provider.name}).` : `Card payments are hidden from parents (switch on to test, or once ${provider.name} has approved you).`}
        </p>
        <form action={setCardPayments}>
          <input type="hidden" name="on" value={cardOn ? "0" : "1"} />
          <button type="submit">{cardOn ? "Hide card payments" : "Show card payments"}</button>
        </form>
      </section>

      <section className="panel" id="whatsapp">
        <h2>WhatsApp support group</h2>
        <p className="sub">
          Paste your group&apos;s invite link (WhatsApp → the group → group name → <strong>Invite via link</strong> → <strong>Copy link</strong>). Parents then get a &quot;Join on WhatsApp&quot; button
          and can give their number. Leave it empty to hide the group from parents.
        </p>
        <form action={saveSupportGroup} className="row">
          <label className="sr-only" htmlFor="wa-link">
            Invite link
          </label>
          <input id="wa-link" name="link" type="url" defaultValue={group?.invite_link ?? ""} placeholder="https://chat.whatsapp.com/…" autoComplete="off" style={{ flex: 1, minWidth: 260 }} />
          <button className="primary" type="submit">
            Save link
          </button>
        </form>
        <p style={{ marginTop: 14 }}>
          {joiners.length} {joiners.length === 1 ? "parent wants" : "parents want"} to join · {(contacts ?? []).filter((c) => c.phone).length} gave a phone number (see the WhatsApp column below).
        </p>
      </section>

      <section className="panel">
        <h2>All families</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Children</th>
                <th>Joined</th>
                <th>Subscription</th>
                <th>Paid until</th>
                <th>Pilot family</th>
                <th>EFT reference</th>
                <th>EFT payment</th>
                <th>WhatsApp</th>
              </tr>
            </thead>
            <tbody>
              {families.map((p) => {
                const s = subOf.get(p.id);
                return (
                  <tr key={p.id}>
                    <td>
                      {email.get(p.id)}
                      {(p.display_name || p.role !== "parent") && (
                        <span className="sub" style={{ display: "block", margin: 0 }}>
                          {[p.display_name, p.role !== "parent" ? p.role : null].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </td>
                    <td>{children(p.id)}</td>
                    <td>{when(p.created_at)}</td>
                    <td>
                      {s?.status && s.status !== "none" ? s.status : "–"}
                      {s?.status && s.status !== "none" && s.product && (
                        <span className="sub" style={{ display: "block", margin: 0 }}>
                          {s.product === "bundle" ? "Lees + Klank" : s.product === "klank" ? "Klankavontuur" : "Leesavontuur"}
                        </span>
                      )}
                    </td>
                    <td>{when(s?.paid_until ?? null)}</td>
                    <td>
                      <form action={setPilot}>
                        <input type="hidden" name="parent" value={p.id} />
                        <input type="hidden" name="pilot" value={s?.pilot ? "0" : "1"} />
                        <button className={`small${s?.pilot ? " primary" : ""}`} type="submit" aria-label={`${s?.pilot ? "Remove pilot" : "Make pilot family"}: ${email.get(p.id)}`}>
                          {s?.pilot ? "✓ Pilot" : "Make pilot"}
                        </button>
                      </form>
                    </td>
                    <td>
                      <strong>{eftReference(p.id)}</strong>
                    </td>
                    <td>
                      <form action={markEftPaid}>
                        <input type="hidden" name="parent" value={p.id} />
                        <button className="small primary" type="submit" aria-label={`+1 month (EFT received): ${email.get(p.id)}`}>
                          +1 month
                        </button>
                      </form>
                      <form action={setPaidUntil} className="row" style={{ marginTop: 6, gap: 6 }}>
                        <input type="hidden" name="parent" value={p.id} />
                        <label className="sr-only" htmlFor={`until-${p.id}`}>
                          Paid until: {email.get(p.id)}
                        </label>
                        <input id={`until-${p.id}`} type="date" name="until" defaultValue={isoDay(s?.paid_until ?? null)} style={{ width: "auto", padding: "4px 6px", fontSize: 14 }} />
                        <button className="small" type="submit" aria-label={`Set paid-until date: ${email.get(p.id)}`}>
                          Set
                        </button>
                      </form>
                    </td>
                    <td>
                      {contactOf.get(p.id)?.wants_group && <span style={{ display: "block" }}>✓ wants to join</span>}
                      {contactOf.get(p.id)?.phone ? (
                        <a href={`https://wa.me/${contactOf.get(p.id)!.phone!.slice(1)}`} target="_blank" rel="noopener noreferrer">
                          {contactOf.get(p.id)!.phone}
                        </a>
                      ) : (
                        !contactOf.get(p.id)?.wants_group && "–"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Latest payments</h2>
        {(events ?? []).length === 0 ? (
          <p className="sub">No payments yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Family</th>
                  <th>Status</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {(events ?? []).map((e, i) => (
                  <tr key={i}>
                    <td>{when(e.received_at)}</td>
                    <td>{e.parent_id ? email.get(e.parent_id) : "–"}</td>
                    <td>{e.payment_status}</td>
                    <td>{e.amount_cents === null ? "–" : `R${(e.amount_cents / 100).toFixed(2)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
