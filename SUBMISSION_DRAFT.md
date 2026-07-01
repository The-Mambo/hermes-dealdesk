# Hermes DealDesk Submission

## Short Description

An agent-operated quote-to-cash system that turns messy B2B service requests into guarded proposals, verified Stripe revenue, and fulfillment work.

## Submission Description

Hermes DealDesk operates the revenue workflow for configurable B2B service businesses.

In the demo, Northstar Distribution requests managed services for 75 employees. DealDesk extracts the requirements, resolves missing device details, prices the offer from catalog rules, protects margin with deterministic policy, and routes a high-value exception for approval. A live Hermes Agent running NVIDIA Nemotron 3 Ultra reviews the commercial context and records its recommendation without bypassing those controls.

Once approved, DealDesk creates secure Stripe Checkout for $94,109.16. The Payment Agent retrieves the Session from Stripe and unlocks delivery only after Stripe reports it paid. The system then creates onboarding, inventory, and support tasks and queues policy-checked security and backup provisioning actions.

Managed services is the first domain pack. The same quote-to-cash engine can support consulting, agencies, field services, equipment rental, and other configurable B2B services.

## Hackathon Fit

- **Useful:** closes the gaps between inquiry, quote, approval, payment, and delivery.
- **Viable:** starts with managed services, where recurring seats, onboarding, service levels, and vendor costs create a clear commercial workflow.
- **Hermes:** provides contextual deal review with auditable recommendations, risks, and next actions.
- **NVIDIA:** Nemotron 3 Ultra is the reasoning model used by the Hermes profile.
- **Stripe:** creates and reconciles secure Checkout before fulfillment.
- **Safety:** deterministic margin, discount, contract value, idempotency, payment, and fulfillment rules remain authoritative.

## Verified Evidence

- Live Hermes review completed through NVIDIA Nemotron.
- Stripe sandbox Checkout completed and reconciled as paid.
- The deal reached `ClosedWon` and created three fulfillment tasks plus two provisioning actions.
- Seventeen automated tests and the production build passed.

## Scope Disclosure

Stripe runs in sandbox mode. Email delivery and vendor provisioning use adapters. Production deployment would add signed Stripe webhooks, authentication, durable storage, a transactional email provider, and vendor purchasing integrations.
