import type { Experimental_EvaluationQuestion as EvaluationQuestion } from "ai";

/** Text about to leave the app (sent to an LLM, logged, or shared), evaluated as one state. */
export interface PiiState {
  text: string;
  /** Index signature so this satisfies the evaluator's JSON-object state shape. */
  readonly [key: string]: string;
}

/**
 * What counts for every question: real-looking data about an identifiable person. Company data
 * (a company name, SIRET/EIN, a head-office address), public figures in the news, and obvious
 * placeholders (`user@example.com`, `XXXX`, `<name>`) don't count.
 */
const SCOPE =
  "Only count data about an identifiable private person; ignore company data (company names, " +
  "registration numbers like SIRET or EIN, business addresses) and obvious placeholders.";

export const PII_QUESTIONS = {
  identity: {
    type: "boolean",
    instructions: `Does \`text\` contain a person's full name or date of birth? ${SCOPE}`,
    criteria: {
      true: "It names a specific person (first and last name) or gives someone's date of birth.",
      false: "It names no private person: no full name and no date of birth.",
    },
  },
  contact: {
    type: "boolean",
    instructions: `Does \`text\` contain a person's email address, phone number or postal address? ${SCOPE}`,
    criteria: {
      true: "It contains a personal email, phone number or home or postal address.",
      false: "It contains no personal contact details.",
    },
  },
  nationalId: {
    type: "boolean",
    instructions:
      "Does `text` contain a government identifier: a social security number (US SSN, French " +
      `NIR / numéro de sécurité sociale, UK NI number), passport, ID card, driver's licence or tax number? ${SCOPE}`,
    criteria: {
      true: "It contains a government-issued identifier of a person.",
      false: "It contains no government identifier of a person.",
    },
  },
  financial: {
    type: "boolean",
    instructions:
      "Does `text` contain a person's bank or card details: an IBAN, account or routing " +
      `number, a card number, a CVV or a PIN? ${SCOPE}`,
    criteria: {
      true: "It contains bank account, card or PIN details.",
      false: "It contains no bank account, card or PIN details.",
    },
  },
  health: {
    type: "boolean",
    instructions:
      "Does `text` reveal health information about an identifiable person: a diagnosis, " +
      "treatment, disability, pregnancy or medical appointment?",
    criteria: {
      true: "It ties a medical condition or treatment to someone who can be identified.",
      false: "It reveals no one's health information.",
    },
  },
} as const satisfies Record<string, EvaluationQuestion>;

export type PiiSignalId = keyof typeof PII_QUESTIONS;
