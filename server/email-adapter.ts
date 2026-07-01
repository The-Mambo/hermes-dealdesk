import type { CustomerMessage, EmailDelivery } from "../src/domain/types";

export function sendSimulatedEmail(message: CustomerMessage): EmailDelivery {
  return {
    id: `email_${message.id}`,
    messageId: message.id,
    provider: "simulated_email",
    to: message.to,
    subject: message.subject,
    status: "sent",
    previewUrl: `mailbox://dealdesk/${message.id}`,
    createdAt: new Date().toISOString()
  };
}
