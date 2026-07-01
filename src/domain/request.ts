import { managedItCatalog } from "./seed";
import type { ClarificationAnswer, DemoState, ExtractedRequirements } from "./types";

export interface RequestDraft {
  accountName: string;
  country: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  contactRole: string;
  billingEmail: string;
  source: "email" | "form" | "whatsapp";
  requestText: string;
  employeeCount?: number;
  deviceCount?: number;
  devicePlatforms: string[];
  responseSla: string;
  billingPreference: "monthly" | "annual";
  currency: "BRL" | "USD";
}

export const defaultRequestDraft: RequestDraft = {
  accountName: "Northstar Distribution",
  country: "United States",
  industry: "Regional distribution",
  contactName: "Jordan Lee",
  contactEmail: "jordan@northstardistribution.co",
  contactRole: "Operations Director",
  billingEmail: "billing@northstardistribution.co",
  source: "email",
  requestText:
    "We need managed IT for 75 employees, endpoint protection, backup, onboarding next month, and annual billing if possible. Please send options quickly.",
  employeeCount: 75,
  deviceCount: 82,
  devicePlatforms: ["Windows", "macOS"],
  responseSla: "4 business hours",
  billingPreference: "annual",
  currency: "USD"
};

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return slug || "account";
}

function firstNumberBefore(text: string, terms: string[]): number | undefined {
  const escapedTerms = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(\\d{1,5})\\s*(?:${escapedTerms.join("|")})`, "i");
  const match = text.match(pattern);
  return match?.[1] ? Number(match[1]) : undefined;
}

export function extractRequirementsFromText(text: string): ExtractedRequirements {
  const employeeCount = firstNumberBefore(text, [
    "employees",
    "employee",
    "people",
    "users",
    "staff",
    "colaboradores",
    "funcionarios",
    "funcionarios"
  ]);
  const deviceCount = firstNumberBefore(text, [
    "devices",
    "device",
    "endpoints",
    "endpoint",
    "laptops",
    "workstations",
    "maquinas"
  ]);
  const platforms = [
    /windows/i.test(text) ? "Windows" : undefined,
    /macos|mac os|macbook|apple/i.test(text) ? "macOS" : undefined,
    /linux/i.test(text) ? "Linux" : undefined
  ].filter((item): item is string => Boolean(item));

  return {
    employeeCount,
    deviceCount,
    devicePlatforms: platforms.length > 0 ? platforms : undefined,
    securityRequired: /endpoint|edr|security|cyber|protection|seguranca/i.test(text),
    backupRequired: /backup|restore|disaster recovery/i.test(text),
    supportTier: /priority|urgent|sla|prioritario/i.test(text) ? "priority" : "standard",
    startWindow: /next month|proximo mes/i.test(text) ? "next month" : undefined,
    notes: []
  };
}

export function normalizeRequestDraft(input: Partial<RequestDraft>): RequestDraft {
  const textRequirements = extractRequirementsFromText(input.requestText ?? defaultRequestDraft.requestText);

  return {
    ...defaultRequestDraft,
    ...input,
    employeeCount: input.employeeCount ?? textRequirements.employeeCount ?? defaultRequestDraft.employeeCount,
    deviceCount: input.deviceCount ?? defaultRequestDraft.deviceCount,
    devicePlatforms:
      input.devicePlatforms && input.devicePlatforms.length > 0
        ? input.devicePlatforms
        : defaultRequestDraft.devicePlatforms,
    billingPreference:
      input.billingPreference ??
      (/monthly|mensal/i.test(input.requestText ?? "") ? "monthly" : defaultRequestDraft.billingPreference),
    currency: input.currency ?? defaultRequestDraft.currency
  };
}

export function createDemoStateFromRequestDraft(input: Partial<RequestDraft>): DemoState {
  const draft = normalizeRequestDraft(input);
  const now = new Date().toISOString();
  const accountSlug = slugify(draft.accountName);
  const accountId = `acct_${accountSlug}`;
  const contactId = `contact_${accountSlug}`;
  const opportunityId = `opp_${accountSlug}_${draft.employeeCount ?? "x"}`;
  const clarificationAnswer: ClarificationAnswer = {
    deviceCount: draft.deviceCount,
    devicePlatforms: draft.devicePlatforms,
    responseSla: draft.responseSla
  };

  return {
    businessName: "NexoGuard Managed Services",
    domainPack: "Managed Services",
    accounts: [
      {
        id: accountId,
        name: draft.accountName,
        country: draft.country,
        industry: draft.industry,
        billingEmail: draft.billingEmail,
        preferredLanguage: "en",
        status: "prospect"
      }
    ],
    contacts: [
      {
        id: contactId,
        accountId,
        name: draft.contactName,
        email: draft.contactEmail,
        role: draft.contactRole
      }
    ],
    opportunities: [
      {
        id: opportunityId,
        accountId,
        contactId,
        source: draft.source,
        stage: "NewRequest",
        requestText: draft.requestText,
        extractedRequirements: {
          notes: []
        },
        missingFields: [],
        estimatedStartDate: "2026-07-15",
        billingPreference: draft.billingPreference,
        currency: draft.currency,
        clarificationAnswer,
        createdAt: now,
        updatedAt: now
      }
    ],
    catalog: managedItCatalog,
    quotes: [],
    approvals: [],
    payments: [],
    customerMessages: [],
    emailDeliveries: [],
    agentReviews: [],
    fulfillmentTasks: [],
    provisioningActions: [],
    auditEvents: [
      {
        id: "audit_seed",
        entityType: "opportunity",
        entityId: opportunityId,
        actor: "Orchestrator",
        action: "request_received",
        summary: `Inbound managed IT request received from ${draft.accountName}.`,
        metadata: {
          source: draft.source,
          domainPack: "Managed Services"
        },
        createdAt: now
      }
    ]
  };
}
