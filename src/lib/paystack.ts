// Paystack (paystack.com): the monthly card subscriptions (Leesavontuur R99,
// Klankavontuur R99, or both for R169). Paystack shows
// the payment page and keeps the card details; it then charges the card every
// month by itself and tells the site through signed notifications (webhooks).
//
// Setting (Vercel → Environment Variables, Sensitive): PAYSTACK_SECRET_KEY,
// "sk_test_…" for practice payments or "sk_live_…" for real ones. When it is
// set, card payments go through Paystack instead of PayFast.

import { createHmac, timingSafeEqual } from "node:crypto";

export type Product = "lees" | "klank" | "bundle";

/** The monthly plans, found in Paystack by name and price (made the first time). */
export const PLANS: Record<Product, { name: string; cents: number }> = {
  lees: { name: "Leesavontuur maandeliks / monthly", cents: 9900 },
  klank: { name: "Klankavontuur maandeliks / monthly", cents: 9900 },
  bundle: { name: "Leesavontuur + Klankavontuur maandeliks / monthly", cents: 16900 },
};
export const isProduct = (v: unknown): v is Product => v === "lees" || v === "klank" || v === "bundle";

/** Leesavontuur's price (also used for bank transfers). */
export const PLAN_NAME = PLANS.lees.name;
export const PRICE_CENTS = PLANS.lees.cents;

/**
 * Which product a successful charge pays for, or null when the amount doesn't
 * match: the product named when the parent started paying, else the family's
 * current product, else what the amount says (R169 = both).
 */
export function productForCharge(amount: number | undefined, named: unknown, current: Product | null): Product | null {
  const candidates: Product[] = [];
  if (isProduct(named)) candidates.push(named);
  if (current) candidates.push(current);
  candidates.push(amount === PLANS.bundle.cents ? "bundle" : "lees");
  for (const c of candidates) if (PLANS[c].cents === amount) return c;
  return null;
}

export interface PaystackConfig {
  secretKey: string;
  live: boolean;
  apiUrl: string;
}

export function paystackConfig(env: Record<string, string | undefined> = process.env): PaystackConfig | null {
  const secretKey = env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) return null;
  return { secretKey, live: secretKey.startsWith("sk_live_"), apiUrl: (env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/$/, "") };
}

/** True when Paystack's notification really comes from Paystack: an HMAC-SHA512 of the raw body with the secret key. */
export function webhookSignatureValid(rawBody: string, signature: string | null, secretKey: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

class PaystackError extends Error {}

async function call<T>(cfg: PaystackConfig, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${cfg.apiUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${cfg.secretKey}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !json?.status) throw new PaystackError(json?.message || `Paystack answered ${res.status}`);
  return json.data as T;
}

/** A monthly plan: found by its name and price, or made the first time. */
export async function ensurePlan(cfg: PaystackConfig, product: Product = "lees"): Promise<string> {
  const { name, cents } = PLANS[product];
  const plans = await call<{ plan_code: string; name: string; amount: number; interval: string; currency: string }[]>(cfg, "GET", "/plan?perPage=100");
  const found = plans.find((p) => p.name === name && p.amount === cents && p.interval === "monthly" && p.currency === "ZAR");
  if (found) return found.plan_code;
  const made = await call<{ plan_code: string }>(cfg, "POST", "/plan", { name, interval: "monthly", amount: cents, currency: "ZAR" });
  return made.plan_code;
}

/** Paystack's customer for this email address (made the first time). */
export async function ensureCustomer(cfg: PaystackConfig, email: string): Promise<string> {
  const customer = await call<{ customer_code: string }>(cfg, "POST", "/customer", { email });
  return customer.customer_code;
}

/** Starts the subscription: Paystack's payment page, where the parent enters their card once. */
export async function startCheckout(
  cfg: PaystackConfig,
  input: { email: string; plan: string; reference: string; callbackUrl: string; parentId: string; product?: Product },
): Promise<string> {
  const product = input.product ?? "lees";
  const data = await call<{ authorization_url: string }>(cfg, "POST", "/transaction/initialize", {
    email: input.email,
    amount: PLANS[product].cents,
    currency: "ZAR",
    plan: input.plan,
    reference: input.reference,
    callback_url: input.callbackUrl,
    metadata: { parent_id: input.parentId, product },
  });
  return data.authorization_url;
}

/** When Paystack will next charge this subscription (ISO date), or null. */
export async function nextPaymentDate(cfg: PaystackConfig, code: string): Promise<string | null> {
  try {
    const sub = await call<{ next_payment_date?: string | null }>(cfg, "GET", `/subscription/${encodeURIComponent(code)}`);
    return sub.next_payment_date ?? null;
  } catch {
    return null;
  }
}

/**
 * A new subscription on another plan for a family that already pays by card
 * (the card they gave last time is used), starting on the given date. Used to
 * move to both products from the next payment date.
 */
export async function createSubscription(cfg: PaystackConfig, input: { customer: string; plan: string; startDate: string }): Promise<{ code: string; token: string }> {
  const sub = await call<{ subscription_code: string; email_token: string }>(cfg, "POST", "/subscription", {
    customer: input.customer,
    plan: input.plan,
    start_date: input.startDate,
  });
  return { code: sub.subscription_code, token: sub.email_token };
}

/** Stops the monthly charges. Returns true when Paystack accepted it. */
export async function disableSubscription(cfg: PaystackConfig, code: string, token: string): Promise<boolean> {
  try {
    await call(cfg, "POST", "/subscription/disable", { code, token });
    return true;
  } catch {
    return false;
  }
}

/** The parts of a Paystack notification the site uses. */
export interface PaystackEvent {
  event: string;
  data: {
    reference?: string;
    amount?: number;
    currency?: string;
    status?: string;
    metadata?: { parent_id?: string; product?: string } | string | null;
    customer?: { customer_code?: string };
    subscription_code?: string;
    email_token?: string;
    subscription?: { subscription_code?: string };
  };
}
