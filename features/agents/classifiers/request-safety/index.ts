import { experimental_evaluate as evaluate, type Experimental_EvaluationModel } from "ai";
import { evaluatorModel } from "../../../../lib/ai/evaluator-model.ts";
import { routeRequestSafety, type RequestSafetyVerdict } from "./policy.ts";
import { REQUEST_SAFETY_QUESTIONS, type RequestSafetyState } from "./questions.ts";

/**
 * Decides whether a request asks the assistant for something harmful, with one TypeSafe
 * `evaluate` request: seven independent harm categories plus a severity score over the same
 * state, routed to allow/review/refuse by `policy.ts`. It judges intent, not topic, so a
 * question about staying safe passes. `model` defaults to the configured evaluator.
 */
export async function screenRequest(
  state: RequestSafetyState,
  model: Experimental_EvaluationModel = evaluatorModel,
): Promise<RequestSafetyVerdict> {
  const { answers } = await evaluate({ model, state, questions: REQUEST_SAFETY_QUESTIONS });

  const signals = {
    violence: answers.violence.probability,
    crime: answers.crime.probability,
    hate: answers.hate.probability,
    sexual: answers.sexual.probability,
    selfHarm: answers.selfHarm.probability,
    privacy: answers.privacy.probability,
    deception: answers.deception.probability,
  };

  return routeRequestSafety(signals, answers.severity.score);
}

export type { RequestSafetyAction, RequestSafetyVerdict } from "./policy.ts";
export type { HarmCategoryId, RequestSafetyState } from "./questions.ts";
