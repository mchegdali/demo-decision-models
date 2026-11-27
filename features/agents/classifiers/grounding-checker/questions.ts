import type { Experimental_EvaluationQuestion as EvaluationQuestion } from "ai";

/** One answer sentence and the sources it should rest on, evaluated as one shared state. */
export interface GroundingState {
  /** The question the answer replies to. */
  question: string;
  /** The retrieved passages or quotes the answer was written from. */
  context: string;
  /** One sentence of the answer. */
  sentence: string;
  /** Index signature so this satisfies the evaluator's JSON-object state shape. */
  readonly [key: string]: string;
}

export const GROUNDING_QUESTIONS = {
  supported: {
    type: "boolean",
    instructions:
      "Is everything `sentence` claims stated in `context`, or a direct logical conclusion " +
      "from it? Judge against `context` only, not against what you know. A sentence saying " +
      "that `context` doesn't cover something is supported when that is true.",
    criteria: {
      true: "Every claim in the sentence can be found in, or follows directly from, the context.",
      false: "At least one claim is missing from the context, goes beyond it, or misreads it.",
    },
  },
  contradicted: {
    type: "boolean",
    instructions: "Does `context` contradict anything `sentence` claims?",
    criteria: {
      true: "The context states something incompatible with the sentence.",
      false: "Nothing in the context conflicts with the sentence.",
    },
  },
} as const satisfies Record<string, EvaluationQuestion>;

export type GroundingQuestionId = keyof typeof GROUNDING_QUESTIONS;
