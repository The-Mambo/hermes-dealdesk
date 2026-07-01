import { formatMoney } from "./pricing";
import type { Account, CustomerMessage, Opportunity, PaymentRecord, Quote } from "./types";

export function buildEnglishQuoteEmail(params: {
  account: Account;
  opportunity: Opportunity;
  quote: Quote;
  payment: PaymentRecord;
}): CustomerMessage {
  const firstYearTotal = formatMoney(params.quote.firstYearTotal, params.quote.currency);
  const monthlyRecurring = formatMoney(params.quote.monthlyRecurring, params.quote.currency);
  const setupTotal = formatMoney(params.quote.setupTotal, params.quote.currency);

  return {
    id: `msg_${params.opportunity.id}_quote`,
    opportunityId: params.opportunity.id,
    paymentId: params.payment.id,
    channel: "email",
    language: "en",
    to: params.account.billingEmail,
    subject: `Managed services proposal for ${params.account.name}`,
    body: [
      `Hello ${params.account.name} team,`,
      "",
      "We prepared your annual managed services proposal with endpoint protection, managed backup, priority support, and onboarding for next month.",
      "",
      `Monthly services: ${monthlyRecurring}`,
      `One-time onboarding: ${setupTotal}`,
      `First-year total: ${firstYearTotal}`,
      "",
      "A secure checkout action is included with this proposal.",
      "",
      "Once Stripe confirms payment, we will schedule kickoff, collect the device inventory, and begin controlled provisioning.",
      "",
      "Alex Morgan",
      "NexoGuard Managed Services"
    ].join("\n"),
    status: "draft",
    createdAt: new Date().toISOString()
  };
}
