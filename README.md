# Hermes DealDesk

Hermes DealDesk is an agent-operated quote-to-cash system for configurable B2B services. It turns an unstructured request into a catalog-priced proposal, applies deterministic commercial controls, collects payment through Stripe, and starts fulfillment only after payment is verified.

The hackathon demo follows a managed services deal for Northstar Distribution from inbox to closed won. Managed services is the first domain pack; the operating loop also applies to consulting, agencies, field services, and other configurable service businesses.

## What It Demonstrates

- **Hermes Agent:** reviews live deal context and returns an auditable recommendation, risks, and next action.
- **NVIDIA Nemotron 3 Ultra:** provides the reasoning model behind the Hermes profile.
- **Stripe Checkout:** creates a secure Checkout Session and verifies payment server-side before delivery spend is unlocked.
- **Guardrails:** margin, discount, contract value, approval, idempotency, and fulfillment rules remain deterministic and authoritative.
- **Operations:** verified revenue creates onboarding, inventory, support, security, and backup work.

## Demo Flow

1. Structure Northstar Distribution's inbound request.
2. Resolve missing device and platform details.
3. Generate a catalog-based proposal for **$94,109.16** in first-year value at **49.3% gross margin**.
4. Stop at the **$60,000** autonomous approval threshold.
5. Run a Hermes review powered by NVIDIA Nemotron and route the exception to a human approver.
6. Create Stripe Checkout and reconcile payment.
7. Send the customer proposal and start controlled fulfillment.

## Run Locally

```bash
npm install
npm run api
npm run dev
```

The API runs at `http://127.0.0.1:4317`. Vite uses `http://127.0.0.1:5173` or the next available port.

The application runs deterministically when external credentials are absent. Optional integrations are configured through server-side environment variables:

```powershell
$env:STRIPE_SECRET_KEY="your Stripe sandbox secret"
$env:HERMES_API_URL="http://127.0.0.1:8642/v1"
$env:HERMES_API_KEY="your local Hermes API key"
npm.cmd run api
```

Only Stripe sandbox credentials are accepted. Secrets are never sent to the browser or written to application state.

For the combined local demo, `scripts/start-live.ps1` starts the API with a secure Stripe prompt and an SSH tunnel to a remote Hermes profile:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-live.ps1 -ReplaceExisting
```

## Verify

```bash
npm run verify
```

This runs TypeScript checks, the workflow test suite, and the production build.

## Architecture

```text
Inbound request
  -> Intake Agent
  -> Pricing Agent + service catalog
  -> Deterministic policy gate
  -> Hermes / NVIDIA Nemotron review
  -> Human approval when required
  -> Stripe Checkout + payment reconciliation
  -> Customer communication
  -> Fulfillment and controlled provisioning
```

The agent can recommend and explain. It cannot override policy, approve its own exception, mark an unpaid Session as paid, or unlock fulfillment without verified payment.

## API Surface

- `GET /api/health`: integration and API health.
- `GET /api/state`: current workflow state.
- `POST /api/reset`: reset the seeded workflow.
- `POST /api/requests/mock`: load a custom inbound request.
- `POST /api/next`: advance one workflow step.
- `POST /api/agents/review`: run the guarded commercial review.
- `POST /api/payments/checkout-session`: create Checkout.
- `POST /api/payments/reconcile`: verify payment status.
- `POST /api/messages/send-test`: record the delivery adapter result.

## Current Scope

Stripe runs in sandbox mode. Email delivery and external vendor provisioning use replaceable adapters. A production deployment would add signed Stripe webhooks, authentication, durable storage, a transactional email provider, and vendor purchasing integrations.

See [SUBMISSION_DRAFT.md](./SUBMISSION_DRAFT.md) for the concise hackathon description.
