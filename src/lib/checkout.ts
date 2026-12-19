import "server-only";
import { randomUUID } from "node:crypto";
import { createSubscription, disableSubscription, ensureCustomer, ensurePlan, nextPaymentDate, paystackConfig, type Product, startCheckout } from "@/lib/paystack";
import { GRACE_DAYS } from "@/lib/paid-until";
import { createAdminClient } from "@/lib/supabase/admin";

// Starting and changing card subscriptions. Only the server writes
// subscriptions (parents can't give themselves access). Server-only on
// purpose: these take a family's id, so they must never be callable from a browser.

export type CheckoutResult = { url: string } | { error: "paid" | "failed" | "card_off" };

/**
 * Where to send the parent to start paying for a product: Paystack's payment
 * page (Leesavontuur also works through PayFast, Klankavontuur and both only
 * through Paystack).
 */
export async function startCardCheckout(user: { id: string; email?: string | null }, product: Product, returnUrl: string): Promise<CheckoutResult> {
  const admin = createAdminClient();
  const { data: current } = await admin.from("subscriptions").select("status, paid_until, reference, provider, product").eq("parent_id", user.id).maybeSingle();
  const paidUp = current?.paid_until && new Date(current.paid_until) > new Date();
  if (current?.status === "active" && current.provider && paidUp) return { error: "paid" };

  const paystack = paystackConfig();
  if (paystack) {
    try {
      const [plan, customer] = await Promise.all([ensurePlan(paystack, product), ensureCustomer(paystack, user.email ?? "")]);
      const { error } = await admin.from("subscriptions").upsert(
        {
          parent_id: user.id,
          status: current?.status === "active" ? "active" : "pending",
          paystack_customer: customer,
          // While nothing is paid, remember what the parent chose; a paid-up family keeps its product until the payment arrives.
          ...(paidUp ? {} : { product }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "parent_id" },
      );
      if (error) throw error;
      const url = await startCheckout(paystack, {
        email: user.email ?? "",
        plan,
        // Paystack needs a new reference for every payment attempt.
        reference: `LA-${randomUUID()}`,
        callbackUrl: returnUrl,
        parentId: user.id,
        product,
      });
      return { url };
    } catch {
      return { error: "failed" };
    }
  }
  if (product !== "lees") return { error: "card_off" };

  // PayFast (Leesavontuur only). The same family keeps its reference, so a payment for an earlier attempt still finds them.
  const reference = current?.reference ?? `LA-${randomUUID()}`;
  const { error } = await admin
    .from("subscriptions")
    .upsert({ parent_id: user.id, status: current?.status === "active" ? "active" : "pending", reference, updated_at: new Date().toISOString() }, { onConflict: "parent_id" });
  if (error) return { error: "failed" };
  return { url: `/parent/subscription/checkout?ref=${encodeURIComponent(reference)}` };
}

/** True when the family pays one product by card through Paystack and can move to both (from the next payment date). */
export function canMoveToBundle(sub: { status: string; provider: string | null; product: string; paystack_subscription: string | null; paid_until: string | null } | null): boolean {
  return Boolean(
    sub &&
      sub.status === "active" &&
      sub.provider === "paystack" &&
      sub.paystack_subscription &&
      sub.product !== "bundle" &&
      sub.paid_until &&
      new Date(sub.paid_until) > new Date(),
  );
}

/**
 * Moves a family that pays R99 for one product to both products (owner's
 * decision): the other product opens straight away, and the card is charged
 * R169 from the next payment date instead of R99. Returns the date the R169
 * starts, or null when it couldn't be done (nothing is changed then).
 */
export async function moveToBundle(parentId: string): Promise<string | null> {
  const paystack = paystackConfig();
  if (!paystack) return null;
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, provider, product, paid_until, paystack_customer, paystack_subscription, paystack_email_token")
    .eq("parent_id", parentId)
    .maybeSingle();
  if (!canMoveToBundle(sub) || !sub?.paystack_customer || !sub.paystack_email_token) return null;

  // The old plan's next charge date; otherwise the end of the paid month (without the grace days).
  const fallback = new Date(new Date(sub.paid_until!).getTime() - GRACE_DAYS * 86_400_000);
  let start = (await nextPaymentDate(paystack, sub.paystack_subscription!)) ?? fallback.toISOString();
  if (new Date(start) <= new Date()) start = new Date(Date.now() + 86_400_000).toISOString();

  let created: { code: string; token: string };
  try {
    created = await createSubscription(paystack, { customer: sub.paystack_customer, plan: await ensurePlan(paystack, "bundle"), startDate: start });
  } catch {
    return null;
  }
  // Stop the R99 first; if that fails, undo the new R169 so the card is never charged twice.
  if (!(await disableSubscription(paystack, sub.paystack_subscription!, sub.paystack_email_token))) {
    await disableSubscription(paystack, created.code, created.token);
    return null;
  }
  const { error } = await admin
    .from("subscriptions")
    .update({ product: "bundle", paystack_subscription: created.code, paystack_email_token: created.token, updated_at: new Date().toISOString() })
    .eq("parent_id", parentId);
  return error ? null : start;
}
