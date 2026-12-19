"use server";

import { redirect } from "next/navigation";
import { requireParent } from "@/lib/auth";
import { stopCardPayments } from "@/lib/card-provider";
import { moveToBundle, startCardCheckout } from "@/lib/checkout";
import { isProduct } from "@/lib/paystack";
import { siteUrl } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Starts a card subscription for Leesavontuur (R99) or both Leesavontuur and
 * Klankavontuur (R169): through Paystack when it is set up, otherwise PayFast
 * (Leesavontuur only).
 */
export async function beginCheckout(formData?: FormData) {
  const { user } = await requireParent("/parent/subscription");
  const chosen = formData?.get("product");
  const product = isProduct(chosen) && chosen !== "klank" ? chosen : "lees";
  const result = await startCardCheckout(user, product, `${await siteUrl()}/parent/subscription?paid=1`);
  if ("url" in result) redirect(result.url);
  redirect(result.error === "paid" ? "/parent/subscription" : "/parent/subscription?error=1");
}

/** A family paying R99 for Leesavontuur adds Klankavontuur: open now, R169 from the next payment date. */
export async function addKlankavontuur() {
  const { user } = await requireParent("/parent/subscription");
  const start = await moveToBundle(user.id);
  redirect(start ? `/parent/subscription?bundle=${encodeURIComponent(start.slice(0, 10))}` : "/parent/subscription?error=1");
}

/** Cancels the card subscription (no more charges); access lasts until the end of the paid month. */
export async function cancelSubscription(formData: FormData) {
  const { user } = await requireParent("/parent/subscription");
  if (formData.get("confirm") !== "yes") redirect("/parent/subscription");
  if (!(await stopCardPayments(user.id))) redirect("/parent/subscription?error=cancel");
  await createAdminClient()
    .from("subscriptions")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("parent_id", user.id);
  redirect("/parent/subscription?cancelled=1");
}
