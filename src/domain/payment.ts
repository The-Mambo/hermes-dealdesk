import type { Account, Opportunity, PaymentRecord, Quote } from "./types";

export interface CheckoutSessionParams {
  quote: Quote;
  opportunity: Opportunity;
  account: Account;
  businessName: string;
  successUrl: string;
  cancelUrl: string;
}

export function createMockCheckoutSession(params: CheckoutSessionParams): PaymentRecord {
  const objectId = `cs_test_dealdesk_${params.opportunity.id}`;

  return {
    id: `pay_${params.quote.id}`,
    quoteId: params.quote.id,
    provider: "stripe_mock",
    stripeObjectType: "checkout_session",
    stripeObjectId: objectId,
    amount: params.quote.firstYearTotal,
    currency: params.quote.currency,
    mode: "mock",
    livemode: false,
    status: "created",
    url: `simulated://stripe-checkout/${objectId}`,
    customerEmail: params.account.billingEmail,
    metadata: checkoutMetadata(params),
    createdAt: new Date().toISOString()
  };
}

export function buildStripeCheckoutSessionBody(params: CheckoutSessionParams): URLSearchParams {
  const body = new URLSearchParams();
  const metadata = checkoutMetadata(params);

  body.set("mode", "payment");
  body.set("success_url", params.successUrl);
  body.set("cancel_url", params.cancelUrl);
  body.set("client_reference_id", params.quote.id);
  body.set("customer_email", params.account.billingEmail);
  body.set("locale", "en");
  body.set("invoice_creation[enabled]", "true");
  body.set("line_items[0][quantity]", "1");
  body.set("line_items[0][price_data][currency]", params.quote.currency.toLowerCase());
  body.set("line_items[0][price_data][unit_amount]", String(toMinorUnits(params.quote.firstYearTotal)));
  body.set(
    "line_items[0][price_data][product_data][name]",
    `${params.businessName} managed IT first-year contract`
  );
  body.set(
    "line_items[0][price_data][product_data][description]",
    "Endpoint management, EDR security, managed backup, priority support, and onboarding."
  );

  for (const [key, value] of Object.entries(metadata)) {
    body.set(`metadata[${key}]`, value);
    body.set(`payment_intent_data[metadata][${key}]`, value);
  }

  return body;
}

export function checkoutMetadata(params: CheckoutSessionParams): Record<string, string> {
  return {
    quote_id: params.quote.id,
    opportunity_id: params.opportunity.id,
    account_id: params.account.id,
    domain_pack: "managed_services",
    approval_status: params.quote.approvalStatus,
    gross_margin_percent: params.quote.grossMarginPercent.toFixed(1)
  };
}

export function toMinorUnits(amount: number): number {
  return Math.round(amount * 100);
}
