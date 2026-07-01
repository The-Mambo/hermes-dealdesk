import { buildStripeCheckoutSessionBody, checkoutMetadata, type CheckoutSessionParams } from "../src/domain/payment";
import type { PaymentRecord } from "../src/domain/types";

interface StripeCheckoutSessionResponse {
  id: string;
  object: "checkout.session";
  amount_total: number | null;
  currency: string | null;
  livemode: boolean;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  url: string | null;
}

export interface StripeCheckoutStatus {
  id: string;
  paymentStatus: "paid" | "unpaid" | "no_payment_required";
  status: "open" | "complete" | "expired" | null;
}

export async function createStripeTestCheckoutSession(
  params: CheckoutSessionParams & { secretKey: string }
): Promise<PaymentRecord> {
  if (!params.secretKey.startsWith("sk_test_")) {
    throw new Error("DealDesk only accepts Stripe test-mode secret keys.");
  }

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: buildStripeCheckoutSessionBody(params)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Stripe Checkout Session creation failed: ${response.status} ${errorText}`);
  }

  const session = (await response.json()) as StripeCheckoutSessionResponse;

  return {
    id: `pay_${params.quote.id}`,
    quoteId: params.quote.id,
    provider: "stripe_test",
    stripeObjectType: "checkout_session",
    stripeObjectId: session.id,
    amount: (session.amount_total ?? Math.round(params.quote.firstYearTotal * 100)) / 100,
    currency: params.quote.currency,
    mode: "test",
    livemode: session.livemode,
    status: session.payment_status === "paid" ? "paid" : "created",
    url: session.url ?? "",
    customerEmail: params.account.billingEmail,
    metadata: checkoutMetadata(params),
    createdAt: new Date().toISOString()
  };
}

export async function retrieveStripeTestCheckoutSession(
  secretKey: string,
  sessionId: string
): Promise<StripeCheckoutStatus> {
  if (!secretKey.startsWith("sk_test_")) {
    throw new Error("DealDesk only accepts Stripe test-mode secret keys.");
  }

  if (!sessionId.startsWith("cs_test_")) {
    throw new Error("A Stripe test Checkout Session ID is required.");
  }

  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: {
      Authorization: `Bearer ${secretKey}`
    }
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Stripe Checkout Session retrieval failed: ${response.status} ${errorText}`);
  }

  const session = (await response.json()) as StripeCheckoutSessionResponse & {
    status: "open" | "complete" | "expired" | null;
  };

  return {
    id: session.id,
    paymentStatus: session.payment_status,
    status: session.status
  };
}
