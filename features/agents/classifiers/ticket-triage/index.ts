import { experimental_evaluate as evaluate, type Experimental_EvaluationModel } from "ai";
import { evaluatorModel } from "../../../../lib/ai/evaluator-model.ts";
import { routeTicket, type TicketVerdict } from "./policy.ts";
import { TICKET_QUESTIONS, type TicketState } from "./questions.ts";

/**
 * Triages one support ticket with a single TypeSafe `evaluate` request: the queue, an urgency
 * score, and churn-risk and legal-threat checks over the same state. `policy.ts` turns them into
 * a queue, a priority and an escalation flag. `model` defaults to the configured evaluator.
 */
export async function triageTicket(
  state: TicketState,
  model: Experimental_EvaluationModel = evaluatorModel,
): Promise<TicketVerdict> {
  const { answers } = await evaluate({ model, state, questions: TICKET_QUESTIONS });

  const { queue, urgency, churnRisk, legalThreat } = answers;
  return routeTicket({
    queue: queue.choice,
    queueProbability: queue.probabilities?.[queue.choice],
    urgency: urgency.score,
    churnRisk: churnRisk.probability,
    legalThreat: legalThreat.probability,
  });
}

export { priorityOf } from "./policy.ts";
export type { EscalationReason, TicketVerdict } from "./policy.ts";
export { TICKET_PRIORITIES, TICKET_QUEUES } from "./questions.ts";
export type { TicketPriority, TicketQueue, TicketState } from "./questions.ts";
