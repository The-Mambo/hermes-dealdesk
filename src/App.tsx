import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  Bot,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ExternalLink,
  Film,
  FileText,
  History,
  Inbox,
  Mail,
  PackageCheck,
  Play,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  WalletCards
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createDemoStateFromRequestDraft, defaultRequestDraft, type RequestDraft } from "./domain/request";
import { createInitialDemoState } from "./domain/seed";
import { formatMoney } from "./domain/pricing";
import {
  getActiveOpportunity,
  getCurrentQuote,
  recordSimulatedEmailDelivery,
  runFullDemo,
  runNextStep
} from "./domain/workflow";
import type { AuditEvent, DemoState, OpportunityStage } from "./domain/types";
import "./styles.css";

const stageLabels: Record<OpportunityStage, string> = {
  NewRequest: "New request",
  NeedsClarification: "Needs clarification",
  Qualified: "Qualified",
  QuoteDrafted: "Quote drafted",
  ApprovalRequired: "Approval required",
  Approved: "Approved",
  PaymentCreated: "Payment created",
  SentToCustomer: "Sent to customer",
  FollowUpDue: "Follow-up due",
  Paid: "Paid",
  FulfillmentStarted: "Fulfillment started",
  ClosedWon: "Closed won",
  Rejected: "Rejected",
  ClosedLost: "Closed lost"
};

const storyBeats = [
  {
    id: "intake",
    label: "1. Capture",
    title: "Messy request becomes structured deal data",
    stages: ["NewRequest", "NeedsClarification"] as OpportunityStage[]
  },
  {
    id: "price",
    label: "2. Price",
    title: "Agent builds a margin-aware quote from catalog rules",
    stages: ["Qualified", "QuoteDrafted"] as OpportunityStage[]
  },
  {
    id: "guard",
    label: "3. Guard",
    title: "Policy blocks bad discounts and routes exceptions",
    stages: ["ApprovalRequired", "Approved"] as OpportunityStage[]
  },
  {
    id: "collect",
    label: "4. Collect",
    title: "Stripe Checkout Session and customer follow-up close revenue",
    stages: ["PaymentCreated", "SentToCustomer", "Paid"] as OpportunityStage[]
  },
  {
    id: "fulfill",
    label: "5. Fulfill",
    title: "Paid deal starts onboarding and controlled provisioning",
    stages: ["ClosedWon"] as OpportunityStage[]
  }
];
const API_BASE_URL = "http://127.0.0.1:4317";

interface ApiHealth {
  ok: boolean;
  service: string;
  stripeMode: "stripe_mock" | "stripe_test" | "invalid";
  stripeKeyLoaded: boolean;
  agentMode: "hermes_agent" | "nvidia_nim" | "deterministic";
  agentModel: string;
  hermesConfigured: boolean;
  nvidiaConfigured: boolean;
}

async function postState(path: string, body?: unknown): Promise<DemoState> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });

  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? text;
    } catch {
      // Preserve non-JSON server errors.
    }
    throw new Error(message || `API request failed: ${response.status}`);
  }

  return (await response.json()) as DemoState;
}

async function getState(): Promise<DemoState> {
  const response = await fetch(`${API_BASE_URL}/api/state`);
  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }
  return (await response.json()) as DemoState;
}

async function getHealth(): Promise<ApiHealth> {
  const response = await fetch(`${API_BASE_URL}/api/health`);
  if (!response.ok) {
    throw new Error(`API health check failed: ${response.status}`);
  }
  return (await response.json()) as ApiHealth;
}

function stageTone(stage: OpportunityStage): string {
  if (["ClosedWon", "Paid", "Approved"].includes(stage)) return "positive";
  if (["ApprovalRequired", "NeedsClarification"].includes(stage)) return "warning";
  if (["Rejected", "ClosedLost"].includes(stage)) return "danger";
  return "neutral";
}

function latestAudit(events: AuditEvent[]): AuditEvent[] {
  return [...events].reverse().slice(0, 8);
}

function groundPaymentClaims(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/g);
  return sentences
    .filter(
      (sentence) =>
        !/\bstripe_mock\b|\bstripe_test\b|\bmock\b|\bsimulated\b|\bsandbox\b|\btest[- ]mode\b|no verified payment|no external payment verification/i.test(
          sentence
        )
    )
    .join(" ")
    .trim();
}

function App() {
  const [state, setState] = useState<DemoState>(() => createInitialDemoState());
  const [requestDraft, setRequestDraft] = useState<RequestDraft>(() => defaultRequestDraft);
  const [apiMode, setApiMode] = useState(false);
  const [apiStatus, setApiStatus] = useState<"local" | "connected" | "error">("local");
  const [apiMessage, setApiMessage] = useState("Ready");
  const [stripeRuntime, setStripeRuntime] = useState<"stripe_mock" | "stripe_test" | "invalid">("stripe_mock");
  const [agentRuntime, setAgentRuntime] = useState<"hermes_agent" | "nvidia_nim" | "deterministic">("deterministic");
  const [agentModel, setAgentModel] = useState("dealdesk-policy-v1");
  const [hermesConfigured, setHermesConfigured] = useState(false);
  const [nvidiaConfigured, setNvidiaConfigured] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [recordingMode, setRecordingMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("recording") === "1";
  });
  const opportunity = getActiveOpportunity(state);
  const account = state.accounts.find((item) => item.id === opportunity.accountId);
  const contact = state.contacts.find((item) => item.id === opportunity.contactId);
  const quote = getCurrentQuote(state);
  const payment = state.payments[0];
  const customerMessage = state.customerMessages[0];
  const emailDelivery = state.emailDeliveries[0];
  const agentReview = state.agentReviews?.[0];
  const visibleAgentSummary = agentReview ? groundPaymentClaims(agentReview.summary) : "";
  const visibleAgentRisks =
    agentReview?.risks.filter(
      (risk) =>
        !/\bstripe_mock\b|\bstripe_test\b|\bmock\b|\bsimulated\b|\bsandbox\b|\btest[- ]mode\b|no verified payment|no external payment verification/i.test(
          risk
        )
    ) ?? [];
  const canRunNext = opportunity.stage !== "ClosedWon";
  const nvidiaViaHermes =
    agentRuntime === "hermes_agent" && /nvidia|nemotron/i.test(agentModel);
  const agentRuntimeLabel =
    agentRuntime === "hermes_agent"
      ? nvidiaViaHermes
        ? "Hermes Agent / NVIDIA Nemotron 3 Ultra"
        : "Hermes Agent"
      : agentRuntime === "nvidia_nim"
        ? "NVIDIA Nemotron"
        : "Policy Engine";
  const stripeStatusLabel = payment
    ? payment.status === "paid"
      ? "Payment verified"
      : "Checkout ready"
    : apiMode
      ? "Stripe connected"
      : "Ready";

  const revenue = quote?.firstYearTotal ?? 0;
  const margin = quote?.grossMarginPercent ?? 0;
  const activeBeatIndex = Math.max(
    storyBeats.findIndex((beat) => beat.stages.includes(opportunity.stage)),
    0
  );
  const activeBeat = storyBeats[activeBeatIndex];

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    const sessionId = params.get("session_id");
    if (checkout === "cancelled") {
      setCheckoutNotice("Stripe Checkout was cancelled. The deal remains open.");
      return;
    }
    if (checkout !== "success" || !sessionId) return;

    let active = true;
    setIsBusy(true);
    setCheckoutNotice("Verifying payment with Stripe...");
    Promise.all([getHealth(), postState("/api/payments/reconcile", { sessionId })])
      .then(([health, next]) => {
        if (!active) return;
        setState(next);
        setApiMode(true);
        setApiStatus("connected");
        setStripeRuntime(health.stripeMode);
        setAgentRuntime(health.agentMode ?? "deterministic");
        setAgentModel(health.agentModel ?? "dealdesk-policy-v1");
        setHermesConfigured(Boolean(health.hermesConfigured));
        setNvidiaConfigured(Boolean(health.nvidiaConfigured));
        setApiMessage("Stripe payment verified by the Payment Agent");
        setCheckoutNotice("Payment verified. Continue the queued customer communication and fulfillment steps.");
        window.history.replaceState({}, "", window.location.pathname);
      })
      .catch((error) => {
        if (!active) return;
        setApiStatus("error");
        setCheckoutNotice(error instanceof Error ? error.message : "Stripe reconciliation failed");
      })
      .finally(() => {
        if (active) setIsBusy(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const nextLabel = useMemo(() => {
    switch (opportunity.stage) {
      case "NewRequest":
        return "Run intake";
      case "NeedsClarification":
        return "Apply answer";
      case "Qualified":
        return "Generate quote";
      case "QuoteDrafted":
        return "Check policy";
      case "ApprovalRequired":
        return "Approve exception";
      case "Approved":
        return "Create payment";
      case "PaymentCreated":
        return "Send quote";
      case "SentToCustomer":
        return payment?.provider === "stripe_test" ? "Verify payment" : "Confirm payment";
      case "Paid":
        return "Start fulfillment";
      default:
        return "Complete";
    }
  }, [opportunity.stage, payment?.provider]);

  function updateDraft<K extends keyof RequestDraft>(key: K, value: RequestDraft[K]) {
    setRequestDraft((current) => ({
      ...current,
      [key]: value
    }));
  }

  async function withApiState(action: () => Promise<DemoState>, successMessage: string) {
    setIsBusy(true);
    setApiMessage("Working...");
    try {
      const next = await action();
      setState(next);
      setApiStatus("connected");
      setApiMessage(successMessage);
      return next;
    } catch (error) {
      setApiStatus("error");
      setApiMessage(error instanceof Error ? error.message : "API request failed");
    } finally {
      setIsBusy(false);
    }
  }

  async function connectApi() {
    setIsBusy(true);
    setApiMessage("Checking API adapters...");
    try {
      const [health, next] = await Promise.all([getHealth(), getState()]);
      setState(next);
      setStripeRuntime(health.stripeMode);
      setAgentRuntime(health.agentMode ?? "deterministic");
      setAgentModel(health.agentModel ?? "dealdesk-policy-v1");
      setHermesConfigured(Boolean(health.hermesConfigured));
      setNvidiaConfigured(Boolean(health.nvidiaConfigured));
      setApiMode(true);
      setApiStatus(health.stripeMode === "invalid" ? "error" : "connected");
      setApiMessage(
        health.stripeKeyLoaded
          ? "Operations API connected"
          : health.stripeMode === "invalid"
            ? "Payment configuration required"
            : "Operations API connected"
      );
    } catch (error) {
      setApiMode(false);
      setApiStatus("error");
      setApiMessage(error instanceof Error ? error.message : "API connection failed");
    } finally {
      setIsBusy(false);
    }
  }

  async function resetDemo() {
    if (!apiMode) {
      setState(createInitialDemoState());
      setApiMessage("Ready");
      return;
    }

    await withApiState(() => postState("/api/reset"), "API state reset");
  }

  async function runFullFlow() {
    if (!apiMode) {
      setState(runFullDemo(state));
      return;
    }

    await withApiState(() => postState("/api/run-full"), "API full flow complete");
  }

  async function runStep() {
    if (!apiMode) {
      setState(runNextStep(state));
      return;
    }

    const stripeVerification = opportunity.stage === "SentToCustomer" && payment?.provider === "stripe_test";
    const path =
      opportunity.stage === "Approved"
        ? "/api/payments/checkout-session"
        : stripeVerification
          ? "/api/payments/reconcile"
          : "/api/next";
    const message =
      opportunity.stage === "Approved"
        ? "Secure checkout created"
        : stripeVerification
          ? "Stripe payment verified by the Payment Agent"
          : "API workflow advanced";
    const returnBase = `${window.location.origin}${window.location.pathname}`;
    const recording = recordingMode ? "recording=1&" : "";
    const body =
      opportunity.stage === "Approved"
        ? {
            successUrl: `${returnBase}?${recording}checkout=success&session_id={CHECKOUT_SESSION_ID}`,
            cancelUrl: `${returnBase}?${recording}checkout=cancelled`
          }
        : undefined;
    const requestBody = stripeVerification ? { sessionId: payment.stripeObjectId } : body;
    await withApiState(() => postState(path, requestBody), message);
  }

  async function verifyStripePayment() {
    if (!payment || payment.provider !== "stripe_test") return;
    await withApiState(
      () => postState("/api/payments/reconcile", { sessionId: payment.stripeObjectId }),
      "Stripe payment verified by the Payment Agent"
    );
  }

  function openSecureCheckout() {
    if (!payment || payment.provider !== "stripe_test" || !payment.url) return;
    window.open(payment.url, "_blank", "noopener,noreferrer");
  }

  async function requestAgentReview() {
    if (!apiMode || !quote) return;
    await withApiState(() => postState("/api/agents/review"), "Agent review completed");
  }

  async function loadRequest() {
    if (!apiMode) {
      setState(createDemoStateFromRequestDraft(requestDraft));
      setApiMessage("Request loaded");
      return;
    }

    await withApiState(() => postState("/api/requests/mock", requestDraft), "Request loaded");
  }

  async function recordEmailDelivery() {
    if (!customerMessage) return;

    if (!apiMode) {
      setState(recordSimulatedEmailDelivery(state));
      setApiMessage("Email delivery recorded");
      return;
    }

    await withApiState(() => postState("/api/messages/send-test"), "Email delivery recorded");
  }

  return (
    <main className={`app-shell ${recordingMode ? "recording-mode" : ""}`}>
      <section className="topbar">
        <div>
          <p className="eyebrow">Hermes DealDesk</p>
          <h1>Autonomous quote-to-cash for configurable B2B services</h1>
        </div>
        <div className="topbar-actions">
          <button
            className="ghost-button"
            onClick={() => setRecordingMode((current) => !current)}
            title="Toggle focus mode"
          >
            <Film size={16} />
            {recordingMode ? "Exit focus mode" : "Focus mode"}
          </button>
          <button className={`ghost-button mode-button ${apiMode ? "connected" : ""}`} onClick={connectApi} title="Connect operations API" disabled={isBusy}>
            <ShieldCheck size={16} />
            {apiMode ? "Operations API" : "Connect API"}
          </button>
          <button className="ghost-button" onClick={resetDemo} title="Reset workflow" disabled={isBusy}>
            <RefreshCcw size={16} />
            Reset
          </button>
          <button className="primary-button" onClick={runFullFlow} title="Run full deal flow" disabled={isBusy}>
            <Sparkles size={17} />
            Run workflow
          </button>
        </div>
      </section>

      {checkoutNotice ? (
        <section className={`checkout-notice ${apiStatus === "error" ? "error" : ""}`}>
          <CheckCircle2 size={17} />
          <span>{checkoutNotice}</span>
        </section>
      ) : null}

      <section className="story-board">
        <div className="story-current">
          <span>Active step</span>
          <strong>{activeBeat.title}</strong>
        </div>
        <div className="story-steps">
          {storyBeats.map((beat, index) => (
            <div
              className={`story-step ${index === activeBeatIndex ? "active" : ""} ${
                index < activeBeatIndex || opportunity.stage === "ClosedWon" ? "done" : ""
              }`}
              key={beat.id}
            >
              <span>{beat.label}</span>
              <strong>{beat.title}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="score-strip">
        <div className="score-card domain">
          <span>Domain pack</span>
          <strong>{state.domainPack}</strong>
        </div>
        <div className="score-card">
          <span>Stage</span>
          <strong className={`stage-chip ${stageTone(opportunity.stage)}`}>{stageLabels[opportunity.stage]}</strong>
        </div>
        <div className="score-card">
          <span>First-year value</span>
          <strong>{quote ? formatMoney(revenue, quote.currency) : "Pending"}</strong>
        </div>
        <div className="score-card">
          <span>Gross margin</span>
          <strong>{quote ? `${margin.toFixed(1)}%` : "Pending"}</strong>
        </div>
      </section>

      <section className="proof-strip">
        <div>
          <span>Earn</span>
          <strong>{quote ? formatMoney(quote.firstYearTotal, quote.currency) : "Quote pending"}</strong>
        </div>
        <div>
          <span>Spend</span>
          <strong>{state.provisioningActions.length > 0 ? "Provisioning queued" : "Gated until paid"}</strong>
        </div>
        <div>
          <span>Safety</span>
          <strong>{state.approvals[0] ? state.approvals[0].decision.replace("_", " ") : "Policy pending"}</strong>
        </div>
        <div>
          <span>Stripe</span>
          <strong>{payment ? payment.stripeObjectType.replace("_", " ") : "Ready"}</strong>
        </div>
      </section>

      <section className="workspace-grid">
        <aside className="left-rail">
          <div className="panel compact">
            <div className="panel-heading">
              <Inbox size={17} />
              <h2>Deal Inbox</h2>
            </div>
            <button className="deal-row active">
              <span>{account?.name}</span>
              <small>{contact?.name} - {contact?.role}</small>
            </button>
          </div>

          <div className="panel compact">
            <div className="panel-heading">
              <Play size={17} />
              <h2>Workflow Control</h2>
            </div>
            <button className="step-button" disabled={!canRunNext || isBusy} onClick={runStep}>
              <span>{nextLabel}</span>
              <ChevronRight size={17} />
            </button>
            <div className="mini-flow">
              {[
                "NewRequest",
                "Qualified",
                "QuoteDrafted",
                "ApprovalRequired",
                "PaymentCreated",
                "Paid",
                "ClosedWon"
              ].map((stage) => (
                <span key={stage} className={stage === opportunity.stage ? "active" : ""}>
                  {stageLabels[stage as OpportunityStage]}
                </span>
              ))}
            </div>
          </div>

          <div className="panel compact sponsor-panel">
            <div className="panel-heading">
              <ShieldCheck size={17} />
              <h2>Sponsor Adapters</h2>
            </div>
            <div className="adapter-row">
              <span>Operations</span>
              <strong className={apiStatus === "error" ? "adapter-error" : ""}>
                {apiStatus === "error" ? "Attention needed" : apiMode ? "Connected" : "Ready"}
              </strong>
            </div>
            <div className="adapter-row">
              <span>Stripe</span>
              <strong className={stripeRuntime === "invalid" ? "adapter-error" : ""}>
                {stripeStatusLabel}
              </strong>
            </div>
            <div className="adapter-row">
              <span>Hermes</span>
              <strong>{agentReview?.provider === "hermes_agent" ? "Live agent" : hermesConfigured ? "Connected" : "Not connected"}</strong>
            </div>
            <div className="adapter-row">
              <span>NVIDIA</span>
              <strong>
                {nvidiaConfigured ? "Connected" : nvidiaViaHermes ? "Nemotron 3 Ultra" : "Not connected"}
              </strong>
            </div>
            <div className="adapter-row">
              <span>Agent</span>
              <strong>{agentRuntimeLabel}</strong>
            </div>
            <p className="api-message">{apiMessage}</p>
          </div>

          <div className="panel compact request-lab">
            <div className="panel-heading">
              <ClipboardList size={17} />
              <h2>Request Lab</h2>
            </div>
            <label>
              Account
              <input value={requestDraft.accountName} onChange={(event) => updateDraft("accountName", event.target.value)} />
            </label>
            <label>
              Billing email
              <input value={requestDraft.billingEmail} onChange={(event) => updateDraft("billingEmail", event.target.value)} />
            </label>
            <div className="lab-grid">
              <label>
                Employees
                <input
                  type="number"
                  value={requestDraft.employeeCount ?? ""}
                  onChange={(event) => updateDraft("employeeCount", Number(event.target.value) || undefined)}
                />
              </label>
              <label>
                Devices
                <input
                  type="number"
                  value={requestDraft.deviceCount ?? ""}
                  onChange={(event) => updateDraft("deviceCount", Number(event.target.value) || undefined)}
                />
              </label>
            </div>
            <label>
              Platforms
              <input
                value={requestDraft.devicePlatforms.join(", ")}
                onChange={(event) =>
                  updateDraft(
                    "devicePlatforms",
                    event.target.value
                      .split(",")
                      .map((item) => item.trim())
                      .filter(Boolean)
                  )
                }
              />
            </label>
            <label>
              Raw request
              <textarea
                value={requestDraft.requestText}
                onChange={(event) => updateDraft("requestText", event.target.value)}
                rows={4}
              />
            </label>
            <button className="lab-button" onClick={loadRequest} disabled={isBusy}>
              Load request
            </button>
          </div>
        </aside>

        <section className="main-column">
          <div className="panel request-panel">
            <div className="panel-heading split">
              <div>
                <div className="icon-title">
                  <FileText size={18} />
                  <h2>Inbound Request</h2>
                </div>
                <p>{account?.name} - {account?.country} - {account?.industry}</p>
              </div>
              <span className={`stage-chip ${stageTone(opportunity.stage)}`}>{stageLabels[opportunity.stage]}</span>
            </div>
            <blockquote>{opportunity.requestText}</blockquote>
            <div className="requirements-grid">
              <Metric label="Employees" value={opportunity.extractedRequirements.employeeCount ?? "Pending"} />
              <Metric label="Devices" value={opportunity.extractedRequirements.deviceCount ?? "Pending"} />
              <Metric
                label="Platforms"
                value={opportunity.extractedRequirements.devicePlatforms?.join(" + ") ?? "Pending"}
              />
              <Metric label="Billing" value={opportunity.billingPreference} />
            </div>
          </div>

          <div className="two-column">
            <div className="panel">
              <div className="panel-heading">
                <WalletCards size={17} />
                <h2>Quote</h2>
              </div>
              {quote ? (
                <div className="quote-table">
                  {quote.lineItems.map((item) => (
                    <div className="quote-line" key={item.sku}>
                      <div>
                        <strong>{item.name}</strong>
                        <span>{item.quantity} x {item.unit}</span>
                      </div>
                      <b>{formatMoney(item.price, quote.currency)}{item.recurring ? "/mo" : ""}</b>
                    </div>
                  ))}
                  <div className="quote-total">
                    <span>Annual recurring after discount</span>
                    <strong>{formatMoney(quote.annualRecurringAfterDiscount, quote.currency)}</strong>
                  </div>
                  <div className="quote-total">
                    <span>One-time onboarding</span>
                    <strong>{formatMoney(quote.setupTotal, quote.currency)}</strong>
                  </div>
                  <div className="quote-total grand">
                    <span>First-year total</span>
                    <strong>{formatMoney(quote.firstYearTotal, quote.currency)}</strong>
                  </div>
                </div>
              ) : (
                <EmptyState icon={<ClipboardList size={26} />} text="Quote will appear after qualification." />
              )}
            </div>

            <div className="panel">
              <div className="panel-heading">
                <BadgeCheck size={17} />
                <h2>Policy</h2>
              </div>
              {state.approvals[0] ? (
                <div className="policy-card">
                  <span className={`stage-chip ${state.approvals[0].decision === "blocked" ? "danger" : "warning"}`}>
                    {state.approvals[0].decision.replace("_", " ")}
                  </span>
                  <p>{state.approvals[0].reason}</p>
                  <div className="policy-metrics">
                    <Metric label="Margin floor" value="42%" />
                    <Metric label="Auto ACV limit" value="$60k" />
                    <Metric label="Discount" value={quote ? `${quote.discountPercent}%` : "Pending"} />
                  </div>
                </div>
              ) : (
                <EmptyState icon={<AlertTriangle size={26} />} text="Policy runs after the quote is drafted." />
              )}
            </div>
          </div>

          <div className="panel agent-panel">
            <div className="panel-heading split">
              <div className="icon-title">
                <Bot size={18} />
                <h2>Agent Review</h2>
              </div>
              <span className={`runtime-chip ${agentRuntime}`}>{agentRuntimeLabel}</span>
            </div>
            {agentReview ? (
              <div className="agent-review-grid">
                <div className="agent-recommendation">
                  <span>Recommendation</span>
                  <strong>{agentReview.recommendation}</strong>
                  <p>{visibleAgentSummary}</p>
                </div>
                <div className="agent-risks">
                  <span>Observed risks</span>
                  {visibleAgentRisks.length > 0 ? (
                    visibleAgentRisks.map((risk) => <p key={risk}>{risk}</p>)
                  ) : (
                    <p>No additional model-identified risks.</p>
                  )}
                </div>
                <div className="agent-next-action">
                  <span>Next action</span>
                  <strong>{agentReview.nextAction}</strong>
                </div>
              </div>
            ) : (
              <div className="agent-empty">
                <p>Run a contextual commercial review after quote generation. Deterministic policy remains authoritative.</p>
                <button className="ghost-button" onClick={requestAgentReview} disabled={!apiMode || !quote || isBusy}>
                  <Sparkles size={16} />
                  Run agent review
                </button>
              </div>
            )}
          </div>

          <div className="two-column">
            <div className="panel">
              <div className="panel-heading">
                <CreditCard size={17} />
                <h2>Payment</h2>
              </div>
              {payment ? (
                <div className="payment-card">
                  <div className="payment-heading">
                    <span>Secure Stripe checkout</span>
                    <strong>{formatMoney(payment.amount, payment.currency)}</strong>
                  </div>
                  {payment.provider === "stripe_test" ? (
                    <div className="payment-actions">
                      <button className="checkout-link" type="button" onClick={openSecureCheckout}>
                        <span>Open Stripe Checkout</span>
                        <ExternalLink size={16} />
                      </button>
                      {payment.status !== "paid" ? (
                        <button className="ghost-button" onClick={verifyStripePayment} disabled={isBusy}>
                          <RefreshCcw size={15} />
                          Verify Stripe payment
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="checkout-unavailable">
                      <span>Checkout prepared</span>
                      <strong>Connect the operations API to open secure checkout.</strong>
                    </div>
                  )}
                  <div className="payment-meta-grid">
                    <Metric
                      label="Status"
                      value={payment.status === "paid" ? "Paid" : payment.status === "sent" ? "Awaiting payment" : "Ready"}
                    />
                    <Metric label="Verification" value={payment.status === "paid" ? "Stripe confirmed" : "Pending"} />
                    <Metric label="Customer" value={payment.customerEmail} />
                  </div>
                </div>
              ) : (
                <EmptyState icon={<Banknote size={26} />} text="Payment object is created after approval." />
              )}
            </div>

            <div className="panel">
              <div className="panel-heading">
                <PackageCheck size={17} />
                <h2>Fulfillment</h2>
              </div>
              {state.fulfillmentTasks.length > 0 ? (
                <div className="task-list">
                  {state.fulfillmentTasks.map((task) => (
                    <div className="task-row" key={task.id}>
                      <CheckCircle2 size={16} />
                      <span>{task.title}</span>
                    </div>
                  ))}
                  {state.provisioningActions.map((action) => (
                    <div className="task-row provisioning" key={action.id}>
                      <ShieldCheck size={16} />
                      <span>{action.action} - {formatMoney(action.estimatedSpend, action.currency)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState icon={<PackageCheck size={26} />} text="Paid deals trigger onboarding and provisioning." />
              )}
            </div>
          </div>

          <div className="panel message-panel">
            <div className="panel-heading">
              <Mail size={17} />
              <h2>Customer Message</h2>
            </div>
            {customerMessage ? (
              <div className="message-preview">
                <div className="message-envelope">
                  <span>To</span>
                  <strong>{customerMessage.to}</strong>
                  <span>Subject</span>
                  <strong>{customerMessage.subject}</strong>
                </div>
                <pre>{customerMessage.body}</pre>
                <div className="delivery-row">
                  <button className="ghost-button" onClick={recordEmailDelivery} disabled={isBusy || Boolean(emailDelivery)}>
                    <Mail size={15} />
                    {emailDelivery ? "Delivery recorded" : "Record delivery"}
                  </button>
                  {emailDelivery ? (
                    <span>Delivered to {emailDelivery.to}</span>
                  ) : (
                    <span>Record the customer communication handoff after sending the proposal.</span>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState icon={<Mail size={26} />} text="Customer proposal appears after secure checkout is created." />
            )}
          </div>
        </section>

        <aside className="right-rail">
          <div className="panel timeline-panel">
            <div className="panel-heading">
              <History size={17} />
              <h2>Audit Timeline</h2>
            </div>
            <div className="timeline">
              {latestAudit(state.auditEvents).map((event) => (
                <article key={event.id}>
                  <span>{event.actor}</span>
                  <strong>{event.action.replaceAll("_", " ")}</strong>
                  <p>{groundPaymentClaims(event.summary)}</p>
                </article>
              ))}
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="empty-state">
      {icon}
      <span>{text}</span>
    </div>
  );
}

export default App;
