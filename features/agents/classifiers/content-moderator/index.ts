import { experimental_evaluate as evaluate, type Experimental_EvaluationModel } from "ai";
import { evaluatorModel } from "../../../../lib/ai/evaluator-model.ts";
import { routeModeration, type ModerationVerdict } from "./policy.ts";
import { MODERATION_QUESTIONS, type ModerationState } from "./questions.ts";

/**
 * Moderates one user comment with a single TypeSafe `evaluate` request: five independent
 * boolean harms plus a severity score over the same state, routed to allow/review/remove by
 * `policy.ts`. `model` defaults to the configured evaluator.
 */
export async function moderateComment(
  state: ModerationState,
  model: Experimental_EvaluationModel = evaluatorModel,
): Promise<ModerationVerdict> {
  const { answers } = await evaluate({ model, state, questions: MODERATION_QUESTIONS });

  const signals = {
    toxic: answers.toxic.probability,
    hate: answers.hate.probability,
    harassment: answers.harassment.probability,
    sexual: answers.sexual.probability,
    selfHarm: answers.selfHarm.probability,
  };

  return routeModeration(signals, answers.severity.score);
}

export type { ModerationAction, ModerationVerdict } from "./policy.ts";
export type { ModerationSignalId, ModerationState } from "./questions.ts";
