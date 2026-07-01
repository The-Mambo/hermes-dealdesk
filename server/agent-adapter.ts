import type { AgentReview, DemoState } from "../src/domain/types";
import { getActiveOpportunity, getCurrentQuote } from "../src/domain/workflow";

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface ReviewPayload {
  recommendation?: unknown;
  summary?: unknown;
  risks?: unknown;
  nextAction?: unknown;
}

export interface AgentRuntimeStatus {
  mode: AgentReview["provider"];
  model: string;
  hermesConfigured: boolean;
  nvidiaConfigured: boolean;
}

export function getAgentRuntimeStatus(): AgentRuntimeStatus {
  const hermesConfigured = Boolean(process.env.HERMES_API_KEY);
  const nvidiaConfigured = Boolean(process.env.NVIDIA_API_KEY);

  if (hermesConfigured) {
    return {
      mode: "hermes_agent",
      model: process.env.HERMES_MODEL ?? "hermes-agent",
      hermesConfigured,
      nvidiaConfigured
    };
  }

  if (nvidiaConfigured) {
    return {
      mode: "nvidia_nim",
      model: process.env.NVIDIA_MODEL ?? "nvidia/nemotron-3-ultra-550b-a55b",
      hermesConfigured,
      nvidiaConfigured
    };
  }

  return {
    mode: "deterministic",
    model: "dealdesk-policy-v1",
    hermesConfigured,
    nvidiaConfigured
  };
}

function buildReviewPrompt(state: DemoState): string {
  const opportunity = getActiveOpportunity(state);
  const quote = getCurrentQuote(state);
  const approval = state.approvals[0];
  const payment = state.payments[0];
  const paymentInstruction = !payment
    ? "No payment object exists yet. Do not mention payment status or payment verification."
    : payment.provider === "stripe_mock"
      ? "Payment is not externally verified. Never describe it as money received, verified, or paid through Stripe."
      : payment.status === "paid"
        ? "Payment has been externally verified by Stripe."
        : "A Stripe Checkout Session exists but is not paid. Never describe it as money received or verified.";

  return [
    "You are the DealDesk commercial operations agent for a US managed services provider.",
    "Review the deal context and recommend approve, escalate, or decline.",
    "The deterministic policy result is authoritative. Do not invent prices or override controls.",
    paymentInstruction,
    "Return only JSON with keys: recommendation, summary, risks (array of strings), nextAction.",
    JSON.stringify({
      stage: opportunity.stage,
      request: opportunity.requestText,
      requirements: opportunity.extractedRequirements,
      quote: quote
        ? {
            currency: quote.currency,
            firstYearTotal: quote.firstYearTotal,
            grossMarginPercent: quote.grossMarginPercent,
            discountPercent: quote.discountPercent,
            approvalStatus: quote.approvalStatus
          }
        : null,
      policy: approval
        ? {
            decision: approval.decision,
            reason: approval.reason
          }
        : null,
      payment: payment
        ? {
            status: payment.status,
            amount: payment.amount,
            currency: payment.currency,
            externallyVerified: payment.provider === "stripe_test" && payment.status === "paid"
          }
        : null
    })
  ].join("\n");
}

function parseReview(content: string): Omit<AgentReview, "id" | "opportunityId" | "provider" | "model" | "createdAt"> {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Agent response did not contain a JSON object.");
  }

  const payload = JSON.parse(content.slice(start, end + 1)) as ReviewPayload;
  const recommendation = ["approve", "escalate", "decline"].includes(String(payload.recommendation))
    ? (String(payload.recommendation) as AgentReview["recommendation"])
    : "escalate";
  const risks = Array.isArray(payload.risks)
    ? payload.risks.filter((item): item is string => typeof item === "string").slice(0, 4)
    : [];

  return {
    recommendation,
    summary: typeof payload.summary === "string" ? payload.summary : "Agent requested human review.",
    risks,
    nextAction: typeof payload.nextAction === "string" ? payload.nextAction : "Review the policy decision."
  };
}

async function callOpenAiCompatibleAgent(
  baseUrl: string,
  apiKey: string,
  model: string,
  prompt: string,
  nvidia: boolean
): Promise<string> {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.1,
      max_tokens: 500,
      ...(nvidia
        ? {
            chat_template_kwargs: {
              enable_thinking: false,
              force_nonempty_content: true
            }
          }
        : {})
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Agent runtime request failed: ${response.status} ${errorText}`);
  }

  const result = (await response.json()) as ChatCompletionResponse;
  const content = result.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Agent runtime returned no final response.");
  }
  return content;
}

export function createDeterministicAgentReview(state: DemoState): AgentReview {
  const opportunity = getActiveOpportunity(state);
  const quote = getCurrentQuote(state);
  const approval = state.approvals[0];
  const recommendation: AgentReview["recommendation"] =
    approval?.decision === "blocked"
      ? "decline"
      : approval?.decision === "needs_approval"
        ? "escalate"
        : quote && quote.grossMarginPercent >= 42
          ? "approve"
          : "escalate";

  return {
    id: `agent_review_${Date.now()}`,
    opportunityId: opportunity.id,
    provider: "deterministic",
    model: "dealdesk-policy-v1",
    recommendation,
    summary: approval?.reason ?? "Quote requires policy evaluation before an autonomous recommendation.",
    risks: quote && quote.firstYearTotal > 60000 ? ["Contract value exceeds the autonomous approval limit."] : [],
    nextAction: recommendation === "approve" ? "Proceed within policy controls." : "Route to a human commercial approver.",
    createdAt: new Date().toISOString()
  };
}

export async function runAgentReview(state: DemoState): Promise<AgentReview> {
  const runtime = getAgentRuntimeStatus();
  if (runtime.mode === "deterministic") {
    return createDeterministicAgentReview(state);
  }

  const opportunity = getActiveOpportunity(state);
  const prompt = buildReviewPrompt(state);
  const baseUrl =
    runtime.mode === "hermes_agent"
      ? process.env.HERMES_API_URL ?? "http://127.0.0.1:8642/v1"
      : process.env.NVIDIA_BASE_URL ?? "https://integrate.api.nvidia.com/v1";
  const apiKey =
    runtime.mode === "hermes_agent" ? process.env.HERMES_API_KEY ?? "" : process.env.NVIDIA_API_KEY ?? "";
  const content = await callOpenAiCompatibleAgent(
    baseUrl,
    apiKey,
    runtime.model,
    prompt,
    runtime.mode === "nvidia_nim"
  );
  const parsed = parseReview(content);

  return {
    id: `agent_review_${Date.now()}`,
    opportunityId: opportunity.id,
    provider: runtime.mode,
    model: runtime.model,
    ...parsed,
    createdAt: new Date().toISOString()
  };
}
