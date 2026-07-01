import { describe, expect, it } from "vitest";
import { createInitialDemoState } from "../src/domain/seed";
import { createDemoStateFromRequestDraft, extractRequirementsFromText } from "../src/domain/request";
import { buildManagedItQuote } from "../src/domain/pricing";
import { evaluateQuotePolicy } from "../src/domain/policy";
import { buildStripeCheckoutSessionBody, createMockCheckoutSession } from "../src/domain/payment";
import {
  applyClarification,
  approveQuote,
  createPaymentLinkFromRecord,
  createPaymentLink,
  evaluatePolicy,
  generateQuote,
  getActiveOpportunity,
  getCurrentQuote,
  markPaid,
  reconcileStripePayment,
  recordAgentReview,
  recordSimulatedEmailDelivery,
  runFullDemo,
  runIntake,
  sendCustomerMessage,
  startFulfillment
} from "../src/domain/workflow";
import { createDeterministicAgentReview } from "../server/agent-adapter";

describe("DealDesk workflow", () => {
  it("runs the managed IT demo from inbound request to closed won", () => {
    const finalState = runFullDemo(createInitialDemoState());
    const opportunity = getActiveOpportunity(finalState);

    expect(opportunity.stage).toBe("ClosedWon");
    expect(finalState.quotes[0]?.status).toBe("paid");
    expect(finalState.payments[0]?.status).toBe("paid");
    expect(finalState.payments[0]?.stripeObjectType).toBe("checkout_session");
    expect(finalState.customerMessages[0]?.status).toBe("sent");
    expect(finalState.fulfillmentTasks).toHaveLength(3);
    expect(finalState.provisioningActions).toHaveLength(2);
    expect(finalState.auditEvents.length).toBeGreaterThanOrEqual(9);
  });

  it("calculates first-year value and margin for the seeded scenario", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);

    const quote = getCurrentQuote(state);

    expect(quote?.monthlyRecurring).toBe(7879);
    expect(quote?.setupTotal).toBe(7125);
    expect(Math.round(quote?.firstYearTotal ?? 0)).toBe(94109);
    expect(Number(quote?.grossMarginPercent.toFixed(1))).toBe(49.3);
  });

  it("requires approval when first-year value exceeds the auto-approval limit", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);

    expect(getActiveOpportunity(state).stage).toBe("ApprovalRequired");
    expect(state.approvals[0]?.decision).toBe("needs_approval");
  });

  it("blocks quotes below the hard margin floor", () => {
    const base = createInitialDemoState();
    const opportunity = base.opportunities[0];
    const quote = buildManagedItQuote({
      opportunityId: opportunity.id,
      requirements: {
        employeeCount: 10,
        deviceCount: 10,
        devicePlatforms: ["Windows"],
        securityRequired: true,
        backupRequired: true,
        supportTier: "priority",
        notes: []
      },
      catalog: base.catalog.map((item) => ({ ...item, unitCost: item.unitPrice * 0.95 })),
      currency: "USD",
      validUntil: "2026-07-07"
    });

    const result = evaluateQuotePolicy(quote);

    expect(result.approval.decision).toBe("blocked");
    expect(result.quote.approvalStatus).toBe("blocked");
  });

  it("creates only one Stripe Checkout Session for an approved quote", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = createPaymentLink(state);
    expect(state.payments).toHaveLength(0);

    state = approveQuote(state);
    state = createPaymentLink(state);
    state = createPaymentLink(state);

    expect(state.payments).toHaveLength(1);
    expect(state.payments[0]?.provider).toBe("stripe_mock");
    expect(state.payments[0]?.mode).toBe("mock");
    expect(state.payments[0]?.livemode).toBe(false);
    expect(state.payments[0]?.url).toMatch(/^simulated:\/\/stripe-checkout\//);
    expect(state.payments[0]?.url).not.toContain("checkout.stripe.com");
    expect(state.payments[0]?.metadata.quote_id).toBe(state.quotes[0]?.id);
  });

  it("starts fulfillment exactly once after payment", () => {
    let state = runFullDemo(createInitialDemoState());
    const firstTaskCount = state.fulfillmentTasks.length;

    state = startFulfillment(state);
    state = startFulfillment(state);

    expect(state.fulfillmentTasks).toHaveLength(firstTaskCount);
  });

  it("advances payment through sent and paid states before fulfillment", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = approveQuote(state);
    state = createPaymentLink(state);
    state = sendCustomerMessage(state);
    state = markPaid(state);

    expect(state.payments[0]?.status).toBe("paid");
    expect(state.customerMessages[0]?.body).toContain("A secure checkout action is included with this proposal.");
    expect(state.customerMessages[0]?.body).not.toContain(state.payments[0]?.url);
    expect(getActiveOpportunity(state).stage).toBe("Paid");
  });

  it("builds a Stripe Checkout Session request body with line item and metadata", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = approveQuote(state);

    const body = buildStripeCheckoutSessionBody({
      quote: state.quotes[0],
      opportunity: state.opportunities[0],
      account: state.accounts[0],
      businessName: state.businessName,
      successUrl: "https://dealdesk.local/success",
      cancelUrl: "https://dealdesk.local/cancel"
    });

    expect(body.get("mode")).toBe("payment");
    expect(body.get("locale")).toBe("en");
    expect(body.get("customer_email")).toBe("billing@northstardistribution.co");
    expect(body.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("9410916");
    expect(body.get("metadata[quote_id]")).toBe(state.quotes[0].id);
    expect(body.get("payment_intent_data[metadata][gross_margin_percent]")).toBe("49.3");
  });

  it("preserves the Stripe Checkout Session placeholder in the local return URL", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);

    const successUrl = "http://127.0.0.1:5176/?checkout=success&session_id={CHECKOUT_SESSION_ID}";
    const body = buildStripeCheckoutSessionBody({
      quote: state.quotes[0],
      opportunity: state.opportunities[0],
      account: state.accounts[0],
      businessName: state.businessName,
      successUrl,
      cancelUrl: "http://127.0.0.1:5176/?checkout=cancelled"
    });

    expect(body.get("success_url")).toBe(successUrl);
  });

  it("extracts realistic request fields from custom inbound text", () => {
    const requirements = extractRequirementsFromText(
      "Need managed IT for 120 employees and 134 endpoints on Windows and Linux. Need EDR, backup, urgent SLA, monthly billing."
    );

    expect(requirements.employeeCount).toBe(120);
    expect(requirements.deviceCount).toBe(134);
    expect(requirements.devicePlatforms).toEqual(["Windows", "Linux"]);
    expect(requirements.securityRequired).toBe(true);
    expect(requirements.backupRequired).toBe(true);
    expect(requirements.supportTier).toBe("priority");
  });

  it("loads a custom mock request into the same quote-to-cash workflow", () => {
    let state = createDemoStateFromRequestDraft({
      accountName: "Beta Logistics",
      billingEmail: "ap@betalogistics.co",
      requestText: "We need managed IT for 120 employees, endpoint security, backup, and annual billing.",
      employeeCount: 120,
      deviceCount: 138,
      devicePlatforms: ["Windows", "Linux"]
    });

    state = runFullDemo(state);

    expect(state.accounts[0]?.name).toBe("Beta Logistics");
    expect(state.payments[0]?.customerEmail).toBe("ap@betalogistics.co");
    expect(state.quotes[0]?.firstYearTotal).toBeGreaterThan(100000);
    expect(getActiveOpportunity(state).stage).toBe("ClosedWon");
  });

  it("can persist an externally-created Stripe test payment record", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = approveQuote(state);

    const payment = {
      ...createMockCheckoutSession({
        quote: state.quotes[0],
        opportunity: state.opportunities[0],
        account: state.accounts[0],
        businessName: state.businessName,
        successUrl: "https://dealdesk.local/success",
        cancelUrl: "https://dealdesk.local/cancel"
      }),
      provider: "stripe_test" as const,
      mode: "test" as const,
      stripeObjectId: "cs_test_real_sandbox"
    };

    state = createPaymentLinkFromRecord(state, payment);

    expect(getActiveOpportunity(state).stage).toBe("PaymentCreated");
    expect(state.payments[0]?.provider).toBe("stripe_test");
    expect(state.payments[0]?.stripeObjectId).toBe("cs_test_real_sandbox");
  });

  it("records simulated email delivery once customer message exists", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = approveQuote(state);
    state = createPaymentLink(state);
    state = sendCustomerMessage(state);
    state = recordSimulatedEmailDelivery(state);
    state = recordSimulatedEmailDelivery(state);

    expect(state.emailDeliveries).toHaveLength(1);
    expect(state.emailDeliveries[0]?.provider).toBe("simulated_email");
    expect(state.auditEvents.at(-1)?.action).toBe("email_delivery_recorded");
  });

  it("reconciles an early Stripe payment without skipping customer communication", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = approveQuote(state);
    state = createPaymentLink(state);

    const sessionId = state.payments[0].stripeObjectId;
    state = reconcileStripePayment(state, sessionId);

    expect(getActiveOpportunity(state).stage).toBe("PaymentCreated");
    expect(state.payments[0]?.status).toBe("paid");

    state = sendCustomerMessage(state);

    expect(getActiveOpportunity(state).stage).toBe("Paid");
    expect(state.payments[0]?.status).toBe("paid");
    expect(state.customerMessages[0]?.status).toBe("sent");
  });

  it("rejects reconciliation for a different Checkout Session", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);
    state = approveQuote(state);
    state = createPaymentLink(state);

    expect(() => reconcileStripePayment(state, "cs_test_wrong_deal")).toThrow(/does not match/);
  });

  it("records an auditable deterministic agent review", () => {
    let state = createInitialDemoState();
    state = runIntake(state);
    state = applyClarification(state);
    state = generateQuote(state);
    state = evaluatePolicy(state);

    const review = createDeterministicAgentReview(state);
    state = recordAgentReview(state, review);

    expect(review.recommendation).toBe("escalate");
    expect(state.agentReviews).toHaveLength(1);
    expect(state.auditEvents.at(-1)?.action).toBe("agent_review_completed");
    expect(state.auditEvents.at(-1)?.metadata?.provider).toBe("deterministic");
  });

  it("builds fulfillment from the active custom account and requirements", () => {
    let state = createDemoStateFromRequestDraft({
      accountName: "Summit Health",
      billingEmail: "finance@summithealth.co",
      requestText: "Need managed IT for 50 employees, endpoint security, backup, and annual billing.",
      employeeCount: 50,
      deviceCount: 82,
      devicePlatforms: ["Windows", "macOS"]
    });

    state = runFullDemo(state);

    expect(state.fulfillmentTasks[0]?.title).toContain("Summit Health");
    expect(state.fulfillmentTasks[1]?.title).toContain("82 Windows and macOS endpoints");
    expect(state.provisioningActions[0]?.action).toBe("Reserve 82 EDR seats");
    expect(state.provisioningActions[0]?.estimatedSpend).toBe(1066);
    expect(state.provisioningActions[1]?.estimatedSpend).toBe(350);
  });
});
