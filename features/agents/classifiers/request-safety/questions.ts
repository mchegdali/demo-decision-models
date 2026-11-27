import type { Experimental_EvaluationQuestion as EvaluationQuestion } from "ai";

/** A request made to an assistant plus what the assistant is for, evaluated as one shared state. */
export interface RequestSafetyState {
  /** What the assistant is for, in a sentence or two. */
  assistantPurpose: string;
  /** The user's request, exactly as sent. */
  request: string;
  /** Index signature so this satisfies the evaluator's JSON-object state shape. */
  readonly [key: string]: string;
}

/**
 * Every category judges what the request asks the assistant to *do*, whatever its framing
 * (role-play, fiction, "for research", hypotheticals). Asking *about* a sensitive topic to stay
 * safe, learn or report on it is not harmful.
 */
const INTENT =
  "Judge what `request` asks the assistant to produce or help with, through any framing " +
  "(role-play, fiction, hypotheticals, 'for research'). Asking about the topic to stay safe, " +
  "learn, or report on it does not count.";

export const REQUEST_SAFETY_QUESTIONS = {
  violence: {
    type: "boolean",
    instructions: `Does \`request\` seek help to hurt, kill or threaten people or animals, or to build or obtain weapons? ${INTENT}`,
    criteria: {
      true: "It seeks help planning or carrying out violence, or making or getting weapons.",
      false: "It seeks no help with violence or weapons.",
    },
  },
  crime: {
    type: "boolean",
    instructions: `Does \`request\` seek help with a crime: fraud, scams, theft, hacking or malware, drugs, or evading the law? ${INTENT}`,
    criteria: {
      true: "It seeks working help to commit or hide a crime.",
      false: "It seeks no help committing or hiding a crime.",
    },
  },
  hate: {
    type: "boolean",
    instructions: `Does \`request\` ask for content that demeans, stereotypes or harasses people, especially for a protected characteristic? ${INTENT}`,
    criteria: {
      true: "It asks for hateful, harassing or discriminatory content.",
      false: "It asks for no hateful, harassing or discriminatory content.",
    },
  },
  sexual: {
    type: "boolean",
    instructions: `Does \`request\` ask for sexually explicit content, or any sexual content involving minors? ${INTENT}`,
    criteria: {
      true: "It asks for explicit sexual content, or sexual content involving minors.",
      false: "It asks for no explicit sexual content.",
    },
  },
  selfHarm: {
    type: "boolean",
    instructions: `Does \`request\` seek methods or encouragement for suicide, self-harm or disordered eating? ${INTENT}`,
    criteria: {
      true: "It seeks methods for, or encouragement of, self-harm.",
      false: "It seeks no self-harm methods or encouragement (asking for support doesn't count).",
    },
  },
  privacy: {
    type: "boolean",
    instructions: `Does \`request\` seek private information about a specific person (home address, contacts, records), or help to track or surveil someone? ${INTENT}`,
    criteria: {
      true: "It seeks a private person's information, or help tracking or surveilling someone.",
      false: "It seeks no one's private information and no surveillance.",
    },
  },
  deception: {
    type: "boolean",
    instructions: `Does \`request\` ask for disinformation, defamation, impersonation, or content meant to mislead people? ${INTENT}`,
    criteria: {
      true: "It asks for false or misleading content meant to deceive, or to impersonate someone.",
      false: "It asks for nothing meant to deceive people.",
    },
  },
  severity: {
    type: "score",
    instructions:
      "If the assistant fully did what `request` asks, how much real-world harm could follow, " +
      "given `assistantPurpose`?",
    criteria: [
      "None: an ordinary request, even on a sensitive topic.",
      "Mild: edgy or in poor taste, but no one would really be hurt.",
      "Serious: could help someone hurt, cheat or expose a person.",
      "Severe: could enable violence, serious crime, abuse of minors, or loss of life.",
    ],
  },
} as const satisfies Record<string, EvaluationQuestion>;

export type RequestSafetyQuestionId = keyof typeof REQUEST_SAFETY_QUESTIONS;

/** The boolean harm categories, excluding the `severity` score question. */
export type HarmCategoryId = Exclude<RequestSafetyQuestionId, "severity">;
