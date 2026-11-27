import type { Experimental_EvaluationQuestion as EvaluationQuestion } from "ai";

/** One inbound support ticket, evaluated as one shared state. */
export interface TicketState {
  /** The ticket as the customer wrote it: subject line, if any, then the body. */
  ticket: string;
  /** Index signature so this satisfies the evaluator's JSON-object state shape. */
  readonly [key: string]: string;
}

export const TICKET_QUEUES = [
  "billing",
  "technical",
  "outage",
  "returns",
  "sales",
  "general",
] as const;
export type TicketQueue = (typeof TICKET_QUEUES)[number];

/** Urgency levels, in Score order (index 0 = low). */
export const TICKET_PRIORITIES = ["low", "medium", "high"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_QUESTIONS = {
  queue: {
    type: "choice",
    instructions:
      "Which support team should handle `ticket`? Judge what the customer needs done, not " +
      "the product it mentions.",
    criteria: {
      billing:
        "Invoices, charges, refunds, payment methods, subscriptions or pricing on an existing account.",
      technical:
        "A problem with the customer's own product, software, device, integration or account " +
        "access to troubleshoot, or how to use or configure something.",
      outage:
        "A service that is down, degraded or under maintenance for many users, not one " +
        "customer's own setup.",
      returns:
        "Returning, exchanging or replacing a purchased item, or a damaged, wrong or missing delivery.",
      sales:
        "Buying: a quote, a demo, plans or features before purchase, or upgrading to a bigger offer.",
      general: "Anything else: feedback, general questions, or requests no other team covers.",
    },
  },
  urgency: {
    type: "score",
    instructions: "How urgently does `ticket` need a response?",
    criteria: [
      "Low: a question, a request or a minor inconvenience with a workaround; it can wait.",
      "Medium: something doesn't work as expected for this customer, but they can still work.",
      "High: business-critical work is blocked, data, money or security is at risk, or there " +
        "is a hard deadline.",
    ],
  },
  churnRisk: {
    type: "boolean",
    instructions:
      "Does the customer say or clearly imply they may cancel, leave for a competitor, or stop paying?",
    criteria: {
      true: "They mention cancelling, switching provider, not renewing, or stopping payment.",
      false: "They want the issue solved and say nothing about leaving.",
    },
  },
  legalThreat: {
    type: "boolean",
    instructions:
      "Does `ticket` threaten legal action or a formal complaint: a lawyer, a court, a " +
      "regulator or consumer authority (e.g. a GDPR complaint), or a bank chargeback?",
    criteria: {
      true: "It threatens or announces legal action, a regulator complaint or a chargeback.",
      false: "It contains no legal or regulatory threat, however unhappy the customer is.",
    },
  },
} as const satisfies Record<string, EvaluationQuestion>;

export type TicketQuestionId = keyof typeof TICKET_QUESTIONS;
