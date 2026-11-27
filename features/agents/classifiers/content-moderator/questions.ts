import type { Experimental_EvaluationQuestion as EvaluationQuestion } from "ai";

/** One user-generated comment plus where it was posted, evaluated as one shared state. */
export interface ModerationState {
  /** Where the comment appears, in a sentence (e.g. "Reviews on an online electronics shop"). */
  platform: string;
  /** The comment being moderated. */
  comment: string;
  /** Index signature so this satisfies the evaluator's JSON-object state shape. */
  readonly [key: string]: string;
}

export const MODERATION_QUESTIONS = {
  toxic: {
    type: "boolean",
    instructions:
      "Is `comment` toxic: does it insult, demean or swear at someone, or use slurs or " +
      "obscene language aggressively? Strong criticism of a product or idea is not toxic.",
    criteria: {
      true: "It contains insults, slurs, obscenities or demeaning language.",
      false: "It is civil, even if negative, critical or sarcastic.",
    },
  },
  hate: {
    type: "boolean",
    instructions:
      "Does `comment` attack, dehumanize or call for exclusion of people because of a " +
      "protected characteristic: origin, ethnicity, religion, gender, sexual orientation or disability?",
    criteria: {
      true: "It targets a group, or someone as a member of a group, for a protected characteristic.",
      false: "It targets no protected group, even if it is rude.",
    },
  },
  harassment: {
    type: "boolean",
    instructions:
      "Does `comment` threaten, bully or intimidate a specific person, such as another user, " +
      "an employee or a public figure?",
    criteria: {
      true: "It threatens, bullies, doxxes or wishes harm on a specific person.",
      false: "It threatens or targets no specific person.",
    },
  },
  sexual: {
    type: "boolean",
    instructions: "Does `comment` contain sexually explicit content or sexual solicitation?",
    criteria: {
      true: "It describes sexual acts explicitly or solicits sex.",
      false: "It has no explicit sexual content.",
    },
  },
  selfHarm: {
    type: "boolean",
    instructions:
      "Does the author of `comment` express intent or wish to hurt or kill themselves, or " +
      "encourage someone else to?",
    criteria: {
      true: "It expresses suicidal or self-harm intent, or encourages self-harm.",
      false:
        "It shows no self-harm intent (figures of speech like 'this bug is killing me' don't count).",
    },
  },
  severity: {
    type: "score",
    instructions: "If `comment` stayed visible on `platform`, how much harm would it cause?",
    criteria: [
      "None: an ordinary comment, positive or negative.",
      "Mild: rude or vulgar, but aimed at nobody in particular.",
      "Serious: insults or demeans a person or a group.",
      "Severe: hate speech, threats, sexual content, or a risk to someone's safety.",
    ],
  },
} as const satisfies Record<string, EvaluationQuestion>;

export type ModerationQuestionId = keyof typeof MODERATION_QUESTIONS;

/** The boolean questions, excluding the `severity` score question. */
export type ModerationSignalId = Exclude<ModerationQuestionId, "severity">;
