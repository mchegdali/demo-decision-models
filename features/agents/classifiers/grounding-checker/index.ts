import { experimental_evaluate as evaluate, type Experimental_EvaluationModel } from "ai";
import { evaluatorModel } from "../../../../lib/ai/evaluator-model.ts";
import {
  judgeSentence,
  routeGrounding,
  type GroundingVerdict,
  type SentenceVerdict,
} from "./policy.ts";
import { GROUNDING_QUESTIONS, type GroundingState } from "./questions.ts";

export interface CheckGroundingInput {
  readonly question: string;
  readonly context: string;
  /** The full answer; it is split into sentences and each one is checked on its own. */
  readonly answer: string;
}

/**
 * Splits text into sentences on `.`, `!`, `?` or a line break followed by whitespace. Good
 * enough for prose answers in English or French; decimals and abbreviations without a following
 * space ("v2.1", "e.g.") stay whole.
 */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /\p{L}/u.test(sentence));
}

/** Checks one answer sentence against the context with one TypeSafe `evaluate` request. */
export async function checkSentence(
  state: GroundingState,
  model: Experimental_EvaluationModel = evaluatorModel,
): Promise<SentenceVerdict> {
  const { answers } = await evaluate({ model, state, questions: GROUNDING_QUESTIONS });
  return judgeSentence({
    sentence: state.sentence,
    supported: answers.supported.probability,
    contradicted: answers.contradicted.probability,
  });
}

/**
 * Checks whether every sentence of `input.answer` is backed by `input.context`. One request per
 * sentence, sent in parallel; `policy.ts` rolls them up into grounded/partially/ungrounded.
 * `model` defaults to the configured evaluator.
 */
export async function checkGrounding(
  input: CheckGroundingInput,
  model: Experimental_EvaluationModel = evaluatorModel,
): Promise<GroundingVerdict> {
  const judgments = await Promise.all(
    splitSentences(input.answer).map((sentence) =>
      checkSentence({ question: input.question, context: input.context, sentence }, model),
    ),
  );
  return routeGrounding(judgments);
}

export type { GroundingStatus, GroundingVerdict, SentenceVerdict } from "./policy.ts";
export type { GroundingState } from "./questions.ts";
