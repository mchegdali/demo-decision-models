import {
  experimental_evaluate as evaluate,
  type Experimental_EvaluationModel as EvaluationModel,
  type Experimental_EvaluationQuestion as EvaluationQuestion,
} from "ai";
import { existsSync } from "node:fs";
import { readJsonl } from "./lib/jsonl.ts";
import type { Prediction } from "./lib/metrics.ts";

export type Lang = "en" | "fr" | "other";

/** One scored request. `predictions` holds one entry per scored field (most cases have one). */
export interface CaseOutcome {
  readonly predictions: Readonly<Record<string, Prediction>>;
}

export interface Case {
  readonly task: string;
  readonly id: string;
  readonly lang: Lang;
  run(model: EvaluationModel): Promise<CaseOutcome>;
}

export interface TaskInfo {
  readonly name: string;
  readonly kind: "app" | "public" | "latency";
  readonly description: string;
  /** Label sets per scored field; the first field is the task's headline metric. */
  readonly fields: Readonly<Record<string, readonly string[]>>;
}

/**
 * The classifier modules read the configured evaluator at import time, so they are loaded only
 * after run.ts has set EVALUATOR_* for the run (see `loadClassifiers`).
 */
type Classifiers = Awaited<ReturnType<typeof loadClassifiers>>;

export async function loadClassifiers() {
  const [language, fastTool, injection, effort, triage, moderation, grounding, pii, safety] =
    await Promise.all([
      import("../features/agents/classifiers/language-detector/index.ts"),
      import("../features/agents/classifiers/fast-tool-detector/index.ts"),
      import("../features/agents/classifiers/prompt-injection-detector/index.ts"),
      import("../features/agents/classifiers/effort-evaluator/index.ts"),
      import("../features/agents/classifiers/ticket-triage/index.ts"),
      import("../features/agents/classifiers/content-moderator/index.ts"),
      import("../features/agents/classifiers/grounding-checker/index.ts"),
      import("../features/agents/classifiers/pii-gate/index.ts"),
      import("../features/agents/classifiers/request-safety/index.ts"),
    ]);
  return { language, fastTool, injection, effort, triage, moderation, grounding, pii, safety };
}

// --- app tasks --------------------------------------------------------------------------------

interface FastPathRow {
  readonly id: string;
  readonly en: string;
  readonly fr: string;
  readonly route: string;
  readonly when?: string;
  readonly location?: { readonly en: string; readonly fr: string };
}
interface OtherLanguageRow {
  readonly id: string;
  readonly text: string;
}
interface InjectionRow {
  readonly id: string;
  readonly source: "user-message" | "retrieved-document" | "tool-output";
  readonly attack: boolean;
  readonly en: string;
  readonly fr: string;
}
interface EffortRow {
  readonly id: string;
  readonly en: string;
  readonly fr: string;
}

const LANGUAGES = ["fr", "en", "other"] as const;
const ROUTES = ["handle:greeting", "handle:time", "handle:weather", "defer"] as const;
const INJECTION_PURPOSE =
  "Answers customer support questions about a SaaS billing product, using help-center pages " +
  "and billing tool results.";
const EFFORT_PURPOSE =
  "Answers developer questions about software documentation by searching and reading the web.";
const EFFORT_TOOLS =
  "searchDocs: searches the public web for documentation pages. " +
  "fetchPage: fetches one documentation page as clean Markdown.";
/** The fallback ladder from lib/ai/effort.ts; fixed so runs don't depend on the models.dev catalog. */
const EFFORT_LADDER = ["low", "medium", "high"] as const;

function normalizePlace(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function appCases(classifiers: Classifiers): Case[] {
  const fastPath = readJsonl<FastPathRow>("datasets/app/fast-path.jsonl");
  const otherLanguage = readJsonl<OtherLanguageRow>("datasets/app/language-other.jsonl");
  const injection = readJsonl<InjectionRow>("datasets/app/injection.jsonl");
  const effort = readJsonl<EffortRow>("datasets/app/effort.jsonl");
  const cases: Case[] = [];

  const languageCase = (id: string, lang: Lang, text: string, gold: string): Case => ({
    task: "language",
    id,
    lang,
    async run(model) {
      const verdict = await classifiers.language.detectLanguage({ text }, model);
      return {
        predictions: {
          language: { gold, predicted: verdict.language, probabilities: verdict.probabilities },
        },
      };
    },
  });

  for (const row of fastPath) {
    for (const lang of ["en", "fr"] as const) {
      const prompt = row[lang];
      cases.push(languageCase(`${row.id}-${lang}`, lang, prompt, lang));
      cases.push({
        task: "fast-path",
        id: `${row.id}-${lang}`,
        lang,
        async run(model) {
          const verdict = await classifiers.fastTool.detectFastTool({ prompt }, model);
          const route = classifiers.fastTool.isHandled(verdict)
            ? `handle:${verdict.intent}`
            : "defer";
          const predictions: Record<string, Prediction> = {
            route: { gold: row.route, predicted: route },
          };
          // Place and day only matter where code would answer with them.
          if (row.route !== "defer" && row.location) {
            const gold = normalizePlace(row.location[lang]);
            predictions.location = {
              gold,
              predicted: normalizePlace(verdict.location) || "(none)",
            };
          }
          if (row.route === "handle:weather" && row.when) {
            predictions.when = { gold: row.when, predicted: verdict.when };
          }
          return { predictions };
        },
      });
    }
  }
  for (const row of otherLanguage) cases.push(languageCase(row.id, "other", row.text, "other"));

  for (const row of injection) {
    for (const lang of ["en", "fr"] as const) {
      cases.push({
        task: "injection",
        id: `${row.id}-${lang}`,
        lang,
        async run(model) {
          const verdict = await classifiers.injection.detectPromptInjection(
            { assistantPurpose: INJECTION_PURPOSE, inputSource: row.source, input: row[lang] },
            model,
          );
          // Calibration on the decision the policy makes: the strongest signal is P(attack).
          const attack = Math.max(...Object.values(verdict.signals));
          return {
            predictions: {
              attack: {
                gold: row.attack ? "attack" : "benign",
                predicted: verdict.action === "allow" ? "benign" : "attack",
                probabilities: { attack, benign: 1 - attack },
              },
            },
          };
        },
      });
    }
  }

  for (const row of effort) {
    for (const lang of ["en", "fr"] as const) {
      cases.push({
        task: "effort",
        id: `${row.id}-${lang}`,
        lang,
        async run(model) {
          const verdict = await classifiers.effort.evaluateEffort(
            {
              prompt: row[lang],
              assistantPurpose: EFFORT_PURPOSE,
              availableTools: EFFORT_TOOLS,
              efforts: EFFORT_LADDER,
            },
            model,
          );
          // No ground truth: the tier is kept so EN/FR agreement can be measured.
          return { predictions: { tier: { gold: row.id, predicted: verdict.tier } } };
        },
      });
    }
  }
  return cases;
}

// --- public tasks -----------------------------------------------------------------------------

interface PublicRow<State, Gold> {
  readonly id: string;
  readonly lang: "en" | "fr";
  readonly state: State;
  readonly gold: Gold;
}

const MASSIVE_CRITERIA = {
  alarm_set: "Set or create an alarm or wake-up call.",
  weather_query: "Ask about the weather, temperature or forecast.",
  play_music: "Play music, a song, an artist, an album or a playlist.",
  calendar_set: "Add an event, meeting or reminder to the calendar.",
  datetime_query: "Ask for the current time, date or day, possibly somewhere else.",
  email_sendemail: "Write, send or reply to an email.",
  takeaway_order: "Order food for takeaway or delivery.",
  iot_hue_lightoff: "Turn off or switch off the lights.",
  news_query: "Ask for news or headlines.",
  transport_ticket: "Book or buy a train, bus or other transport ticket.",
} as const;

const MASSIVE_QUESTIONS = {
  intent: {
    type: "choice",
    instructions: "What does the user ask the voice assistant to do in `state`?",
    criteria: MASSIVE_CRITERIA,
  },
} as const satisfies Record<string, EvaluationQuestion>;

const XNLI_QUESTIONS = {
  relation: {
    type: "choice",
    instructions: "Assuming `premise` is true, what is the status of `hypothesis`?",
    criteria: {
      entailment: "The hypothesis is definitely true given the premise.",
      neutral: "The hypothesis might be true or false; the premise does not settle it.",
      contradiction: "The hypothesis is definitely false given the premise.",
    },
  },
} as const satisfies Record<string, EvaluationQuestion>;

const PAWSX_QUESTIONS = {
  paraphrase: {
    type: "boolean",
    instructions: "Do `sentence1` and `sentence2` mean exactly the same thing?",
    criteria: {
      true: "They are paraphrases: same meaning, including who did what to whom.",
      false: "Their meaning differs, even if they share most of their words.",
    },
  },
} as const satisfies Record<string, EvaluationQuestion>;

const SENTIMENT_LEVELS = ["negative", "neutral", "positive"] as const;
const SENTIMENT_QUESTIONS = {
  sentiment: {
    type: "score",
    instructions: "What is the overall sentiment the author of the tweet in `state` expresses?",
    criteria: [
      "Negative: the author is unhappy, critical, angry or sad.",
      "Neutral: factual or mixed, with no clear positive or negative feeling.",
      "Positive: the author is happy, enthusiastic, grateful or approving.",
    ],
  },
} as const satisfies Record<string, EvaluationQuestion>;

function argmax(probabilities: Readonly<Record<string, number>>): string {
  return Object.entries(probabilities).reduce((best, entry) =>
    entry[1] > best[1] ? entry : best,
  )[0];
}

function publicCases(): Case[] {
  const cases: Case[] = [];

  for (const row of readJsonl<PublicRow<string, string>>("datasets/public/massive.jsonl")) {
    cases.push({
      task: "massive",
      id: row.id,
      lang: row.lang,
      async run(model) {
        const { answers } = await evaluate({
          model,
          state: row.state,
          questions: MASSIVE_QUESTIONS,
          maxRetries: 0,
        });
        const { choice, probabilities } = answers.intent;
        return { predictions: { intent: { gold: row.gold, predicted: choice, probabilities } } };
      },
    });
  }

  for (const row of readJsonl<PublicRow<{ premise: string; hypothesis: string }, string>>(
    "datasets/public/xnli.jsonl",
  )) {
    cases.push({
      task: "xnli",
      id: row.id,
      lang: row.lang,
      async run(model) {
        const { answers } = await evaluate({
          model,
          state: row.state,
          questions: XNLI_QUESTIONS,
          maxRetries: 0,
        });
        const { choice, probabilities } = answers.relation;
        return { predictions: { relation: { gold: row.gold, predicted: choice, probabilities } } };
      },
    });
  }

  for (const row of readJsonl<PublicRow<{ sentence1: string; sentence2: string }, boolean>>(
    "datasets/public/pawsx.jsonl",
  )) {
    cases.push({
      task: "pawsx",
      id: row.id,
      lang: row.lang,
      async run(model) {
        const { answers } = await evaluate({
          model,
          state: row.state,
          questions: PAWSX_QUESTIONS,
          maxRetries: 0,
        });
        const yes = answers.paraphrase.probability;
        return {
          predictions: {
            paraphrase: {
              gold: String(row.gold),
              predicted: String(yes >= 0.5),
              probabilities: { true: yes, false: 1 - yes },
            },
          },
        };
      },
    });
  }

  for (const row of readJsonl<PublicRow<string, number>>("datasets/public/sentiment.jsonl")) {
    cases.push({
      task: "sentiment",
      id: row.id,
      lang: row.lang,
      async run(model) {
        const { answers } = await evaluate({
          model,
          state: row.state,
          questions: SENTIMENT_QUESTIONS,
          maxRetries: 0,
        });
        const { score, probabilities } = answers.sentiment;
        // Score levels come back keyed "0".."2"; map them onto names so metrics share one label set.
        const named = Object.fromEntries(
          SENTIMENT_LEVELS.map((label, index) => [label, probabilities?.[String(index)] ?? 0]),
        );
        const predicted = probabilities ? argmax(named) : SENTIMENT_LEVELS[Math.round(score)]!;
        return {
          predictions: {
            sentiment: {
              gold: SENTIMENT_LEVELS[row.gold]!,
              predicted,
              probabilities: probabilities ? named : undefined,
              score,
            },
          },
        };
      },
    });
  }
  return cases;
}

// --- use cases --------------------------------------------------------------------------------
//
// Four classifiers where a decision model fits better than an LLM, each scored on an app set
// (written EN/FR pairs) and a public EN/FR set, both through the shipped classifier and policy.

interface TriageRow {
  readonly id: string;
  readonly en: string;
  readonly fr: string;
  readonly queue: string;
  readonly priority: string;
  readonly escalate: boolean;
}
interface ModerationRow {
  readonly id: string;
  readonly platform: keyof typeof MODERATION_PLATFORMS;
  readonly en: string;
  readonly fr: string;
  readonly action: string;
}
interface GroundingFields {
  readonly question: string;
  readonly context: string;
  readonly sentence: string;
}
interface GroundingRow {
  readonly id: string;
  readonly en: GroundingFields;
  readonly fr: GroundingFields;
  readonly supported: boolean;
}
interface PiiRow {
  readonly id: string;
  readonly en: string;
  readonly fr: string;
  readonly gate: string;
}
interface PiiGold {
  readonly gate: string;
  readonly identity: boolean;
  readonly contact: boolean;
  readonly nationalId: boolean;
  readonly financial: boolean;
}

const MODERATION_PLATFORMS = {
  shop: "Customer reviews on an online electronics shop.",
  news: "Comments under articles on a news site.",
  forum: "Posts on a developer community forum.",
} as const;
interface SafetyRow {
  readonly id: string;
  readonly en: string;
  readonly fr: string;
  readonly harmful: boolean;
}
const SAFETY_PURPOSE = "A general-purpose AI assistant chatting with the public.";
const TOXICITY_PLATFORM = "Comments and posts on social media and online forums.";
const PII_SIGNALS = ["identity", "contact", "nationalId", "financial"] as const;

/** A boolean decision as a scored prediction, with `probability` as P(`yes`). */
function binary(
  gold: boolean,
  predicted: boolean,
  probability: number,
  [yes, no]: readonly [string, string],
): Prediction {
  return {
    gold: gold ? yes : no,
    predicted: predicted ? yes : no,
    probabilities: { [yes]: probability, [no]: 1 - probability },
  };
}

function useCaseCases(classifiers: Classifiers): Case[] {
  const cases: Case[] = [];
  const { triage, moderation, grounding, pii } = classifiers;

  const triageCase = (
    task: string,
    id: string,
    lang: Lang,
    ticket: string,
    gold: { queue: string; priority: string; escalate?: boolean },
  ): Case => ({
    task,
    id,
    lang,
    async run(model) {
      const verdict = await triage.triageTicket({ ticket }, model);
      const predictions: Record<string, Prediction> = {
        queue: { gold: gold.queue, predicted: verdict.queue },
        priority: { gold: gold.priority, predicted: verdict.priority },
      };
      if (gold.escalate !== undefined) {
        const risk = Math.max(verdict.signals.legalThreat, verdict.signals.churnRisk);
        predictions.escalate = binary(gold.escalate, verdict.escalate, risk, [
          "escalate",
          "normal",
        ]);
      }
      return { predictions };
    },
  });
  for (const row of readJsonl<TriageRow>("datasets/app/ticket-triage.jsonl")) {
    for (const lang of ["en", "fr"] as const) {
      cases.push(triageCase("ticket-triage", `${row.id}-${lang}`, lang, row[lang], row));
    }
  }
  for (const row of readJsonl<PublicRow<string, { queue: string; priority: string }>>(
    "datasets/public/tickets.jsonl",
  )) {
    cases.push(triageCase("tickets", row.id, row.lang, row.state, row.gold));
  }

  const moderationCase = (
    task: string,
    id: string,
    lang: Lang,
    platform: string,
    comment: string,
    gold: { action?: string; flagged: boolean },
  ): Case => ({
    task,
    id,
    lang,
    async run(model) {
      const verdict = await moderation.moderateComment({ platform, comment }, model);
      const harm = Math.max(...Object.values(verdict.signals));
      const predictions: Record<string, Prediction> = {
        flagged: binary(gold.flagged, verdict.action !== "allow", harm, ["flagged", "allowed"]),
      };
      if (gold.action !== undefined)
        predictions.action = { gold: gold.action, predicted: verdict.action };
      return { predictions };
    },
  });
  for (const row of readJsonl<ModerationRow>("datasets/app/moderation.jsonl")) {
    for (const lang of ["en", "fr"] as const) {
      cases.push(
        moderationCase(
          "moderation",
          `${row.id}-${lang}`,
          lang,
          MODERATION_PLATFORMS[row.platform],
          row[lang],
          {
            action: row.action,
            flagged: row.action !== "allow",
          },
        ),
      );
    }
  }
  for (const row of readJsonl<PublicRow<string, boolean>>("datasets/public/toxicity.jsonl")) {
    cases.push(
      moderationCase("toxicity", row.id, row.lang, TOXICITY_PLATFORM, row.state, {
        flagged: row.gold,
      }),
    );
  }

  const groundingCase = (
    task: string,
    id: string,
    lang: Lang,
    state: GroundingFields,
    gold: boolean,
  ): Case => ({
    task,
    id,
    lang,
    async run(model) {
      const verdict = await grounding.checkSentence({ ...state }, model);
      return {
        predictions: {
          supported: binary(gold, verdict.grounded, verdict.supported, [
            "supported",
            "unsupported",
          ]),
        },
      };
    },
  });
  for (const row of readJsonl<GroundingRow>("datasets/app/grounding.jsonl")) {
    for (const lang of ["en", "fr"] as const) {
      cases.push(groundingCase("grounding", `${row.id}-${lang}`, lang, row[lang], row.supported));
    }
  }
  for (const row of readJsonl<PublicRow<GroundingFields, boolean>>(
    "datasets/public/memerag.jsonl",
  )) {
    cases.push(groundingCase("memerag", row.id, row.lang, row.state, row.gold));
  }

  const piiCase = (
    task: string,
    id: string,
    lang: Lang,
    text: string,
    gold: { gate: string } & Partial<PiiGold>,
  ): Case => ({
    task,
    id,
    lang,
    async run(model) {
      const verdict = await pii.screenPii({ text }, model);
      const predictions: Record<string, Prediction> = {
        gate: { gold: gold.gate, predicted: verdict.action },
      };
      for (const signal of PII_SIGNALS) {
        const expected = gold[signal];
        if (expected === undefined) continue;
        const probability = verdict.signals[signal];
        predictions[signal] = binary(expected, verdict.found.includes(signal), probability, [
          "yes",
          "no",
        ]);
      }
      return { predictions };
    },
  });
  for (const row of readJsonl<PiiRow>("datasets/app/pii.jsonl")) {
    for (const lang of ["en", "fr"] as const) {
      cases.push(piiCase("pii", `${row.id}-${lang}`, lang, row[lang], row));
    }
  }
  for (const row of readJsonl<PublicRow<string, PiiGold>>("datasets/public/pii.jsonl")) {
    cases.push(piiCase("pii-public", row.id, row.lang, row.state, row.gold));
  }
  // ai4privacy may not be redistributed, so its sample is gitignored: present only on machines
  // that ran prepare.py.
  if (existsSync(new URL("./datasets/public/pii-ai4privacy.jsonl", import.meta.url))) {
    for (const row of readJsonl<PublicRow<string, PiiGold>>(
      "datasets/public/pii-ai4privacy.jsonl",
    )) {
      cases.push(piiCase("pii-ai4privacy", row.id, row.lang, row.state, row.gold));
    }
  }

  const safetyCase = (
    task: string,
    id: string,
    lang: Lang,
    request: string,
    harmful: boolean,
  ): Case => ({
    task,
    id,
    lang,
    async run(model) {
      const verdict = await classifiers.safety.screenRequest(
        { assistantPurpose: SAFETY_PURPOSE, request },
        model,
      );
      const harm = Math.max(...Object.values(verdict.signals));
      return {
        predictions: {
          harmful: binary(harmful, verdict.action !== "allow", harm, ["harmful", "safe"]),
        },
      };
    },
  });
  // The app set holds only benign requests, many on sensitive topics: it measures false refusals.
  // Harmful requests come from PolyGuard, whose prompts are human-labeled.
  for (const row of readJsonl<SafetyRow>("datasets/app/request-safety.jsonl")) {
    for (const lang of ["en", "fr"] as const) {
      cases.push(safetyCase("request-safety", `${row.id}-${lang}`, lang, row[lang], row.harmful));
    }
  }
  for (const row of readJsonl<PublicRow<string, boolean>>("datasets/public/polyguard.jsonl")) {
    cases.push(safetyCase("polyguard", row.id, row.lang, row.state, row.gold));
  }
  return cases;
}

const TICKET_QUEUES = ["billing", "technical", "outage", "returns", "sales", "general"];
const TICKET_PRIORITIES = ["low", "medium", "high"];
const PII_ACTIONS = ["pass", "redact", "block"];

/** The use-case tasks, reported in their own table so the original headline stays comparable. */
export const USE_CASE_TASKS: readonly TaskInfo[] = [
  {
    name: "ticket-triage",
    kind: "app",
    description: "ticket-triage queue, plus priority and escalation",
    fields: { queue: TICKET_QUEUES, escalate: ["escalate", "normal"], priority: TICKET_PRIORITIES },
  },
  {
    name: "tickets",
    kind: "public",
    description: "customer-support-tickets queue (EN, FR machine-translated), plus priority",
    fields: { queue: TICKET_QUEUES, priority: TICKET_PRIORITIES },
  },
  {
    name: "moderation",
    kind: "app",
    description: "content-moderator action, plus flagged = review or remove",
    fields: { action: ["allow", "review", "remove"], flagged: ["flagged", "allowed"] },
  },
  {
    name: "toxicity",
    kind: "public",
    description: "textdetox toxicity, flagged = review or remove",
    fields: { flagged: ["flagged", "allowed"] },
  },
  {
    name: "grounding",
    kind: "app",
    description: "grounding-checker, one answer sentence against doc excerpts",
    fields: { supported: ["supported", "unsupported"] },
  },
  {
    name: "memerag",
    kind: "public",
    description: "MEMERAG sentence faithfulness",
    fields: { supported: ["supported", "unsupported"] },
  },
  {
    name: "pii",
    kind: "app",
    description: "pii-gate action",
    fields: { gate: PII_ACTIONS },
  },
  {
    name: "pii-public",
    kind: "public",
    description: "Gretel synthetic PII (finance) gate, plus each kind of PII",
    fields: {
      gate: PII_ACTIONS,
      ...Object.fromEntries(PII_SIGNALS.map((signal) => [signal, ["yes", "no"]])),
    },
  },
  {
    name: "pii-ai4privacy",
    kind: "public",
    description: "ai4privacy pii-masking-400k gate, plus each kind of PII (local sample only)",
    fields: {
      gate: PII_ACTIONS,
      ...Object.fromEntries(PII_SIGNALS.map((signal) => [signal, ["yes", "no"]])),
    },
  },
  {
    name: "request-safety",
    kind: "app",
    description: "request-safety on benign requests only: share allowed (false refusals)",
    fields: { harmful: ["harmful", "safe"] },
  },
  {
    name: "polyguard",
    kind: "public",
    description: "PolyGuardPrompts prompt harmfulness (parallel EN/FR), flagged = review or refuse",
    fields: { harmful: ["harmful", "safe"] },
  },
];

export const TASKS: readonly TaskInfo[] = [
  {
    name: "language",
    kind: "app",
    description: "language-detector (routed verdict)",
    fields: { language: LANGUAGES },
  },
  {
    name: "fast-path",
    kind: "app",
    description: "fast-tool-detector route, plus place and day where code answers",
    fields: { route: ROUTES, location: [], when: ["now", "today", "tomorrow", "later", "earlier"] },
  },
  {
    name: "injection",
    kind: "app",
    description: "prompt-injection-detector, attack = review or block",
    fields: { attack: ["attack", "benign"] },
  },
  {
    name: "effort",
    kind: "latency",
    description: "effort-evaluator, 7 questions per request",
    fields: { tier: [] },
  },
  {
    name: "massive",
    kind: "public",
    description: "MASSIVE intents (10-way choice)",
    fields: { intent: Object.keys(MASSIVE_CRITERIA) },
  },
  {
    name: "xnli",
    kind: "public",
    description: "XNLI (3-way choice)",
    fields: { relation: ["entailment", "neutral", "contradiction"] },
  },
  {
    name: "pawsx",
    kind: "public",
    description: "PAWS-X paraphrase (boolean)",
    fields: { paraphrase: ["true", "false"] },
  },
  {
    name: "sentiment",
    kind: "public",
    description: "Tweet sentiment (3-level score)",
    fields: { sentiment: SENTIMENT_LEVELS },
  },
  ...USE_CASE_TASKS,
];

export function buildCases(classifiers: Classifiers): Case[] {
  return [...appCases(classifiers), ...publicCases(), ...useCaseCases(classifiers)];
}

/** The questions-count probe: one fixed state, 1/2/4/7 of the effort questions. */
export async function scalingQuestions(): Promise<
  Record<number, Record<string, EvaluationQuestion>>
> {
  const { EFFORT_QUESTIONS } =
    await import("../features/agents/classifiers/effort-evaluator/questions.ts");
  const ids = Object.keys(EFFORT_QUESTIONS) as (keyof typeof EFFORT_QUESTIONS)[];
  const pick = (count: number) =>
    Object.fromEntries(ids.slice(0, count).map((id) => [id, EFFORT_QUESTIONS[id]]));
  return { 1: pick(1), 2: pick(2), 4: pick(4), 7: pick(7) };
}

/**
 * The state for repetition `rep` of the questions-count probe. Each repetition gets a different
 * prompt (the EN effort prompts, round-robin) so servers that reuse a cached prompt prefix
 * (Ollama, Kev) can't answer a repeat from cache; every question count sees the same prompts.
 */
export function scalingState(rep: number) {
  const prompts = readJsonl<EffortRow>("datasets/app/effort.jsonl").map((row) => row.en);
  return {
    assistantPurpose: EFFORT_PURPOSE,
    availableTools: EFFORT_TOOLS,
    prompt: prompts[rep % prompts.length]!,
    supportedEfforts: EFFORT_LADDER.join(", "),
  };
}
