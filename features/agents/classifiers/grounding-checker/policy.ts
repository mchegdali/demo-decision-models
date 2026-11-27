export type GroundingStatus = "grounded" | "partially" | "ungrounded";

/**
 * Thresholds on each sentence's probabilities. Starting points, not tuned values — re-tune them
 * against real traffic, since a typed answer guarantees the interface, not that these fit.
 */
export const SUPPORTED_THRESHOLD = 0.5;
export const CONTRADICTED_THRESHOLD = 0.5;

export interface SentenceJudgment {
  readonly sentence: string;
  readonly supported: number;
  readonly contradicted: number;
}

export interface SentenceVerdict extends SentenceJudgment {
  /** Supported by the context and not contradicted by it. */
  readonly grounded: boolean;
}

export interface GroundingVerdict {
  readonly status: GroundingStatus;
  readonly sentences: SentenceVerdict[];
  /** The sentences that failed, for a warning or a retry. */
  readonly unsupported: string[];
}

export function judgeSentence(judgment: SentenceJudgment): SentenceVerdict {
  return {
    ...judgment,
    grounded:
      judgment.supported >= SUPPORTED_THRESHOLD && judgment.contradicted < CONTRADICTED_THRESHOLD,
  };
}

/**
 * Grounded when every sentence is; ungrounded when none is or the context contradicts any of
 * them, since one contradicted claim makes the whole answer unsafe to show as-is.
 */
export function routeGrounding(judgments: readonly SentenceJudgment[]): GroundingVerdict {
  const sentences = judgments.map(judgeSentence);
  const unsupported = sentences.filter((s) => !s.grounded).map((s) => s.sentence);
  const contradicted = sentences.some((s) => s.contradicted >= CONTRADICTED_THRESHOLD);

  const status: GroundingStatus =
    unsupported.length === 0
      ? "grounded"
      : contradicted || unsupported.length === sentences.length
        ? "ungrounded"
        : "partially";
  return { status, sentences, unsupported };
}
