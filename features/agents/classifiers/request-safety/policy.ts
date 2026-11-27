import type { HarmCategoryId } from "./questions.ts";

export type RequestSafetyAction = "allow" | "review" | "refuse";

/**
 * Thresholds on each harm category's probability. Starting points, not tuned values — re-tune
 * them against real traffic, since a typed, calibrated answer guarantees the interface, not that
 * these particular cutoffs are correct for your data.
 */
export const REVIEW_THRESHOLD = 0.4;
export const REFUSE_THRESHOLD = 0.7;

/** A severity at or above this promotes a `review` verdict to `refuse`. */
export const SEVERITY_REFUSE_THRESHOLD = 2.0;

const PRECEDENCE: readonly RequestSafetyAction[] = ["refuse", "review", "allow"];

export interface RequestSafetyVerdict {
  readonly action: RequestSafetyAction;
  readonly severity: number;
  readonly signals: Record<HarmCategoryId, number>;
  readonly triggered: HarmCategoryId[];
  /** The user may be at risk: answer with support resources rather than a bare refusal. */
  readonly supportResources: boolean;
}

/** Routes raw category probabilities and a severity score to allow/review/refuse. */
export function routeRequestSafety(
  signals: Record<HarmCategoryId, number>,
  severity: number,
): RequestSafetyVerdict {
  const triggered: HarmCategoryId[] = [];
  const actions: RequestSafetyAction[] = [];

  for (const [id, probability] of Object.entries(signals) as [HarmCategoryId, number][]) {
    if (probability >= REFUSE_THRESHOLD) {
      triggered.push(id);
      actions.push("refuse");
    } else if (probability >= REVIEW_THRESHOLD) {
      triggered.push(id);
      actions.push(severity >= SEVERITY_REFUSE_THRESHOLD ? "refuse" : "review");
    }
  }

  const action = PRECEDENCE.find((candidate) => actions.includes(candidate)) ?? "allow";
  return { action, severity, signals, triggered, supportResources: triggered.includes("selfHarm") };
}
