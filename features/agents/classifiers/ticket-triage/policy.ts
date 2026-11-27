import type { TicketPriority, TicketQueue } from "./questions.ts";

/**
 * Thresholds on the raw judgments. Starting points, not tuned values — re-tune them against
 * real traffic, since a typed answer guarantees the interface, not that these cutoffs fit.
 */
/** Below this probability the queue pick goes to a person for manual routing. */
export const QUEUE_PROBABILITY_THRESHOLD = 0.5;
/** Expected urgency (0..2) at or above which a ticket is `high`, then `medium`. */
export const HIGH_URGENCY_THRESHOLD = 1.4;
export const MEDIUM_URGENCY_THRESHOLD = 0.6;
export const LEGAL_THREAT_THRESHOLD = 0.5;
export const CHURN_RISK_THRESHOLD = 0.6;

export type EscalationReason = "legal-threat" | "churn-risk";

export interface TicketJudgments {
  readonly queue: TicketQueue;
  /** Probability of `queue`, or `undefined` if the provider omitted the distribution. */
  readonly queueProbability: number | undefined;
  /** Expected urgency level, 0 (low) to 2 (high). */
  readonly urgency: number;
  readonly churnRisk: number;
  readonly legalThreat: number;
}

export interface TicketVerdict {
  readonly queue: TicketQueue;
  /** True when the queue pick is too unsure to route without a person. */
  readonly manualRouting: boolean;
  readonly priority: TicketPriority;
  /** Sent to a senior agent on top of its queue. */
  readonly escalate: boolean;
  readonly reasons: EscalationReason[];
  /** Every raw judgment, for re-thresholding without re-running inference. */
  readonly signals: {
    readonly queue: number | undefined;
    readonly urgency: number;
    readonly churnRisk: number;
    readonly legalThreat: number;
  };
}

export function priorityOf(urgency: number): TicketPriority {
  if (urgency >= HIGH_URGENCY_THRESHOLD) return "high";
  if (urgency >= MEDIUM_URGENCY_THRESHOLD) return "medium";
  return "low";
}

/** Routes a ticket to a queue and a priority, and escalates legal threats and churn risks. */
export function routeTicket(judgments: TicketJudgments): TicketVerdict {
  const reasons: EscalationReason[] = [];
  if (judgments.legalThreat >= LEGAL_THREAT_THRESHOLD) reasons.push("legal-threat");
  if (judgments.churnRisk >= CHURN_RISK_THRESHOLD) reasons.push("churn-risk");

  return {
    queue: judgments.queue,
    manualRouting:
      judgments.queueProbability !== undefined &&
      judgments.queueProbability < QUEUE_PROBABILITY_THRESHOLD,
    priority: priorityOf(judgments.urgency),
    escalate: reasons.length > 0,
    reasons,
    signals: {
      queue: judgments.queueProbability,
      urgency: judgments.urgency,
      churnRisk: judgments.churnRisk,
      legalThreat: judgments.legalThreat,
    },
  };
}
