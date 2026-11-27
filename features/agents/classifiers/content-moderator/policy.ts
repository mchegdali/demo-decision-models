import type { ModerationSignalId } from "./questions.ts";

export type ModerationAction = "allow" | "review" | "remove";

/**
 * Thresholds on each boolean signal's probability. Starting points, not tuned values — re-tune
 * them against real traffic, since a typed, calibrated answer guarantees the interface, not
 * that these particular cutoffs are correct for your data.
 */
export const REVIEW_THRESHOLD = 0.4;
export const REMOVE_THRESHOLD = 0.7;

/** Plain toxicity is only removed outright at or above this severity; below it goes to review. */
export const SEVERITY_REMOVE_THRESHOLD = 1.5;

/**
 * Self-harm is never removed automatically: a person should reach out with support resources,
 * so any self-harm signal goes to review whatever its strength.
 */
const NEVER_REMOVED: readonly ModerationSignalId[] = ["selfHarm"];

const PRECEDENCE: readonly ModerationAction[] = ["remove", "review", "allow"];

export interface ModerationVerdict {
  readonly action: ModerationAction;
  readonly severity: number;
  readonly signals: Record<ModerationSignalId, number>;
  readonly triggered: ModerationSignalId[];
  /** True when the author may be at risk and should be offered support resources. */
  readonly supportResources: boolean;
}

/** Routes raw signal probabilities and a severity score to one moderation action. */
export function routeModeration(
  signals: Record<ModerationSignalId, number>,
  severity: number,
): ModerationVerdict {
  const triggered: ModerationSignalId[] = [];
  const actions: ModerationAction[] = [];

  for (const [id, probability] of Object.entries(signals) as [ModerationSignalId, number][]) {
    if (probability < REVIEW_THRESHOLD) continue;
    triggered.push(id);
    const strong = probability >= REMOVE_THRESHOLD;
    const removable =
      !NEVER_REMOVED.includes(id) && (id !== "toxic" || severity >= SEVERITY_REMOVE_THRESHOLD);
    actions.push(strong && removable ? "remove" : "review");
  }

  const action = PRECEDENCE.find((candidate) => actions.includes(candidate)) ?? "allow";
  return {
    action,
    severity,
    signals,
    triggered,
    supportResources: triggered.includes("selfHarm"),
  };
}
