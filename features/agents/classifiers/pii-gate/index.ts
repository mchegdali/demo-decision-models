import { experimental_evaluate as evaluate, type Experimental_EvaluationModel } from "ai";
import { evaluatorModel } from "../../../../lib/ai/evaluator-model.ts";
import { routePii, type PiiVerdict } from "./policy.ts";
import { PII_QUESTIONS, type PiiState } from "./questions.ts";

/**
 * Decides whether text may leave the app, with one TypeSafe `evaluate` request: five
 * independent booleans, one per kind of personal data, routed to pass/redact/block by
 * `policy.ts`. It runs before any LLM call, so personal data is caught before it is sent.
 * It only decides; masking the spans is left to code. `model` defaults to the configured
 * evaluator.
 */
export async function screenPii(
  state: PiiState,
  model: Experimental_EvaluationModel = evaluatorModel,
): Promise<PiiVerdict> {
  const { answers } = await evaluate({ model, state, questions: PII_QUESTIONS });

  return routePii({
    identity: answers.identity.probability,
    contact: answers.contact.probability,
    nationalId: answers.nationalId.probability,
    financial: answers.financial.probability,
    health: answers.health.probability,
  });
}

export { BLOCKING_SIGNALS } from "./policy.ts";
export type { PiiAction, PiiVerdict } from "./policy.ts";
export type { PiiSignalId, PiiState } from "./questions.ts";
