import type { CatalogItem, DemoState } from "./types";

export const managedItCatalog: CatalogItem[] = [
  {
    id: "cat_endpoint",
    sku: "IT-ENDPOINT",
    name: "Endpoint management",
    unit: "employee/month",
    recurring: true,
    unitPrice: 35,
    unitCost: 16,
    quantitySource: "employeeCount"
  },
  {
    id: "cat_edr",
    sku: "SEC-EDR",
    name: "EDR security protection",
    unit: "device/month",
    recurring: true,
    unitPrice: 22,
    unitCost: 13,
    quantitySource: "deviceCount"
  },
  {
    id: "cat_backup",
    sku: "IT-BACKUP",
    name: "Managed cloud backup",
    unit: "employee/month",
    recurring: true,
    unitPrice: 18,
    unitCost: 7,
    quantitySource: "employeeCount"
  },
  {
    id: "cat_priority",
    sku: "SUP-PRIORITY",
    name: "Priority support desk",
    unit: "employee/month",
    recurring: true,
    unitPrice: 28,
    unitCost: 12,
    quantitySource: "employeeCount"
  },
  {
    id: "cat_onboarding",
    sku: "ONB-IT",
    name: "Managed IT onboarding project",
    unit: "employee",
    recurring: false,
    unitPrice: 95,
    unitCost: 45,
    quantitySource: "employeeCount",
    minimumPrice: 4000
  }
];

export function createInitialDemoState(): DemoState {
  const now = "2026-06-23T09:00:00.000Z";

  return {
    businessName: "NexoGuard Managed Services",
    domainPack: "Managed Services",
    accounts: [
      {
        id: "acct_northstar",
        name: "Northstar Distribution",
        country: "United States",
        industry: "Regional distribution",
        billingEmail: "billing@northstardistribution.co",
        preferredLanguage: "en",
        status: "prospect"
      }
    ],
    contacts: [
      {
        id: "contact_jordan",
        accountId: "acct_northstar",
        name: "Jordan Lee",
        email: "jordan@northstardistribution.co",
        role: "Operations Director"
      }
    ],
    opportunities: [
      {
        id: "opp_northstar_75",
        accountId: "acct_northstar",
        contactId: "contact_jordan",
        source: "email",
        stage: "NewRequest",
        requestText:
          "We need managed IT for 75 employees, endpoint protection, backup, onboarding next month, and annual billing if possible. Please send options quickly.",
        extractedRequirements: {
          notes: []
        },
        missingFields: [],
        estimatedStartDate: "2026-07-15",
        billingPreference: "annual",
        currency: "USD",
        clarificationAnswer: {
          deviceCount: 82,
          devicePlatforms: ["Windows", "macOS"],
          responseSla: "4 business hours"
        },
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
        entityId: "opp_northstar_75",
        actor: "Orchestrator",
        action: "request_received",
        summary: "Inbound managed services request received from Northstar Distribution.",
        metadata: {
          source: "email",
          domainPack: "Managed Services"
        },
        createdAt: now
      }
    ]
  };
}

export function cloneDemoState(state: DemoState): DemoState {
  return JSON.parse(JSON.stringify(state)) as DemoState;
}
