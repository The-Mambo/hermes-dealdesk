import cors from "cors";
import express from "express";
import { createInitialDemoState } from "../src/domain/seed";
import { createMockCheckoutSession } from "../src/domain/payment";
import { createDemoStateFromRequestDraft } from "../src/domain/request";
import {
  createPaymentLinkFromRecord,
  getActiveOpportunity,
  getCurrentQuote,
  reconcileStripePayment,
  recordSimulatedEmailDelivery,
  recordAgentReview,
  runFullDemo,
  runNextStep
} from "../src/domain/workflow";
import type { DemoState } from "../src/domain/types";
import { sendSimulatedEmail } from "./email-adapter";
import { createStripeTestCheckoutSession, retrieveStripeTestCheckoutSession } from "./stripe-adapter";
import { getAgentRuntimeStatus, runAgentReview } from "./agent-adapter";

const app = express();
const port = Number(process.env.PORT ?? 4317);

let demoState: DemoState = createInitialDemoState();

app.use(cors());
app.use(express.json());

function checkoutReturnUrl(value: unknown, fallback: string): string {
  const candidate = typeof value === "string" && value ? value : fallback;
  const parsed = new URL(candidate.replace("{CHECKOUT_SESSION_ID}", "session_placeholder"));
  const configuredOrigin = process.env.APP_BASE_URL ? new URL(process.env.APP_BASE_URL).origin : undefined;
  const localHost = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  const configuredHost = configuredOrigin === parsed.origin;

  if ((!localHost && !configuredHost) || !["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Checkout return URL is not an allowed DealDesk origin.");
  }
  return candidate;
}

app.get("/api/health", (_req, res) => {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const stripeMode = !secretKey
    ? "stripe_mock"
    : secretKey.startsWith("sk_test_")
      ? "stripe_test"
      : "invalid";

  const agent = getAgentRuntimeStatus();

  res.json({
    ok: true,
    service: "hermes-dealdesk-api",
    stripeMode,
    stripeKeyLoaded: stripeMode === "stripe_test",
    agentMode: agent.mode,
    agentModel: agent.model,
    hermesConfigured: agent.hermesConfigured,
    nvidiaConfigured: agent.nvidiaConfigured
  });
});

app.get("/api/state", (_req, res) => {
  res.json(demoState);
});

app.post("/api/reset", (_req, res) => {
  demoState = createInitialDemoState();
  res.json(demoState);
});

app.post("/api/requests/mock", (req, res) => {
  demoState = createDemoStateFromRequestDraft(req.body ?? {});
  res.json(demoState);
});

app.post("/api/next", (_req, res) => {
  demoState = runNextStep(demoState);
  res.json(demoState);
});

app.post("/api/run-full", (_req, res) => {
  demoState = runFullDemo(demoState);
  res.json(demoState);
});

app.post("/api/payments/checkout-session", async (req, res) => {
  try {
    const opportunity = getActiveOpportunity(demoState);
    const quote = getCurrentQuote(demoState);
    const account = demoState.accounts.find((item) => item.id === opportunity.accountId);

    if (!quote || !account) {
      res.status(409).json({ error: "No approved quote is available for payment creation." });
      return;
    }

    const fallbackBase = process.env.APP_BASE_URL ?? "http://127.0.0.1:5173/";
    const params = {
      quote,
      opportunity,
      account,
      businessName: demoState.businessName,
      successUrl: checkoutReturnUrl(
        req.body?.successUrl,
        `${fallbackBase}?checkout=success&session_id={CHECKOUT_SESSION_ID}`
      ),
      cancelUrl: checkoutReturnUrl(req.body?.cancelUrl, `${fallbackBase}?checkout=cancelled`)
    };
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const payment = secretKey
      ? await createStripeTestCheckoutSession({ ...params, secretKey })
      : createMockCheckoutSession(params);

    demoState = createPaymentLinkFromRecord(demoState, payment);
    res.json(demoState);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown payment error" });
  }
});

app.post("/api/payments/reconcile", async (req, res) => {
  try {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const payment = demoState.payments[0];
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : payment?.stripeObjectId;
    if (!secretKey || !payment || !sessionId) {
      res.status(409).json({ error: "Stripe payment is not available for reconciliation." });
      return;
    }

    const session = await retrieveStripeTestCheckoutSession(secretKey, sessionId);
    if (session.paymentStatus !== "paid" && session.paymentStatus !== "no_payment_required") {
      res.status(409).json({ error: `Stripe reports payment status ${session.paymentStatus}.` });
      return;
    }

    demoState = reconcileStripePayment(demoState, session.id);
    res.json(demoState);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown reconciliation error" });
  }
});

app.post("/api/agents/review", async (_req, res) => {
  try {
    if (!getCurrentQuote(demoState)) {
      res.status(409).json({ error: "Generate a quote before requesting an agent review." });
      return;
    }

    const review = await runAgentReview(demoState);
    demoState = recordAgentReview(demoState, review);
    res.json(demoState);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown agent runtime error" });
  }
});

app.post("/api/messages/send-test", (_req, res) => {
  const message = demoState.customerMessages[0];
  if (!message) {
    res.status(409).json({ error: "No customer message is available to send." });
    return;
  }

  const delivery = sendSimulatedEmail(message);
  demoState = recordSimulatedEmailDelivery(demoState, delivery);
  res.json(demoState);
});

app.listen(port, "127.0.0.1", () => {
  console.log(`Hermes DealDesk API listening on http://127.0.0.1:${port}`);
});
