import { formatMoney } from "./pricing";
import type { Approval, PolicySettings, Quote } from "./types";

export const defaultPolicySettings: PolicySettings = {
  marginFloorPercent: 42,
  approvalMarginPercent: 45,
  maxAutoApproveDiscountPercent: 10,
  maxAutoApproveAcv: 60000
};

export function evaluateQuotePolicy(
  quote: Quote,
  settings: PolicySettings = defaultPolicySettings
): { quote: Quote; approval: Approval } {
  const reasons: string[] = [];
  let decision: Approval["decision"] = "auto_approved";

  if (quote.grossMarginPercent < settings.marginFloorPercent) {
    decision = "blocked";
    reasons.push(
      `Gross margin ${quote.grossMarginPercent.toFixed(1)}% is below the hard floor of ${settings.marginFloorPercent}%.`
    );
  }

  if (quote.grossMarginPercent < settings.approvalMarginPercent && decision !== "blocked") {
    decision = "needs_approval";
    reasons.push(
      `Gross margin ${quote.grossMarginPercent.toFixed(1)}% is below the auto-approval threshold of ${settings.approvalMarginPercent}%.`
    );
  }

  if (quote.discountPercent > settings.maxAutoApproveDiscountPercent && decision !== "blocked") {
    decision = "needs_approval";
    reasons.push(
      `Discount ${quote.discountPercent.toFixed(1)}% exceeds the ${settings.maxAutoApproveDiscountPercent}% auto-approval limit.`
    );
  }

  if (quote.firstYearTotal > settings.maxAutoApproveAcv && decision !== "blocked") {
    decision = "needs_approval";
    reasons.push(
      `First-year value ${formatMoney(quote.firstYearTotal, quote.currency)} exceeds the ${formatMoney(settings.maxAutoApproveAcv, quote.currency)} auto-approval limit.`
    );
  }

  if (reasons.length === 0) {
    reasons.push("Quote is inside margin, discount, and ACV guardrails.");
  }

  return {
    quote: {
      ...quote,
      status: decision === "auto_approved" ? "approved" : decision === "blocked" ? "draft" : "approval_required",
      approvalStatus: decision
    },
    approval: {
      id: `approval_${quote.id}`,
      quoteId: quote.id,
      policyName: "Managed Services quote guardrails",
      decision,
      reason: reasons.join(" "),
      createdAt: new Date().toISOString()
    }
  };
}
