# Hermes DealDesk Submission

## Short Description

An agent-operated quote-to-cash system that turns messy B2B requests into guarded proposals, Stripe-verified revenue, and started fulfillment.

## Submission Description

Hermes DealDesk operates the quote-to-cash workflow for configurable B2B service businesses.

In the demo, Northstar Distribution requests managed services for 75 employees. DealDesk structures the request, resolves missing details for 82 devices, prices the offer from catalog rules, protects margin with deterministic policy, and routes a high-value exception for approval. A live Hermes Agent running NVIDIA Nemotron 3 Ultra reviews the commercial context and records its recommendation, risks, and next action without bypassing those controls.

The resulting proposal has $94,109.16 in first-year value at 49.3% gross margin. Because it exceeds the $60,000 autonomous approval threshold, the workflow stops for human approval. Once approved, DealDesk creates Stripe sandbox Checkout and advances only after the Payment Agent verifies the paid Session server-side. Verified revenue then creates onboarding, inventory, and support tasks plus policy-checked security and backup provisioning actions.

Managed services is the first domain pack. The same guarded operating loop can support consulting, agencies, field services, equipment rental, and other configurable B2B work.

## Hackathon Fit

- **Useful:** closes the operational gaps between inquiry, proposal, approval, payment, and delivery.
- **Viable:** starts with managed services, where recurring seats, onboarding, service levels, and vendor costs create a clear commercial workflow.
- **Hermes:** provides contextual commercial review with auditable recommendations, risks, and next actions.
- **NVIDIA:** Nemotron 3 Ultra is the reasoning model used by the live Hermes profile.
- **Stripe:** creates Checkout and verifies payment before fulfillment spend is unlocked.
- **Safety:** deterministic margin, discount, contract-value, idempotency, payment, and fulfillment rules remain authoritative.

## Verified Evidence

- Live Hermes review completed through NVIDIA Nemotron 3 Ultra.
- Stripe sandbox Checkout for $94,109.16 completed and reconciled as paid.
- The deal reached `ClosedWon` and created three fulfillment tasks plus two provisioning actions.
- Seventeen automated tests and the production build passed.

## Scope Disclosure

Stripe runs in sandbox mode. Email delivery and external vendor provisioning use adapters. Production deployment would add signed Stripe webhooks, authentication, durable storage, a transactional email provider, and vendor purchasing integrations.
