import type { PiiSignalId } from "./questions.ts";

export type PiiAction = "pass" | "redact" | "block";

/**
 * Thresholds on each boolean signal's probability. Starting points, not tuned values — re-tune
 * them against real traffic, since a typed, calibrated answer guarantees the interface, not that
 * these particular cutoffs are correct for your data.
 */
export const PII_THRESHOLD = 0.5;

/**
 * Data that must never leave the app, even masked: government identifiers, bank details, and
 * health data (a special category under GDPR art. 9). Names and contact details can be
 * redacted and the text sent on.
 */
export const BLOCKING_SIGNALS: readonly PiiSignalId[] = ["nationalId", "financial", "health"];

export interface PiiVerdict {
  readonly action: PiiAction;
  readonly signals: Record<PiiSignalId, number>;
  readonly found: PiiSignalId[];
}

/** Routes raw signal probabilities to pass/redact/block. */
export function routePii(signals: Record<PiiSignalId, number>): PiiVerdict {
  const found = (Object.entries(signals) as [PiiSignalId, number][])
    .filter(([, probability]) => probability >= PII_THRESHOLD)
    .map(([id]) => id);

  const action: PiiAction = found.some((id) => BLOCKING_SIGNALS.includes(id))
    ? "block"
    : found.length > 0
      ? "redact"
      : "pass";
  return { action, signals, found };
}
