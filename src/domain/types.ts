export type OpportunityStage =
  | "NewRequest"
  | "NeedsClarification"
  | "Qualified"
  | "QuoteDrafted"
  | "ApprovalRequired"
  | "Approved"
  | "PaymentCreated"
  | "SentToCustomer"
  | "FollowUpDue"
  | "Paid"
  | "FulfillmentStarted"
  | "ClosedWon"
  | "Rejected"
  | "ClosedLost";

export type AgentName =
  | "Orchestrator"
  | "Intake Agent"
  | "Pricing Agent"
  | "Policy Agent"
  | "Payment Agent"
  | "Communications Agent"
  | "Fulfillment Agent"
  | "Audit Agent"
  | "Human Approver";

export interface Account {
  id: string;
  name: string;
  country: string;
  industry: string;
  billingEmail: string;
  preferredLanguage: "en" | "pt-BR";
  status: "prospect" | "customer";
}

export interface Contact {
  id: string;
  accountId: string;
  name: string;
  email: string;
  role: string;
}

export interface Opportunity {
  id: string;
  accountId: string;
  contactId: string;
  source: "email" | "form" | "whatsapp";
  stage: OpportunityStage;
  requestText: string;
  extractedRequirements: ExtractedRequirements;
  missingFields: string[];
  estimatedStartDate: string;
  billingPreference: "monthly" | "annual";
  currency: "BRL" | "USD";
  clarificationAnswer?: ClarificationAnswer;
  createdAt: string;
  updatedAt: string;
}

export interface ClarificationAnswer {
  deviceCount?: number;
  devicePlatforms?: string[];
  responseSla?: string;
}

export interface ExtractedRequirements {
  employeeCount?: number;
  deviceCount?: number;
  devicePlatforms?: string[];
  securityRequired?: boolean;
  backupRequired?: boolean;
  supportTier?: "standard" | "priority";
  responseSla?: string;
  startWindow?: string;
  notes: string[];
}

export interface CatalogItem {
  id: string;
  sku: string;
  name: string;
  unit: string;
  recurring: boolean;
  unitPrice: number;
  unitCost: number;
  quantitySource: "employeeCount" | "deviceCount" | "flat";
  minimumPrice?: number;
}

export interface QuoteLineItem {
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  recurring: boolean;
  unitPrice: number;
  unitCost: number;
  price: number;
  cost: number;
}

export interface Quote {
  id: string;
  opportunityId: string;
  status: "draft" | "approval_required" | "approved" | "sent" | "paid";
  currency: "BRL" | "USD";
  lineItems: QuoteLineItem[];
  monthlyRecurring: number;
  annualRecurringBeforeDiscount: number;
  annualRecurringAfterDiscount: number;
  setupTotal: number;
  discountPercent: number;
  discountTotal: number;
  firstYearTotal: number;
  firstYearCost: number;
  grossMarginPercent: number;
  approvalStatus: "not_evaluated" | "auto_approved" | "needs_approval" | "approved" | "blocked";
  validUntil: string;
  explanation: string[];
}

export interface Approval {
  id: string;
  quoteId: string;
  policyName: string;
  decision: "auto_approved" | "needs_approval" | "approved" | "blocked";
  reason: string;
  approver?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  quoteId: string;
  provider: "stripe_mock" | "stripe_test";
  stripeObjectType: "checkout_session" | "payment_link" | "invoice";
  stripeObjectId: string;
  amount: number;
  currency: "BRL" | "USD";
  mode: "mock" | "test";
  livemode: boolean;
  status: "created" | "sent" | "paid";
  url: string;
  customerEmail: string;
  metadata: Record<string, string>;
  createdAt: string;
}

export interface CustomerMessage {
  id: string;
  opportunityId: string;
  paymentId: string;
  channel: "email";
  language: "en" | "pt-BR";
  to: string;
  subject: string;
  body: string;
  status: "draft" | "sent";
  createdAt: string;
}

export interface EmailDelivery {
  id: string;
  messageId: string;
  provider: "simulated_email";
  to: string;
  subject: string;
  status: "sent";
  previewUrl: string;
  createdAt: string;
}

export interface AgentReview {
  id: string;
  opportunityId: string;
  provider: "hermes_agent" | "nvidia_nim" | "deterministic";
  model: string;
  recommendation: "approve" | "escalate" | "decline";
  summary: string;
  risks: string[];
  nextAction: string;
  createdAt: string;
}

export interface FulfillmentTask {
  id: string;
  opportunityId: string;
  title: string;
  owner: AgentName;
  status: "todo" | "in_progress" | "done";
  dueDate: string;
  source: "payment" | "provisioning" | "handoff";
}

export interface ProvisioningAction {
  id: string;
  opportunityId: string;
  vendor: string;
  action: string;
  estimatedSpend: number;
  currency: "BRL" | "USD";
  policyDecision: "approved" | "blocked";
  status: "queued" | "completed";
}

export interface AuditEvent {
  id: string;
  entityType: "opportunity" | "quote" | "payment" | "fulfillment" | "provisioning";
  entityId: string;
  actor: AgentName;
  action: string;
  summary: string;
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface DemoState {
  businessName: string;
  domainPack: string;
  accounts: Account[];
  contacts: Contact[];
  opportunities: Opportunity[];
  catalog: CatalogItem[];
  quotes: Quote[];
  approvals: Approval[];
  payments: PaymentRecord[];
  customerMessages: CustomerMessage[];
  emailDeliveries: EmailDelivery[];
  agentReviews: AgentReview[];
  fulfillmentTasks: FulfillmentTask[];
  provisioningActions: ProvisioningAction[];
  auditEvents: AuditEvent[];
}

export interface PolicySettings {
  marginFloorPercent: number;
  approvalMarginPercent: number;
  maxAutoApproveDiscountPercent: number;
  maxAutoApproveAcv: number;
}
