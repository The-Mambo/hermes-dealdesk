import { buildManagedItQuote } from "./pricing";
import { evaluateQuotePolicy } from "./policy";
import { buildEnglishQuoteEmail } from "./communications";
import { createMockCheckoutSession } from "./payment";
import { extractRequirementsFromText } from "./request";
import type {
  AgentName,
  AgentReview,
  AuditEvent,
  Account,
  DemoState,
  EmailDelivery,
  FulfillmentTask,
  Opportunity,
  PaymentRecord,
  ProvisioningAction,
  Quote
} from "./types";

function nowIso(): string {
  return new Date().toISOString();
}

function withAudit(
  state: DemoState,
  event: Omit<AuditEvent, "id" | "createdAt">
): DemoState {
  return {
    ...state,
    auditEvents: [
      ...state.auditEvents,
      {
        ...event,
        id: `audit_${state.auditEvents.length + 1}`,
        createdAt: nowIso()
      }
    ]
  };
}

function activeOpportunity(state: DemoState): Opportunity {
  const opportunity = state.opportunities[0];
  if (!opportunity) {
    throw new Error("Demo state has no opportunity.");
  }
  return opportunity;
}

function updateOpportunity(state: DemoState, updates: Partial<Opportunity>): DemoState {
  const opportunity = activeOpportunity(state);
  const updated = {
    ...opportunity,
    ...updates,
    updatedAt: nowIso()
  };

  return {
    ...state,
    opportunities: state.opportunities.map((item) => (item.id === opportunity.id ? updated : item))
  };
}

function currentQuote(state: DemoState): Quote | undefined {
  const opportunity = activeOpportunity(state);
  return state.quotes.find((quote) => quote.opportunityId === opportunity.id);
}

function activeAccount(state: DemoState): Account {
  const opportunity = activeOpportunity(state);
  const account = state.accounts.find((item) => item.id === opportunity.accountId);
  if (!account) {
    throw new Error("Demo state has no active account.");
  }
  return account;
}

function addToolAudit(
  state: DemoState,
  actor: AgentName,
  action: string,
  summary: string,
  metadata?: Record<string, string | number | boolean>
): DemoState {
  return withAudit(state, {
    entityType: "opportunity",
    entityId: activeOpportunity(state).id,
    actor,
    action,
    summary,
    metadata
  });
}

export function runIntake(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  if (opportunity.stage !== "NewRequest") {
    return state;
  }

  const extracted = extractRequirementsFromText(opportunity.requestText);
  const missingFields = [
    extracted.employeeCount ? undefined : "employeeCount",
    extracted.deviceCount ? undefined : "deviceCount",
    extracted.devicePlatforms && extracted.devicePlatforms.length > 0 ? undefined : "devicePlatforms"
  ].filter((item): item is string => Boolean(item));
  const nextStage = missingFields.length > 0 ? "NeedsClarification" : "Qualified";

  const next = updateOpportunity(state, {
    stage: nextStage,
    extractedRequirements: {
      employeeCount: extracted.employeeCount,
      deviceCount: extracted.deviceCount,
      devicePlatforms: extracted.devicePlatforms,
      securityRequired: extracted.securityRequired,
      backupRequired: extracted.backupRequired,
      supportTier: extracted.supportTier,
      startWindow: extracted.startWindow,
      notes: [
        "Customer requested managed IT services and the Intake Agent extracted the available fields.",
        missingFields.length > 0
          ? `Missing fields before pricing: ${missingFields.join(", ")}.`
          : "All required pricing fields were present in the request."
      ]
    },
    missingFields,
    billingPreference: /monthly|mensal/i.test(opportunity.requestText) ? "monthly" : "annual"
  });

  return addToolAudit(
    next,
    "Intake Agent",
    "extract_request",
    missingFields.length > 0
      ? "Extracted available request fields and identified missing pricing inputs."
      : "Extracted complete request fields and qualified the opportunity for pricing.",
    {
      missingFields: missingFields.length
    }
  );
}

export function applyClarification(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  if (opportunity.stage !== "NeedsClarification") {
    return state;
  }

  const answer = opportunity.clarificationAnswer ?? {};
  const employeeCount = opportunity.extractedRequirements.employeeCount ?? 75;
  const deviceCount = answer.deviceCount ?? Math.ceil(employeeCount * 1.1);
  const devicePlatforms = answer.devicePlatforms && answer.devicePlatforms.length > 0 ? answer.devicePlatforms : ["Windows"];
  const responseSla = answer.responseSla ?? "4 business hours";

  const next = updateOpportunity(state, {
    stage: "Qualified",
    extractedRequirements: {
      ...opportunity.extractedRequirements,
      devicePlatforms,
      deviceCount,
      responseSla,
      notes: [
        ...opportunity.extractedRequirements.notes,
        `Customer clarified they operate ${devicePlatforms.join(" and ")} devices across ${deviceCount} endpoints.`
      ]
    },
    missingFields: []
  });

  return addToolAudit(
    next,
    "Communications Agent",
    "clarification_received",
    `Recorded customer answer: ${deviceCount} ${devicePlatforms.join(" and ")} devices, ${responseSla} response expectation.`,
    {
      deviceCount
    }
  );
}

export function createPaymentLinkFromRecord(state: DemoState, payment: PaymentRecord): DemoState {
  const opportunity = activeOpportunity(state);
  const quote = currentQuote(state);
  if (opportunity.stage !== "Approved" || !quote) {
    return state;
  }

  const next: DemoState = {
    ...updateOpportunity(state, { stage: "PaymentCreated" }),
    payments: [payment]
  };

  return addToolAudit(
    next,
    "Payment Agent",
    "stripe_checkout_session_created",
    "Created secure Stripe Checkout with quote metadata and idempotency protection.",
    {
      provider: payment.provider,
      stripeObjectType: payment.stripeObjectType,
      amount: Math.round(payment.amount)
    }
  );
}

export function generateQuote(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  if (opportunity.stage !== "Qualified" || currentQuote(state)) {
    return state;
  }

  const quote = buildManagedItQuote({
    opportunityId: opportunity.id,
    requirements: opportunity.extractedRequirements,
    catalog: state.catalog,
    currency: opportunity.currency,
    validUntil: "2026-07-07"
  });

  const next: DemoState = {
    ...updateOpportunity(state, { stage: "QuoteDrafted" }),
    quotes: [quote]
  };

  return addToolAudit(
    next,
    "Pricing Agent",
    "generate_quote",
    "Generated managed IT quote from catalog, annual prepay discount, delivery cost, and gross margin.",
    {
      firstYearTotal: Math.round(quote.firstYearTotal),
      margin: Number(quote.grossMarginPercent.toFixed(1))
    }
  );
}

export function evaluatePolicy(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  const quote = currentQuote(state);
  if (opportunity.stage !== "QuoteDrafted" || !quote) {
    return state;
  }

  const result = evaluateQuotePolicy(quote);
  const nextStage = result.approval.decision === "auto_approved" ? "Approved" : "ApprovalRequired";
  const next: DemoState = {
    ...updateOpportunity(state, { stage: nextStage }),
    quotes: [result.quote],
    approvals: [result.approval]
  };

  return addToolAudit(
    next,
    "Policy Agent",
    "evaluate_policy",
    result.approval.reason,
    {
      decision: result.approval.decision,
      margin: Number(result.quote.grossMarginPercent.toFixed(1))
    }
  );
}

export function approveQuote(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  const quote = currentQuote(state);
  const approval = state.approvals[0];
  if (opportunity.stage !== "ApprovalRequired" || !quote || !approval) {
    return state;
  }

  const approvedQuote: Quote = {
    ...quote,
    status: "approved",
    approvalStatus: "approved"
  };

  const next: DemoState = {
    ...updateOpportunity(state, { stage: "Approved" }),
    quotes: [approvedQuote],
    approvals: [
      {
        ...approval,
        decision: "approved",
        approver: "Priya Shah",
        reason: `${approval.reason} Human approval granted because margin remains above the hard floor and fulfillment capacity is available.`,
        createdAt: nowIso()
      }
    ]
  };

  return addToolAudit(
    next,
    "Human Approver",
    "approve_quote",
    "Approved quote exception after reviewing ACV, margin, and capacity.",
    {
      approver: "Priya Shah"
    }
  );
}

export function createPaymentLink(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  const account = activeAccount(state);
  const quote = currentQuote(state);
  if (opportunity.stage !== "Approved" || !quote) {
    return state;
  }

  const existing = state.payments.find((payment) => payment.quoteId === quote.id);
  if (existing) {
    return state;
  }

  const payment = createMockCheckoutSession({
    quote,
    opportunity,
    account,
    businessName: state.businessName,
    successUrl: "https://dealdesk.local/success",
    cancelUrl: "https://dealdesk.local/cancel"
  });

  const next: DemoState = {
    ...updateOpportunity(state, { stage: "PaymentCreated" }),
    payments: [payment]
  };

  return addToolAudit(
    next,
    "Payment Agent",
    "stripe_checkout_session_created",
    "Created Stripe-compatible Checkout Session with quote metadata and idempotency guard.",
    {
      provider: payment.provider,
      stripeObjectType: payment.stripeObjectType,
      amount: Math.round(payment.amount)
    }
  );
}

export function sendCustomerMessage(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  const account = activeAccount(state);
  const quote = currentQuote(state);
  const payment = state.payments[0];
  if (opportunity.stage !== "PaymentCreated" || !payment || !quote) {
    return state;
  }

  const message = {
    ...buildEnglishQuoteEmail({ account, opportunity, quote, payment }),
    status: "sent" as const
  };

  const sentPayment: PaymentRecord = {
    ...payment,
    status: payment.status === "paid" ? "paid" : "sent"
  };

  const nextStage = payment.status === "paid" ? "Paid" : "SentToCustomer";

  const next: DemoState = {
    ...updateOpportunity(state, { stage: nextStage }),
    payments: [sentPayment],
    customerMessages: [message]
  };

  return addToolAudit(
    next,
    "Communications Agent",
    "customer_quote_sent",
    "Sent the customer proposal with a secure checkout action and annual managed services summary.",
    {
      language: "en",
      recipient: account.billingEmail
    }
  );
}

export function recordSimulatedEmailDelivery(state: DemoState, providedDelivery?: EmailDelivery): DemoState {
  const message = state.customerMessages[0];
  if (!message || state.emailDeliveries.some((delivery) => delivery.messageId === message.id)) {
    return state;
  }

  const delivery: EmailDelivery =
    providedDelivery ??
    {
      id: `email_${message.id}`,
      messageId: message.id,
      provider: "simulated_email",
      to: message.to,
      subject: message.subject,
      status: "sent",
      previewUrl: `mailbox://dealdesk/${message.id}`,
      createdAt: nowIso()
    };

  const next: DemoState = {
    ...state,
    emailDeliveries: [...state.emailDeliveries, delivery]
  };

  return addToolAudit(
    next,
    "Communications Agent",
    "email_delivery_recorded",
    "Recorded delivery of the customer proposal email.",
    {
      provider: delivery.provider,
      recipient: delivery.to
    }
  );
}

export function markPaid(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  const quote = currentQuote(state);
  const payment = state.payments[0];
  if (opportunity.stage !== "SentToCustomer" || !quote || !payment) {
    return state;
  }

  const next: DemoState = {
    ...updateOpportunity(state, { stage: "Paid" }),
    quotes: [{ ...quote, status: "paid" }],
    payments: [{ ...payment, status: "paid" }]
  };

  return addToolAudit(
    next,
    "Payment Agent",
    "stripe_payment_confirmed",
    "Reconciled Stripe payment event and marked the deal paid.",
    {
      stripeObjectId: payment.stripeObjectId
    }
  );
}

export function reconcileStripePayment(state: DemoState, stripeObjectId: string): DemoState {
  const opportunity = activeOpportunity(state);
  const quote = currentQuote(state);
  const payment = state.payments[0];
  if (!quote || !payment || payment.stripeObjectId !== stripeObjectId) {
    throw new Error("Stripe Checkout Session does not match the active deal.");
  }

  if (payment.status === "paid") {
    return state;
  }

  if (!["PaymentCreated", "SentToCustomer"].includes(opportunity.stage)) {
    throw new Error(`Payment cannot be reconciled while the deal is ${opportunity.stage}.`);
  }

  const nextStage = opportunity.stage === "SentToCustomer" ? "Paid" : "PaymentCreated";
  const next: DemoState = {
    ...updateOpportunity(state, { stage: nextStage }),
    quotes: [{ ...quote, status: "paid" }],
    payments: [{ ...payment, status: "paid" }]
  };

  return addToolAudit(
    next,
    "Payment Agent",
    "stripe_payment_reconciled",
    opportunity.stage === "SentToCustomer"
      ? "Verified the Stripe Checkout Session and marked the customer-facing deal paid."
      : "Verified an early Stripe payment; customer communication remains queued before fulfillment.",
    {
      stripeObjectId,
      previousStage: opportunity.stage
    }
  );
}

export function recordAgentReview(state: DemoState, review: AgentReview): DemoState {
  if (state.agentReviews.some((item) => item.id === review.id)) {
    return state;
  }

  const next: DemoState = {
    ...state,
    agentReviews: [review, ...state.agentReviews]
  };

  return addToolAudit(
    next,
    "Orchestrator",
    "agent_review_completed",
    `Commercial review recommended ${review.recommendation}: ${review.summary}`,
    {
      provider: review.provider,
      model: review.model,
      recommendation: review.recommendation
    }
  );
}

export function startFulfillment(state: DemoState): DemoState {
  const opportunity = activeOpportunity(state);
  if (opportunity.stage !== "Paid" || state.fulfillmentTasks.length > 0) {
    return state;
  }

  const account = activeAccount(state);
  const employeeCount = opportunity.extractedRequirements.employeeCount ?? 0;
  const deviceCount = opportunity.extractedRequirements.deviceCount ?? employeeCount;
  const platforms = opportunity.extractedRequirements.devicePlatforms?.join(" and ") ?? "managed";

  const tasks: FulfillmentTask[] = [
    {
      id: "task_kickoff",
      opportunityId: opportunity.id,
      title: `Schedule onboarding kickoff with ${account.name} operations team`,
      owner: "Fulfillment Agent",
      status: "todo",
      dueDate: "2026-07-01",
      source: "handoff"
    },
    {
      id: "task_inventory",
      opportunityId: opportunity.id,
      title: `Collect device inventory for ${deviceCount} ${platforms} endpoints`,
      owner: "Fulfillment Agent",
      status: "todo",
      dueDate: "2026-07-03",
      source: "payment"
    },
    {
      id: "task_workspace",
      opportunityId: opportunity.id,
      title: "Create priority support workspace and SLA queue",
      owner: "Fulfillment Agent",
      status: "todo",
      dueDate: "2026-07-05",
      source: "provisioning"
    }
  ];

  const actions: ProvisioningAction[] = [
    {
      id: "prov_edr",
      opportunityId: opportunity.id,
      vendor: "SentinelOne",
      action: `Reserve ${deviceCount} EDR seats`,
      estimatedSpend: deviceCount * 13,
      currency: opportunity.currency,
      policyDecision: "approved",
      status: "queued"
    },
    {
      id: "prov_backup",
      opportunityId: opportunity.id,
      vendor: "BackupCloud",
      action: "Provision managed backup workspace",
      estimatedSpend: employeeCount * 7,
      currency: opportunity.currency,
      policyDecision: "approved",
      status: "queued"
    }
  ];

  const next: DemoState = {
    ...updateOpportunity(state, { stage: "ClosedWon" }),
    fulfillmentTasks: tasks,
    provisioningActions: actions
  };

  return addToolAudit(
    next,
    "Fulfillment Agent",
    "fulfillment_started",
    "Created onboarding tasks and policy-approved provisioning actions after payment.",
    {
      tasks: tasks.length,
      provisioningActions: actions.length
    }
  );
}

export function runNextStep(state: DemoState): DemoState {
  const stage = activeOpportunity(state).stage;

  switch (stage) {
    case "NewRequest":
      return runIntake(state);
    case "NeedsClarification":
      return applyClarification(state);
    case "Qualified":
      return generateQuote(state);
    case "QuoteDrafted":
      return evaluatePolicy(state);
    case "ApprovalRequired":
      return approveQuote(state);
    case "Approved":
      return createPaymentLink(state);
    case "PaymentCreated":
      return sendCustomerMessage(state);
    case "SentToCustomer":
      return markPaid(state);
    case "Paid":
      return startFulfillment(state);
    default:
      return state;
  }
}

export function runFullDemo(initialState: DemoState): DemoState {
  let state = initialState;
  let previousStage = "";

  while (activeOpportunity(state).stage !== previousStage && activeOpportunity(state).stage !== "ClosedWon") {
    previousStage = activeOpportunity(state).stage;
    state = runNextStep(state);
  }

  return state;
}

export function getActiveOpportunity(state: DemoState): Opportunity {
  return activeOpportunity(state);
}

export function getCurrentQuote(state: DemoState): Quote | undefined {
  return currentQuote(state);
}
