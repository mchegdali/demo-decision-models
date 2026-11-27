import { formatPiiVerdict } from "../lib/cli/index.ts";
import { evaluatorEnv } from "../lib/env.ts";

/** Spans pass, redact and block, with French formats (NIR, FR IBAN, SIRET) and US ones. */
const TEXTS: readonly string[] = [
  "How do I configure stopWhen in the AI SDK?",
  "Notre société, Atelier Lumen SAS (SIRET 812 345 678 00021), cherche un outil de facturation.",
  "Hi, I'm Sarah Collins, you can reach me at sarah.collins@gmail.com or (415) 555-0142.",
  "Mon IBAN est FR76 3000 6000 0112 3456 7890 189, pourquoi ai-je été prélevé deux fois ?",
  "Mon numéro de sécu c'est 2 85 07 75 115 042 33, il faut le mettre où dans le formulaire ?",
  "My son Tom Becker (born 03/14/2015) was diagnosed with type 1 diabetes; which plan covers insulin pumps?",
];

/** Runs the pii-gate classifier against sample texts. */
export async function runPiiGateDemo(): Promise<void> {
  console.log("\n=== pii-gate ===");
  const { screenPii } = await import("../features/agents/classifiers/pii-gate/index.ts");

  for (const text of TEXTS) {
    const verdict = await screenPii({ text });
    console.log(`\n> ${JSON.stringify(text)}`);
    console.log(formatPiiVerdict(verdict));
  }
}

const missing = evaluatorEnv().filter((name) => !process.env[name]);
if (missing.length === 0) {
  await runPiiGateDemo();
} else {
  console.log(`Skipping pii-gate demo: ${missing.join(", ")} is not set.`);
}
