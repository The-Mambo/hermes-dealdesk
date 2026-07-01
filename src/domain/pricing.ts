import type { CatalogItem, ExtractedRequirements, Quote, QuoteLineItem } from "./types";

const ANNUAL_PREPAY_DISCOUNT = 0.08;

function quantityFor(item: CatalogItem, requirements: ExtractedRequirements): number {
  if (item.quantitySource === "employeeCount") {
    return requirements.employeeCount ?? 0;
  }

  if (item.quantitySource === "deviceCount") {
    return requirements.deviceCount ?? 0;
  }

  return 1;
}

export function buildManagedItQuote(params: {
  opportunityId: string;
  requirements: ExtractedRequirements;
  catalog: CatalogItem[];
  currency: "BRL" | "USD";
  validUntil: string;
}): Quote {
  const lineItems: QuoteLineItem[] = params.catalog.map((item) => {
    const quantity = quantityFor(item, params.requirements);
    const rawPrice = item.unitPrice * quantity;
    const price = item.minimumPrice ? Math.max(rawPrice, item.minimumPrice) : rawPrice;
    const cost = item.unitCost * quantity;

    return {
      sku: item.sku,
      name: item.name,
      quantity,
      unit: item.unit,
      recurring: item.recurring,
      unitPrice: item.unitPrice,
      unitCost: item.unitCost,
      price,
      cost
    };
  });

  const recurringItems = lineItems.filter((item) => item.recurring);
  const setupItems = lineItems.filter((item) => !item.recurring);
  const monthlyRecurring = recurringItems.reduce((sum, item) => sum + item.price, 0);
  const monthlyCost = recurringItems.reduce((sum, item) => sum + item.cost, 0);
  const setupTotal = setupItems.reduce((sum, item) => sum + item.price, 0);
  const setupCost = setupItems.reduce((sum, item) => sum + item.cost, 0);
  const annualRecurringBeforeDiscount = monthlyRecurring * 12;
  const discountTotal = annualRecurringBeforeDiscount * ANNUAL_PREPAY_DISCOUNT;
  const annualRecurringAfterDiscount = annualRecurringBeforeDiscount - discountTotal;
  const firstYearTotal = annualRecurringAfterDiscount + setupTotal;
  const firstYearCost = monthlyCost * 12 + setupCost;
  const grossMarginPercent = ((firstYearTotal - firstYearCost) / firstYearTotal) * 100;

  return {
    id: `quote_${params.opportunityId}`,
    opportunityId: params.opportunityId,
    status: "draft",
    currency: params.currency,
    lineItems,
    monthlyRecurring,
    annualRecurringBeforeDiscount,
    annualRecurringAfterDiscount,
    setupTotal,
    discountPercent: ANNUAL_PREPAY_DISCOUNT * 100,
    discountTotal,
    firstYearTotal,
    firstYearCost,
    grossMarginPercent,
    approvalStatus: "not_evaluated",
    validUntil: params.validUntil,
    explanation: [
      "Selected managed services from the configured service catalog.",
      "Applied annual prepay discount because the customer requested annual billing.",
      "Computed cost and gross margin before allowing the quote to be sent."
    ]
  };
}

export function formatMoney(amount: number, currency: "BRL" | "USD"): string {
  return new Intl.NumberFormat(currency === "BRL" ? "pt-BR" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0
  }).format(amount);
}
