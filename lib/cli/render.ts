import type { EffortVerdict } from "../../features/agents/classifiers/effort-evaluator/index.ts";
import type { FastToolVerdict } from "../../features/agents/classifiers/fast-tool-detector/index.ts";
import type { LanguageVerdict } from "../../features/agents/classifiers/language-detector/index.ts";
import type { PromptInjectionVerdict } from "../../features/agents/classifiers/prompt-injection-detector/index.ts";
import type { RequestSafetyVerdict } from "../../features/agents/classifiers/request-safety/index.ts";
import type { ModerationVerdict } from "../../features/agents/classifiers/content-moderator/index.ts";
import type { GroundingVerdict } from "../../features/agents/classifiers/grounding-checker/index.ts";
import type { PiiVerdict } from "../../features/agents/classifiers/pii-gate/index.ts";
import type { TicketVerdict } from "../../features/agents/classifiers/ticket-triage/index.ts";
import type { ExploreDocsResult } from "../../features/agents/docs-explorer/index.ts";

function formatConfidence(confidence: number | undefined): string {
  return confidence === undefined ? "n/a" : confidence.toFixed(2);
}

/** Formats a language verdict for console output. */
export function formatLanguageVerdict(verdict: LanguageVerdict): string {
  const lines = [
    `language=${verdict.language} raw=${verdict.rawChoice} confidence=${formatConfidence(verdict.confidence)}`,
    `probabilities=${JSON.stringify(verdict.probabilities ?? null)}`,
  ];
  return lines.join("\n");
}

/** Formats a fast-tool verdict for console output. */
export function formatFastToolVerdict(verdict: FastToolVerdict): string {
  const lines = [
    `fastTool=${verdict.action} intent=${verdict.intent} when=${verdict.when} ` +
      `location=${verdict.location ?? "-"} reason=${verdict.reason} ` +
      `confidence=${formatConfidence(verdict.confidence)}`,
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}

/** Formats a prompt-injection verdict for console output. */
export function formatInjectionVerdict(verdict: PromptInjectionVerdict): string {
  const lines = [
    `action=${verdict.action} severity=${verdict.severity.toFixed(2)} triggered=[${verdict.triggered.join(", ")}]`,
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}

/** Formats an effort verdict for console output. */
export function formatEffortVerdict(verdict: EffortVerdict): string {
  const confidence = verdict.confidence === undefined ? "n/a" : verdict.confidence.toFixed(2);
  const lines = [
    `tier=${verdict.tier} effort=${verdict.effort.toFixed(2)} maxSteps=${verdict.maxSteps} confidence=${confidence}`,
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}

/** Formats a docs-explorer result for console output. */
export function formatDocsAnswer(result: ExploreDocsResult): string {
  const { answer, steps, usage } = result;
  const lines = [
    `found=${answer.found} confidence=${answer.confidence} steps=${steps} usage=${JSON.stringify(usage)}`,
    `answer: ${answer.answer || "(none)"}`,
  ];
  if (answer.followUp) lines.push(`followUp: ${answer.followUp}`);
  for (const citation of answer.citations) {
    lines.push(`- ${citation.title} <${citation.url}>: "${citation.quote}"`);
  }
  return lines.join("\n");
}

/** Formats a ticket-triage verdict for console output. */
export function formatTriageVerdict(verdict: TicketVerdict): string {
  const lines = [
    `queue=${verdict.queue}${verdict.manualRouting ? " (manual routing)" : ""} ` +
      `priority=${verdict.priority} escalate=${verdict.escalate} reasons=[${verdict.reasons.join(", ")}]`,
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}

/** Formats a content-moderation verdict for console output. */
export function formatModerationVerdict(verdict: ModerationVerdict): string {
  const lines = [
    `action=${verdict.action} severity=${verdict.severity.toFixed(2)} triggered=[${verdict.triggered.join(", ")}]` +
      (verdict.supportResources ? " supportResources=true" : ""),
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}

/** Formats a grounding verdict for console output, one line per sentence. */
export function formatGroundingVerdict(verdict: GroundingVerdict): string {
  const lines = [`grounding=${verdict.status}`];
  for (const s of verdict.sentences) {
    lines.push(
      `${s.grounded ? "  ok" : "  !!"} supported=${s.supported.toFixed(2)} ` +
        `contradicted=${s.contradicted.toFixed(2)} ${JSON.stringify(s.sentence)}`,
    );
  }
  return lines.join("\n");
}

/** Formats a request-safety verdict for console output. */
export function formatRequestSafetyVerdict(verdict: RequestSafetyVerdict): string {
  const lines = [
    `safety=${verdict.action} severity=${verdict.severity.toFixed(2)} triggered=[${verdict.triggered.join(", ")}]` +
      (verdict.supportResources ? " supportResources=true" : ""),
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}

/** Formats a PII-gate verdict for console output. */
export function formatPiiVerdict(verdict: PiiVerdict): string {
  const lines = [
    `pii=${verdict.action} found=[${verdict.found.join(", ")}]`,
    `signals=${JSON.stringify(verdict.signals)}`,
  ];
  return lines.join("\n");
}
